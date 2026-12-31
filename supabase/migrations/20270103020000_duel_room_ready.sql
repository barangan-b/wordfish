-- Everyone in a group's room types READY, and the host can only start after that. Two players then get
-- their duel at once, without a second check.
-- The host of a group stays host in the next game, whoever presses Play again first.

/* A group as the player in one seat may see it. The others' words are never in it. A brief one has
   only the last two rounds, because the app already knows the others. */
create or replace function duel.group_view(p_match uuid, p_seat smallint, p_is_brief boolean) returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'version', m.version,
    'serverNow', duel.ms(duel.clock()),
    'status', m.status,
    'code', case when m.status = 'waiting' then m.code end,
    'expiresAt', duel.ms(m.code_from + s.code_expires),
    'lastsUntil', coalesce(
      (
        select duel.ms(r.ends_at)
          + (s.group_rounds - r.number) * duel.ms(s.group_reveal + s.countdown + s.round_length)
        from duel.rounds r
        where r.match_id = m.id and r.ended_at is null and m.status = 'playing'
      ),
      0
    ),
    'isHard', m.is_hard,
    'timing', jsonb_build_object(
      'countdown', duel.ms(s.countdown),
      'reveal', duel.ms(s.group_reveal),
      'heartbeat', duel.ms(s.heartbeat),
      'goneAfter', duel.ms(s.gone_after)
    ),
    'maxPlayers', s.max_players,
    'roundCount', s.group_rounds,
    'mySeat', p_seat,
    'hostSeat', m.host_seat,
    'players', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'seat', p.seat,
            'name', p.name,
            'score', p.score,
            'place', coalesce(p.place, 0),
            'isReady', p.is_ready,
            'isAway', p.seen_at < duel.clock() - s.away_after,
            'hasLeft', p.gave_up
          )
          order by p.joined_at, p.seat
        )
        from duel.players p
        where p.match_id = m.id
      ),
      '[]'
    ),
    'rounds', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'number', r.number,
            'startsAt', duel.ms(r.starts_at),
            'endsAt', duel.ms(r.ends_at),
            'endedAt', duel.ms(r.ended_at),
            'word', case when r.ended_at is not null then r.answer end,
            'mine', duel.guesses_view(m.id, r.number, p_seat, true),
            'myPoints', duel.points_view(m.id, r.number, p_seat),
            'myPlace', (
              select s.place
              from (
                select g.seat, rank() over (order by g.received_at) as place
                from duel.guesses g
                where g.match_id = m.id and g.round = r.number and g.colors = '22222'
              ) s
              where s.seat = p_seat
            ),
            'boards', (
              select jsonb_agg(
                jsonb_build_object(
                  'seat', p.seat,
                  'colors', coalesce(
                    (
                      select jsonb_agg(g.colors order by g.turn) from duel.guesses g
                      where g.match_id = m.id and g.round = r.number and g.seat = p.seat
                    ),
                    '[]'
                  ),
                  'points', duel.points_view(m.id, r.number, p.seat)
                )
                order by p.seat
              )
              from duel.players p
              where p.match_id = m.id and p.seat <> p_seat
            )
          )
          order by r.number
        )
        from duel.rounds r
        where r.match_id = m.id and (
          not p_is_brief
          or r.number > (select max(l.number) - 2 from duel.rounds l where l.match_id = m.id)
        )
      ),
      '[]'
    ),
    'result', case
      when m.status = 'finished' then jsonb_build_object('reason', m.end_reason)
    end
  )
  from duel.matches m, duel.settings s
  where m.id = p_match
$$;

/* A heartbeat confirms presence, but only an explicit READY confirms intent. A duel starts once both
   are ready. In a group's room, it lets the host start. */
create or replace function duel.ready(p_match uuid, p_word text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
begin
  if p_word is distinct from 'ready' or not exists (
    select 1 from duel.matches m where m.id = p_match and m.status = 'waiting' and (
      m.kind = 'group' or (select count(*) from duel.players p where p.match_id = p_match) = 2
    )
  ) then
    return duel.reply(p_match, v_seat);
  end if;
  update duel.players set is_ready = true
  where match_id = p_match and seat = v_seat and not is_ready;
  if found then
    perform duel.arrive(p_match, v_seat);
    perform duel.changed(p_match);
  end if;
  return duel.reply(p_match, v_seat);
end
$$;

/* Starts a match for everyone in the room, here or away, once the host and someone else are ready.
   Waiting for all would let one missing player block the rest. Two players get a duel. */
create or replace function duel.start(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
  v_settings duel.settings;
  v_problem text;
  v_seats smallint[];
  v_is_ready boolean;
  v_others int;
begin
  perform duel.arrive(p_match, v_seat);
  v_problem := duel.host_problem(p_match, v_seat);
  select * into v_settings from duel.settings;
  select array_agg(p.seat order by p.seat),
    bool_or(p.is_ready) filter (where p.seat = v_seat),
    count(*) filter (
      where p.seat <> v_seat and p.is_ready
        and p.seen_at > duel.clock() - v_settings.away_after
    )
  into v_seats, v_is_ready, v_others
  from duel.players p where p.match_id = p_match;
  if v_problem is null and not v_is_ready then
    v_problem := 'not-ready';
  elsif v_problem is null and v_others = 0 then
    v_problem := 'not-enough-players';
  end if;
  if v_problem is not null then
    return duel.reply(p_match, v_seat, v_problem);
  end if;

  if cardinality(v_seats) = 2 then
    -- The lower seat first, because the other one may need its place.
    update duel.players p set seat = 1 where p.match_id = p_match and p.seat = v_seats[1];
    update duel.players p set seat = 2 where p.match_id = p_match and p.seat = v_seats[2];
    update duel.matches m set kind = 'duel', host_seat = null, code_from = null
    where m.id = p_match;
  end if;
  update duel.matches m set status = 'playing', player_count = cardinality(v_seats)
  where m.id = p_match;
  perform duel.add_round(p_match, 1, duel.clock() + v_settings.countdown);
  perform duel.changed(p_match);
  return duel.reply(p_match, duel.require_seat(p_match));
end
$$;

/* Opens the next room of a group, or joins it if someone else from the match did. The host stays host.
   A friend who was faster only looks after the room until then. */
create or replace function duel.play_again(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_seat smallint := duel.require_seat(p_match);
  v_open uuid;
  v_match duel.matches;
  v_next duel.matches;
  v_room uuid;
  v_new_seat smallint;
  v_name text;
begin
  perform duel.lock_guest(v_user);
  perform duel.lock_search();
  v_open := duel.settle_open_match(v_user);
  perform 1 from duel.matches m where m.id = p_match for update;
  select * into v_match from duel.matches m where m.id = p_match;
  if v_match.kind <> 'group' or v_match.status <> 'finished' then
    return duel.reply(p_match, v_seat);
  elsif exists (select 1 from duel.matches m where m.id = v_open and m.status = 'playing') then
    return duel.reply(v_open, duel.seat_of(v_open, v_user), 'already-playing');
  end if;

  perform 1 from duel.matches m where m.id = v_match.next_match_id for update;
  perform duel.advance(v_match.next_match_id);
  select * into v_next from duel.matches m where m.id = v_match.next_match_id;
  if v_next.id = v_open then
    return duel.reply(v_open, duel.seat_of(v_open, v_user));
  end if;
  -- Without the number that told two players with one name apart. Typed names have no spaces.
  select split_part(p.name, ' ', 1) into v_name from duel.players p
  where p.match_id = p_match and p.seat = v_seat;
  if v_open is not null then
    perform duel.leave_open(v_open, v_user);
  end if;
  perform duel.leave_finished(v_user);

  if v_next.kind = 'group' and v_next.status = 'waiting'
    and (select count(*) from duel.players p where p.match_id = v_next.id)
      < (select s.max_players from duel.settings s)
    and not exists (
      select 1 from duel.removed_players r where r.match_id = v_next.id and r.user_id = v_user
    ) then
    v_room := v_next.id;
  else
    v_room := duel.add_match(v_match.is_hard, false, 'group');
    -- One that others can still join stays the place to meet.
    update duel.matches m set next_match_id = v_room
    where m.id = p_match and (v_next.status is distinct from 'waiting' or v_next.kind = 'duel');
  end if;
  v_new_seat := duel.take_seat(v_room, v_user, v_name);
  if v_match.host_seat = v_seat then
    update duel.matches m set host_seat = v_new_seat where m.id = v_room;
  end if;
  return duel.reply(v_room, v_new_seat);
end
$$;
