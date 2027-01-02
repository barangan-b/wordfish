-- In a group, solving the word in fewer guesses gives more points. Being first only adds 10, so the app
-- is told who that was.

/* Who solved the word first, second and so on. Null without solving it. */
create function duel.place_view(p_match uuid, p_round int, p_seat smallint) returns int
language sql stable set search_path = ''
as $$
  select s.place::int
  from (
    select g.seat, rank() over (order by g.received_at) as place
    from duel.guesses g
    where g.match_id = p_match and g.round = p_round and g.colors = '22222'
  ) s
  where s.seat = p_seat
$$;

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
            'myPlace', duel.place_view(m.id, r.number, p_seat),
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
                  'points', duel.points_view(m.id, r.number, p.seat),
                  'place', duel.place_view(m.id, r.number, p.seat)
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

/* Judges a guess in the open round. Returns what is wrong with it, or null once it is stored. */
create or replace function duel.judge_guess(
  p_match uuid, p_seat smallint, p_round int, p_turn int, p_guess text
) returns text
language plpgsql set search_path = ''
as $$
declare
  v_word text := lower(trim(p_guess));
  v_now timestamptz := duel.clock();
  v_match duel.matches;
  v_round duel.rounds;
  v_words text[];
  v_colors text[];
  v_score text;
  -- How many solved the word before this player.
  v_before int;
  v_points int;
  v_ends_at timestamptz;
begin
  -- The app sends a guess again when it never heard back.
  if exists (
    select 1 from duel.guesses g
    where g.match_id = p_match and g.round = p_round and g.seat = p_seat and g.turn = p_turn
      and g.word = v_word
  ) then
    return null;
  end if;

  select * into v_match from duel.matches m where m.id = p_match;
  select * into v_round from duel.rounds r where r.match_id = p_match and r.number = p_round;
  if v_match.status = 'finished' or v_round.ended_at is not null then
    return 'round-over';
  elsif v_round.number is null or v_now < v_round.starts_at then
    return 'not-started';
  end if;

  select coalesce(array_agg(g.word order by g.turn), '{}'),
    coalesce(array_agg(g.colors order by g.turn), '{}')
  into v_words, v_colors
  from duel.guesses g
  where g.match_id = p_match and g.round = p_round and g.seat = p_seat;
  if cardinality(v_words) >= 6 or '22222' = any (v_colors) then
    return 'no-guesses-left';
  elsif p_turn is distinct from cardinality(v_words) + 1 then
    return 'wrong-turn';
  elsif not exists (select 1 from duel.words w where w.word = v_word) then
    return 'not-a-word';
  elsif v_match.is_hard and duel.breaks_hard_mode(v_word, v_words, v_colors) then
    return 'breaks-hard-mode';
  end if;

  v_score := duel.score(v_word, v_round.answer);
  if v_match.kind = 'group' and v_score = '22222' then
    select count(*) into v_before from duel.guesses g
    where g.match_id = p_match and g.round = p_round and g.colors = '22222';
    -- Fewer guesses always give more. Being first decides between players who needed as many.
    v_points := (array[120, 100, 80, 65, 50, 35])[p_turn]
      + case when v_before = 0 then 10 else 0 end;
  end if;
  insert into duel.guesses (match_id, round, seat, turn, word, colors, received_at, points)
  values (p_match, p_round, p_seat, p_turn, v_word, v_score, v_now, v_points);

  if v_match.kind = 'group' then
    if not duel.end_group_round(p_match) then
      -- Whoever solves it first shouldn't have to wait long for the others.
      update duel.rounds r
      set ends_at = case
        when v_before = 0
          then least(r.ends_at, v_now + (select s.last_call from duel.settings s))
        else r.ends_at
      end
      where r.match_id = p_match and r.number = p_round
      returning r.ends_at into v_ends_at;
      perform duel.changed(p_match, jsonb_build_object(
        'round', p_round, 'seat', p_seat, 'turn', p_turn, 'colors', v_score, 'points', v_points,
        'place', v_before + 1, 'endsAt', duel.ms(v_ends_at)
      ));
    end if;
  elsif v_score = '22222' then
    perform duel.end_round(p_match, p_round, p_seat, v_now);
  elsif p_turn = 6 then
    -- Out of guesses, so the round goes to the other player.
    perform duel.end_round(p_match, p_round, (3 - p_seat)::smallint, v_now);
  else
    perform duel.changed(p_match);
  end if;
  return null;
end
$$;

-- Everyone may run a new function until it is closed.
revoke execute on function
  duel.place_view(uuid, int, smallint)
from public, anon, authenticated;
