-- The rules of live duels. The app never touches these tables. It calls the public.duel_*
-- functions at the end of this file, which check who is asking.

create schema duel;

-- Tables -----------------------------------------------------------------------------------------

create table duel.settings (
  only_row boolean primary key default true check (only_row),
  target_points int not null default 5,
  max_rounds int not null default 15,
  countdown interval not null default '3 seconds',
  round_length interval not null default '3 minutes',
  reveal interval not null default '5 seconds',
  heartbeat interval not null default '10 seconds',
  away_after interval not null default '20 seconds',
  gone_after interval not null default '60 seconds',
  code_expires interval not null default '10 minutes',
  keep_for interval not null default '7 days',
  -- The word lists loaded into duel.words. Apps with other lists can't play.
  list_version text not null default ''
);
insert into duel.settings default values;

create table duel.words (
  word text primary key check (word ~ '^[a-z]{5}$'),
  is_answer boolean not null
);
create index words_answers on duel.words (word) where is_answer;

create table duel.matches (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  is_hard boolean not null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished')),
  -- Goes up with every change, so apps can tell which copy is newer.
  version bigint not null default 1,
  winner_seat smallint,
  end_reason text check (
    end_reason in ('points', 'rounds', 'left', 'disconnected', 'abandoned', 'cancelled')
  ),
  next_match_id uuid references duel.matches (id) on delete set null,
  created_at timestamptz not null,
  finished_at timestamptz,
  check ((status = 'finished') = (end_reason is not null and finished_at is not null))
);
create unique index matches_open_code on duel.matches (code) where status = 'waiting';
create index matches_code on duel.matches (code);
create index matches_next on duel.matches (next_match_id);
create index matches_finished on duel.matches (finished_at);

create table duel.players (
  match_id uuid not null references duel.matches (id) on delete cascade,
  seat smallint not null check (seat in (1, 2)),
  user_id uuid not null,
  name text not null,
  score int not null default 0,
  seen_at timestamptz not null,
  wants_rematch boolean not null default false,
  primary key (match_id, seat),
  unique (match_id, user_id)
);
create index players_user on duel.players (user_id);

create table duel.rounds (
  match_id uuid not null references duel.matches (id) on delete cascade,
  number int not null,
  answer text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  ended_at timestamptz,
  winner_seat smallint,
  primary key (match_id, number),
  unique (match_id, answer)
);

create table duel.guesses (
  match_id uuid not null,
  round int not null,
  seat smallint not null,
  turn int not null check (turn between 1 and 6),
  word text not null,
  -- One digit per letter: 0 not in the word, 1 wrong spot, 2 right spot.
  colors text not null check (colors ~ '^[012]{5}$'),
  received_at timestamptz not null,
  primary key (match_id, round, seat, turn),
  foreign key (match_id, round) references duel.rounds (match_id, number) on delete cascade
);

-- A second lock. Players have no rights on these tables at all.
alter table duel.settings enable row level security;
alter table duel.words enable row level security;
alter table duel.matches enable row level security;
alter table duel.players enable row level security;
alter table duel.rounds enable row level security;
alter table duel.guesses enable row level security;

-- Small helpers ----------------------------------------------------------------------------------

/* The server's clock, which is the only one that counts. */
create function duel.clock() returns timestamptz
language sql volatile set search_path = ''
as $$ select clock_timestamp() $$;

create function duel.ms(p_time timestamptz) returns bigint
language sql immutable set search_path = ''
as $$ select floor(extract(epoch from p_time) * 1000)::bigint $$;

create function duel.ms(p_length interval) returns bigint
language sql immutable set search_path = ''
as $$ select floor(extract(epoch from p_length) * 1000)::bigint $$;

create function duel.caller() returns uuid
language plpgsql stable set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  return v_user;
end
$$;

/* The caller's seat. Refuses anyone who isn't in the match. */
create function duel.require_seat(p_match uuid) returns smallint
language plpgsql stable set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_seat smallint;
begin
  select p.seat into v_seat from duel.players p where p.match_id = p_match and p.user_id = v_user;
  if v_seat is null then
    raise exception 'Not in this match' using errcode = '42501';
  end if;
  return v_seat;
end
$$;

/* Lets both players know there is something new. The message itself says nothing about it. */
create function duel.changed(p_match uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_version bigint;
begin
  update duel.matches m set version = m.version + 1 where m.id = p_match
  returning m.version into v_version;
  perform realtime.send(
    jsonb_build_object('version', v_version), 'changed', 'duel:' || p_match, true
  );
end
$$;

-- What a player may see --------------------------------------------------------------------------

create function duel.side(p_seat smallint, p_viewer smallint) returns text
language sql immutable set search_path = ''
as $$ select case when p_seat = p_viewer then 'me' when p_seat is not null then 'them' end $$;

create function duel.player_view(p_match uuid, p_seat int) returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object(
    'name', p.name,
    'score', p.score,
    'isAway', p.seen_at < duel.clock() - s.away_after,
    'wantsRematch', p.wants_rematch
  )
  from duel.players p, duel.settings s
  where p.match_id = p_match and p.seat = p_seat
$$;

/* One player's guesses. Words are left out unless the viewer may read them. */
create function duel.guesses_view(p_match uuid, p_round int, p_seat int, p_show_words boolean)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('word', case when p_show_words then g.word end, 'colors', g.colors)
      order by g.turn
    ),
    '[]'
  )
  from duel.guesses g
  where g.match_id = p_match and g.round = p_round and g.seat = p_seat
$$;

/* The match as the player in one seat may see it. Every reply is built here. */
create function duel.view(p_match uuid, p_seat smallint) returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'version', m.version,
    'serverNow', duel.ms(duel.clock()),
    'status', m.status,
    'code', case when m.status = 'waiting' then m.code end,
    'expiresAt', duel.ms(m.created_at + s.code_expires),
    'isHard', m.is_hard,
    'timing', jsonb_build_object(
      'countdown', duel.ms(s.countdown),
      'reveal', duel.ms(s.reveal),
      'heartbeat', duel.ms(s.heartbeat),
      'goneAfter', duel.ms(s.gone_after)
    ),
    'me', duel.player_view(m.id, p_seat),
    'them', duel.player_view(m.id, 3 - p_seat),
    'rounds', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'number', r.number,
            'startsAt', duel.ms(r.starts_at),
            'endsAt', duel.ms(r.ends_at),
            'endedAt', duel.ms(r.ended_at),
            'winner', duel.side(r.winner_seat, p_seat),
            'word', case when r.ended_at is not null then r.answer end,
            'mine', duel.guesses_view(m.id, r.number, p_seat, true),
            'theirs', duel.guesses_view(m.id, r.number, 3 - p_seat, r.ended_at is not null)
          )
          order by r.number
        )
        from duel.rounds r
        where r.match_id = m.id
      ),
      '[]'
    ),
    'result', case
      when m.status = 'finished' then
        jsonb_build_object('winner', duel.side(m.winner_seat, p_seat), 'reason', m.end_reason)
    end,
    'nextMatchId', m.next_match_id
  )
  from duel.matches m, duel.settings s
  where m.id = p_match
$$;

create function duel.reply(p_match uuid, p_seat smallint, p_problem text default null)
returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object('match', case when p_match is not null then duel.view(p_match, p_seat) end)
    || case when p_problem is null then '{}' else jsonb_build_object('problem', p_problem) end
$$;

-- Rooms ------------------------------------------------------------------------------------------

create function duel.finish(p_match uuid, p_winner smallint, p_reason text) returns void
language plpgsql set search_path = ''
as $$
begin
  update duel.matches m
  set status = 'finished', winner_seat = p_winner, end_reason = p_reason, finished_at = duel.clock()
  where m.id = p_match;
  perform duel.changed(p_match);
end
$$;

/* The match a guest is in, if any. A room whose code ran out unused doesn't count. */
create function duel.open_match(p_user uuid) returns uuid
language sql volatile set search_path = ''
as $$
  select m.id
  from duel.players p
  join duel.matches m on m.id = p.match_id
  cross join duel.settings s
  where p.user_id = p_user
    and (
      m.status = 'playing'
      or m.status = 'waiting' and (
        m.created_at + s.code_expires > duel.clock()
        or exists (select 1 from duel.players o where o.match_id = m.id and o.seat = 2)
      )
    )
  order by m.created_at desc
  limit 1
$$;

/* What is wrong with a request to play, before looking at any room. */
create function duel.entry_problem(p_name text, p_list_version text) returns text
language sql stable set search_path = ''
as $$
  select case
    when p_name is null or p_name !~ '^[A-Za-z0-9]{2,12}$' then 'bad-name'
    when p_list_version is distinct from s.list_version then 'old-version'
  end
  from duel.settings s
$$;

/* Keeps one guest from entering two matches at once. */
create function duel.lock_guest(p_user uuid) returns void
language sql volatile set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended(p_user::text, 0)) $$;

/* Five characters without lookalikes such as 0 and O, and without vowels, so none spells a word. */
create function duel.new_code() returns text
language sql volatile set search_path = ''
as $$
  select string_agg(substr('23456789BCDFGHJKMNPQRSTVWXZ', 1 + floor(random() * 27)::int, 1), '')
  from generate_series(1, 5)
$$;

create function duel.seat_of(p_match uuid, p_user uuid) returns smallint
language sql stable set search_path = ''
as $$ select p.seat from duel.players p where p.match_id = p_match and p.user_id = p_user $$;

create function duel.create_room(p_name text, p_is_hard boolean, p_list_version text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_problem text := duel.entry_problem(p_name, p_list_version);
  v_open uuid;
  v_status text;
  v_match uuid;
begin
  if v_problem is not null then
    return duel.reply(null, null, v_problem);
  end if;
  perform duel.lock_guest(v_user);

  v_open := duel.open_match(v_user);
  if v_open is not null then
    select m.status into v_status from duel.matches m where m.id = v_open for update;
    if v_status = 'playing' then
      return duel.reply(v_open, duel.seat_of(v_open, v_user), 'already-playing');
    elsif v_status = 'waiting' then
      perform duel.finish(v_open, null, 'cancelled');
    end if;
  end if;

  -- Tries again in the rare case that another open room has the same code.
  while v_match is null loop
    insert into duel.matches (code, is_hard, created_at)
    values (duel.new_code(), coalesce(p_is_hard, false), duel.clock())
    on conflict (code) where status = 'waiting' do nothing
    returning id into v_match;
  end loop;
  insert into duel.players (match_id, seat, user_id, name, seen_at)
  values (v_match, 1, v_user, p_name, duel.clock());
  return duel.reply(v_match, 1::smallint);
end
$$;

create function duel.join_room(p_code text, p_name text, p_list_version text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_problem text := duel.entry_problem(p_name, p_list_version);
  v_open uuid;
  v_target uuid;
  v_match duel.matches;
begin
  if v_problem is not null then
    return duel.reply(null, null, v_problem);
  end if;
  perform duel.lock_guest(v_user);
  v_open := duel.open_match(v_user);

  select m.id into v_target from duel.matches m
  where m.code = upper(trim(p_code)) and m.status <> 'finished'
  order by (m.status = 'waiting') desc, m.created_at desc
  limit 1;

  -- Always in the same order, so two friends joining each other's rooms can't block each other.
  perform 1 from duel.matches m where m.id in (v_open, v_target) order by m.id for update;

  if exists (select 1 from duel.matches m where m.id = v_open and m.status = 'playing') then
    return duel.reply(v_open, duel.seat_of(v_open, v_user), 'already-playing');
  end if;

  select * into v_match from duel.matches m where m.id = v_target;
  if v_match.id is null or v_match.status = 'finished' then
    return duel.reply(null, null, 'not-found');
  elsif duel.seat_of(v_target, v_user) is not null then
    return duel.reply(v_target, duel.seat_of(v_target, v_user), 'own-room');
  elsif v_match.status = 'playing'
    or exists (select 1 from duel.players p where p.match_id = v_target and p.seat = 2) then
    return duel.reply(null, null, 'room-full');
  elsif v_match.created_at + (select s.code_expires from duel.settings s) <= duel.clock() then
    return duel.reply(null, null, 'expired');
  end if;

  if exists (select 1 from duel.matches m where m.id = v_open and m.status = 'waiting') then
    perform duel.finish(v_open, null, 'cancelled');
  end if;
  insert into duel.players (match_id, seat, user_id, name, seen_at)
  values (v_target, 2, v_user, p_name, duel.clock());
  update duel.matches m set status = 'playing' where m.id = v_target;
  perform duel.changed(v_target);
  return duel.reply(v_target, 2::smallint);
end
$$;

create function duel.get_match(p_match uuid) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.reply(p_match, duel.require_seat(p_match)) $$;

/* The match to go back to after the app was closed. */
create function duel.current() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_open uuid := duel.open_match(v_user);
begin
  return duel.reply(v_open, duel.seat_of(v_open, v_user));
end
$$;

/* Who may listen to a match's live messages. */
create function duel.is_member(p_match uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from duel.players p where p.match_id = p_match and p.user_id = auth.uid()
  )
$$;

-- What the app can call --------------------------------------------------------------------------

create function public.duel_create_room(player_name text, is_hard boolean, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.create_room(player_name, is_hard, list_version) $$;

create function public.duel_join_room(room_code text, player_name text, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.join_room(room_code, player_name, list_version) $$;

create function public.duel_get_match(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.get_match(match_id) $$;

create function public.duel_current() returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.current() $$;

-- Permissions ------------------------------------------------------------------------------------

-- Postgres lets everyone run a new function, and Supabase opens public ones to the app. Close them
-- all, then open each public.duel_* function, and the inner one it calls, to signed-in guests.
revoke all on schema duel from public;
revoke all on all tables in schema duel from public, anon, authenticated;
revoke execute on all functions in schema duel from public, anon, authenticated;
grant usage on schema duel to authenticated;
grant execute on function duel.is_member(uuid) to authenticated;

do $$
declare
  v_function record;
begin
  for v_function in
    select p.oid::regprocedure as public_name,
      (
        select i.oid::regprocedure from pg_proc i
        where i.pronamespace = 'duel'::regnamespace and i.proname = substr(p.proname, 6)
          and i.proargtypes = p.proargtypes
      ) as inner_name
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname like 'duel\_%'
  loop
    execute format('revoke execute on function %s from public, anon', v_function.public_name);
    execute format('grant execute on function %s to authenticated', v_function.public_name);
    execute format('grant execute on function %s to authenticated', v_function.inner_name);
  end loop;
end
$$;
