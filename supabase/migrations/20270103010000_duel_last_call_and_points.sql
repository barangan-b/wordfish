-- Once the first player of a group solves the word, the others have 15 seconds left. Letters found give
-- points too, and solving the word gives more the earlier it is.
alter table duel.settings
  add column last_call interval not null default '15 seconds';

/* What a round was worth to a player. Before it ends, only solving the word gives points. */
create or replace function duel.points_view(p_match uuid, p_round int, p_seat smallint) returns int
language sql stable set search_path = ''
as $$
  select max(g.points) from duel.guesses g
  where g.match_id = p_match and g.round = p_round and g.seat = p_seat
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

/* What the letters that a player found are worth: 5 in the right spot, 2 only in the wrong one. Every
   letter of the word counts once, so guessing the same again gives nothing. */
create function duel.letter_points(p_words text[], p_colors text[]) returns int
language sql immutable set search_path = ''
as $$
  select coalesce(sum(5 * l.placed + 2 * greatest(l.found - l.placed, 0)), 0)::int
  from (
    select t.letter, count(distinct t.at) filter (where t.color = '2') as placed,
      max(t.found) as found
    from (
      -- One guess can find the same letter twice, if the word has it twice.
      select c.letter, c.at, c.color, count(*) over (partition by c.turn, c.letter) as found
      from (
        select w.turn, a.at, substr(w.word, a.at, 1) as letter,
          substr(p_colors[w.turn], a.at, 1) as color
        from unnest(p_words) with ordinality w(word, turn), generate_series(1, 5) as a(at)
      ) c
      where c.color <> '0'
    ) t
    group by t.letter
  ) l
$$;

/* Adds the points of a group's open round to the scores. */
create or replace function duel.add_points(p_match uuid) returns void
language sql volatile set search_path = ''
as $$
  -- Whoever solved the word has theirs already.
  update duel.guesses g set points = l.points
  from (
    select o.round, o.seat, max(o.turn) as turn,
      duel.letter_points(
        array_agg(o.word order by o.turn), array_agg(o.colors order by o.turn)
      ) as points
    from duel.guesses o join duel.rounds r on r.match_id = o.match_id and r.number = o.round
    where o.match_id = p_match and r.ended_at is null
    group by o.round, o.seat
    having max(o.points) is null
  ) l
  where g.match_id = p_match and g.round = l.round and g.seat = l.seat and g.turn = l.turn;

  update duel.players p set score = p.score + g.points
  from duel.guesses g join duel.rounds r on r.match_id = g.match_id and r.number = g.round
  where p.match_id = p_match and g.match_id = p_match and g.seat = p.seat
    and g.points is not null and r.ended_at is null
$$;

/* Places everyone in a group by the rounds that ended. Never runs after the match, so going home
   can't change a result. The last player left wins whatever the points. */
create or replace function duel.rank_players(p_match uuid, p_last smallint default null) returns void
language sql volatile set search_path = ''
as $$
  update duel.players p set place = r.place
  from (
    select q.seat, rank() over (
      order by q.gave_up, p_last is distinct from q.seat, q.score desc,
        count(g.turn) desc, coalesce(sum(g.received_at - d.starts_at), '0')
    ) as place
    from duel.players q
    left join (
      duel.guesses g
      join duel.rounds d
        on d.match_id = g.match_id and d.number = g.round and d.ended_at is not null
    ) on g.match_id = q.match_id and g.seat = q.seat and g.colors = '22222'
    where q.match_id = p_match
    group by q.seat, q.gave_up, q.score
  ) r
  where p.match_id = p_match and p.seat = r.seat and (
    p_last is not null or exists (
      select 1 from duel.rounds d where d.match_id = p_match and d.ended_at is not null
    )
  )
$$;

/* Ends a group's round once nobody who is here can still guess, or its time is up. Then adds the
   next one or finishes the match. Returns whether it did. */
create or replace function duel.end_group_round(p_match uuid) returns boolean
language plpgsql set search_path = ''
as $$
declare
  v_now timestamptz := duel.clock();
  v_settings duel.settings;
  v_round duel.rounds;
  v_here int;
  v_guessing int;
begin
  select * into v_settings from duel.settings;
  select * into v_round from duel.rounds r
  where r.match_id = p_match and r.ended_at is null and r.starts_at <= v_now;
  if v_round.number is null then
    return false;
  end if;

  select count(*), count(*) filter (where not h.is_done) into v_here, v_guessing
  from (
    select exists (
      select 1 from duel.guesses g
      where g.match_id = p_match and g.round = v_round.number and g.seat = p.seat
        and (g.colors = '22222' or g.turn = 6)
    ) as is_done
    from duel.players p
    where p.match_id = p_match and not p.gave_up and p.seen_at > v_now - v_settings.away_after
  ) h;
  -- With nobody here, someone may still be back in time.
  if v_round.ends_at > v_now and (v_here = 0 or v_guessing > 0) then
    return false;
  end if;

  if v_round.number >= v_settings.group_rounds then
    perform duel.finish(p_match, null, 'rounds');
    return true;
  end if;
  perform duel.add_points(p_match);
  update duel.rounds r set ended_at = v_now
  where r.match_id = p_match and r.number = v_round.number;
  perform duel.rank_players(p_match);
  perform duel.add_round(
    p_match, v_round.number + 1, v_now + v_settings.group_reveal + v_settings.countdown
  );
  perform duel.changed(p_match);
  return true;
end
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
    -- Five letters in the right spot, and a bonus that makes being early worth a lot.
    v_points := 25 + (array[75, 50, 35, 25, 15])[least(v_before + 1, 5)];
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
        'endsAt', duel.ms(v_ends_at)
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
  duel.letter_points(text[], text[])
from public, anon, authenticated;
