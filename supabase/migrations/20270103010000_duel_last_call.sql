-- Once the first player of a group solves the word, the others have 15 seconds left.
alter table duel.settings
  add column last_call interval not null default '15 seconds';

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
    -- The first gets a point for every player at the start, and each one after that one fewer.
    select v_match.player_count - count(*) into v_points from duel.guesses g
    where g.match_id = p_match and g.round = p_round and g.points is not null;
  end if;
  insert into duel.guesses (match_id, round, seat, turn, word, colors, received_at, points)
  values (p_match, p_round, p_seat, p_turn, v_word, v_score, v_now, v_points);

  if v_match.kind = 'group' then
    if not duel.end_group_round(p_match) then
      -- Whoever solves it first shouldn't have to wait long for the others.
      update duel.rounds r
      set ends_at = case
        when v_points = v_match.player_count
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
