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
  -- How fresh both players' answers must be to start a match. More than half a heartbeat, so two
  -- apps find each other even without live messages.
  ready_for interval not null default '6 seconds',
  -- How long strangers have to type READY.
  ready_within interval not null default '20 seconds',
  code_expires interval not null default '10 minutes',
  keep_for interval not null default '7 days',
  -- How long a guest who doesn't come back is remembered.
  guests_for interval not null default '30 days',
  -- How long a player who was away can still come back to the result.
  result_for interval not null default '10 minutes',
  -- Groups only.
  max_players int not null default 10,
  group_rounds int not null default 5,
  group_reveal interval not null default '8 seconds',
  -- How long the others have left once the first player solves the word.
  last_call interval not null default '15 seconds',
  -- How long a player who is away keeps their seat in a room that hasn't started.
  seat_for interval not null default '2 minutes',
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
  -- A group's room holds up to max_players. With two in it, it becomes a duel at the start.
  kind text not null default 'duel' check (kind in ('duel', 'group')),
  -- Groups only: who may start, and from when the code's time counts.
  host_seat smallint,
  code_from timestamptz,
  -- How many there were at the start, which is what solving first is worth.
  player_count int,
  is_hard boolean not null,
  -- Against a stranger. With one player in it, a search. Its code is never shown or accepted.
  is_public boolean not null default false,
  -- By when both strangers must be ready. Private rooms have no limit.
  ready_by timestamptz,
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
create index matches_search on duel.matches (is_hard, created_at)
  where status = 'waiting' and is_public;

create table duel.players (
  match_id uuid not null references duel.matches (id) on delete cascade,
  -- 1 and 2 in a duel, up to max_players in a group.
  seat smallint not null check (seat between 1 and 10),
  user_id uuid not null,
  name text not null,
  score int not null default 0,
  seen_at timestamptz not null,
  -- When the app last answered while both players were in the room, before round 1.
  ready_at timestamptz,
  is_ready boolean not null default false,
  wants_rematch boolean not null default false,
  -- Went home or to another duel after this one.
  has_left boolean not null default false,
  -- Groups only.
  joined_at timestamptz,
  -- Left before the end. Unlike has_left, going home after the result doesn't count.
  gave_up boolean not null default false,
  place int,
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
  -- What the round was worth, on the guess that solved the word or else on the last one. Groups only.
  points int,
  primary key (match_id, round, seat, turn),
  foreign key (match_id, round) references duel.rounds (match_id, number) on delete cascade
);

-- Guests a host sent away, who can't come back to that room.
create table duel.removed_players (
  match_id uuid not null references duel.matches (id) on delete cascade,
  user_id uuid not null,
  primary key (match_id, user_id)
);

-- A second lock. Players have no rights on these tables at all.
alter table duel.settings enable row level security;
alter table duel.words enable row level security;
alter table duel.matches enable row level security;
alter table duel.players enable row level security;
alter table duel.rounds enable row level security;
alter table duel.guesses enable row level security;
alter table duel.removed_players enable row level security;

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

/* The caller's seat. Refuses anyone who isn't in the match, or who left a group before its end. */
create function duel.require_seat(p_match uuid) returns smallint
language plpgsql stable set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_seat smallint;
begin
  select p.seat into v_seat from duel.players p
  where p.match_id = p_match and p.user_id = v_user and not p.gave_up;
  if v_seat is null then
    raise exception 'Not in this match' using errcode = '42501';
  end if;
  return v_seat;
end
$$;

/* Lets the players know there is something new. The message itself says nothing about it, except for a
   guess in a group: ten apps would otherwise ask for the match after each one. */
create function duel.changed(p_match uuid, p_guess jsonb default null) returns void
language plpgsql set search_path = ''
as $$
declare
  v_version bigint;
begin
  update duel.matches m set version = m.version + 1 where m.id = p_match
  returning m.version into v_version;
  perform realtime.send(
    jsonb_build_object('version', v_version)
      || case when p_guess is null then '{}' else jsonb_build_object('guess', p_guess) end,
    'changed', 'duel:' || p_match, true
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
    'wantsRematch', p.wants_rematch,
    'isReady', p.is_ready,
    'hasLeft', p.has_left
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
    'code', case when m.status = 'waiting' and not m.is_public then m.code end,
    -- A search lasts as long as its app keeps asking.
    'expiresAt', duel.ms(
      case when m.is_public then duel.clock() + s.gone_after else m.created_at + s.code_expires end
    ),
    'isHard', m.is_hard,
    'isPublic', m.is_public,
    'readyBy', case when m.status = 'waiting' then duel.ms(m.ready_by) end,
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

/* What a round was worth to a player. Before it ends, only solving the word gives points. */
create function duel.points_view(p_match uuid, p_round int, p_seat smallint) returns int
language sql stable set search_path = ''
as $$
  select max(g.points) from duel.guesses g
  where g.match_id = p_match and g.round = p_round and g.seat = p_seat
$$;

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
create function duel.group_view(p_match uuid, p_seat smallint, p_is_brief boolean) returns jsonb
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

/* A group has its own field, because an app from before groups would take it for a duel. */
create function duel.reply(
  p_match uuid, p_seat smallint, p_problem text default null, p_is_brief boolean default false
) returns jsonb
language sql volatile set search_path = ''
as $$
  select case (select m.kind from duel.matches m where m.id = p_match)
      when 'duel' then jsonb_build_object('match', duel.view(p_match, p_seat))
      when 'group' then
        jsonb_build_object('match', null, 'group', duel.group_view(p_match, p_seat, p_is_brief))
      else jsonb_build_object('match', null)
    end
    || case when p_problem is null then '{}' else jsonb_build_object('problem', p_problem) end
$$;

-- Rooms ------------------------------------------------------------------------------------------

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
create function duel.add_points(p_match uuid) returns void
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
create function duel.rank_players(p_match uuid, p_last smallint default null) returns void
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

/* Ends a match. An open round is revealed without a winner, or dropped if it hadn't started. */
create function duel.finish(p_match uuid, p_winner smallint, p_reason text) returns void
language plpgsql set search_path = ''
as $$
declare
  v_is_group boolean;
begin
  select m.kind = 'group' into v_is_group from duel.matches m where m.id = p_match;
  if v_is_group then
    perform duel.add_points(p_match);
  end if;
  delete from duel.rounds r
  where r.match_id = p_match and r.ended_at is null and r.starts_at > duel.clock();
  update duel.rounds r set ended_at = duel.clock()
  where r.match_id = p_match and r.ended_at is null;
  if v_is_group then
    perform duel.rank_players(p_match, p_winner);
  end if;
  update duel.matches m
  set status = 'finished', winner_seat = p_winner, end_reason = p_reason, finished_at = duel.clock()
  where m.id = p_match;
  perform duel.changed(p_match);
end
$$;

/* The match a guest is in, if any. A duel's room whose code ran out unused doesn't count, and neither
   does a search that its app stopped asking about. */
create function duel.open_match(p_user uuid) returns uuid
language sql volatile set search_path = ''
as $$
  select m.id
  from duel.players p
  join duel.matches m on m.id = p.match_id
  cross join duel.settings s
  where p.user_id = p_user and not p.gave_up
    and (
      m.status = 'playing'
      or m.status = 'waiting' and (
        case
          when m.kind = 'group' then true
          when m.is_public then p.seen_at > duel.clock() - s.gone_after
          else m.created_at + s.code_expires > duel.clock()
        end
        or exists (select 1 from duel.players o where o.match_id = m.id and o.seat = 2)
      )
    )
  order by m.created_at desc
  limit 1
$$;

/* The match that ended while a guest was away, if they haven't left its result yet. */
create function duel.unseen_result(p_user uuid) returns uuid
language sql volatile set search_path = ''
as $$
  select m.id
  from duel.players p
  join duel.matches m on m.id = p.match_id
  cross join duel.settings s
  where p.user_id = p_user and not p.has_left
    and m.status = 'finished' and m.end_reason <> 'cancelled'
    -- A rematch moves both players of a duel. Playing again moves only those who press it.
    and (m.kind = 'group' or m.next_match_id is null)
    and m.finished_at + s.result_for > duel.clock()
  order by m.finished_at desc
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

/* Lets in one player at a time who looks for a match or joins a room. Two who search at once would
   otherwise miss each other. Comes after duel.lock_guest and before any match, so nothing can wait
   in a circle. */
create function duel.lock_search() returns void
language sql volatile set search_path = ''
as $$ select pg_advisory_xact_lock(hashtextextended('duel-search', 0)) $$;

/* What a stranger is called. Nobody types it, so nobody has to check it. */
create function duel.made_up_name(p_taken text default null) returns text
language plpgsql volatile set search_path = ''
as $$
declare
  v_first text[] := array[
    'Swift', 'Brave', 'Calm', 'Clever', 'Bright', 'Quick', 'Merry', 'Jolly', 'Gentle', 'Lucky',
    'Sunny', 'Witty', 'Bold', 'Happy', 'Nimble', 'Cosmic'
  ];
  v_last text[] := array[
    'Otter', 'Seal', 'Turtle', 'Puffin', 'Whale', 'Dolphin', 'Heron', 'Marlin', 'Squid', 'Orca',
    'Penguin', 'Walrus', 'Shrimp', 'Pelican'
  ];
  v_name text;
begin
  while v_name is null or v_name = p_taken loop
    v_name := v_first[1 + floor(random() * cardinality(v_first))::int] || ' '
      || v_last[1 + floor(random() * cardinality(v_last))::int];
  end loop;
  return v_name;
end
$$;

/* Five characters without lookalikes such as 0 and O, and without vowels, so none spells a word. */
create function duel.new_code() returns text
language sql volatile set search_path = ''
as $$
  select string_agg(substr('23456789BCDFGHJKMNPQRSTVWXZ', 1 + floor(random() * 27)::int, 1), '')
  from generate_series(1, 5)
$$;

create function duel.add_match(
  p_is_hard boolean, p_is_public boolean, p_kind text default 'duel'
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_match uuid;
begin
  -- Tries again in the rare case that another open room has the same code.
  while v_match is null loop
    insert into duel.matches (code, kind, is_hard, is_public, created_at)
    values (duel.new_code(), p_kind, p_is_hard, p_is_public, duel.clock())
    on conflict (code) where status = 'waiting' do nothing
    returning id into v_match;
  end loop;
  return v_match;
end
$$;

create function duel.seat_of(p_match uuid, p_user uuid) returns smallint
language sql stable set search_path = ''
as $$ select p.seat from duel.players p where p.match_id = p_match and p.user_id = p_user $$;

/* Finds a new host for a group's room if it lost its own, or closes it once it is empty. */
create function duel.tidy_room(p_match uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_longest smallint;
begin
  select p.seat into v_longest from duel.players p where p.match_id = p_match
  order by p.joined_at, p.seat limit 1;
  if v_longest is null then
    perform duel.finish(p_match, null, 'cancelled');
    return;
  end if;
  update duel.matches m set host_seat = v_longest
  where m.id = p_match and not exists (
    select 1 from duel.players p where p.match_id = p_match and p.seat = m.host_seat
  );
  perform duel.changed(p_match);
end
$$;

/* Takes a guest out of a match that hasn't started. That closes a duel, but not a group. */
create function duel.leave_open(p_match uuid, p_user uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from duel.matches m where m.id = p_match and m.kind = 'group') then
    delete from duel.players p where p.match_id = p_match and p.user_id = p_user;
    perform duel.tidy_room(p_match);
  else
    perform duel.finish(p_match, null, 'cancelled');
  end if;
end
$$;

/* Gives a guest the first free seat in a group's room, and the code its full time again. */
create function duel.take_seat(p_match uuid, p_user uuid, p_name text) returns smallint
language plpgsql set search_path = ''
as $$
declare
  v_seat smallint;
  v_name text := p_name;
  v_count int := 1;
begin
  select min(s) into v_seat from generate_series(1, 10) s
  where not exists (select 1 from duel.players p where p.match_id = p_match and p.seat = s);
  while exists (
    select 1 from duel.players p where p.match_id = p_match and lower(p.name) = lower(v_name)
  ) loop
    v_count := v_count + 1;
    v_name := p_name || ' ' || v_count;
  end loop;
  insert into duel.players (match_id, seat, user_id, name, seen_at, joined_at)
  values (p_match, v_seat, p_user, v_name, duel.clock(), duel.clock());
  update duel.matches m
  set code_from = duel.clock(), host_seat = coalesce(m.host_seat, v_seat)
  where m.id = p_match;
  perform duel.changed(p_match);
  return v_seat;
end
$$;

/* Where a guest is now, after closing a match they were away from for too long. */
create function duel.settle_open_match(p_user uuid) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_open uuid := duel.open_match(p_user);
begin
  perform 1 from duel.matches m where m.id = v_open for update;
  perform duel.advance(v_open);
  return duel.open_match(p_user);
end
$$;

/* Takes a guest out of their finished matches, so nobody waits for them to want a rematch. */
create function duel.leave_finished(p_user uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_match uuid;
  v_kind text;
begin
  -- In a fixed order, so two old opponents starting new duels at once can't block each other.
  perform 1 from duel.matches m
  where m.id in (select p.match_id from duel.players p where p.user_id = p_user and not p.has_left)
    and m.status = 'finished'
  order by m.id for update;
  for v_match, v_kind in
    update duel.players p set has_left = true, wants_rematch = false
    from duel.matches m
    where p.user_id = p_user and not p.has_left and m.id = p.match_id and m.status = 'finished'
    returning p.match_id, m.kind
  loop
    -- In a group, nobody waits for this player.
    if v_kind = 'duel' then
      perform duel.changed(v_match);
    end if;
  end loop;
end
$$;

create function duel.open_room(p_kind text, p_name text, p_is_hard boolean, p_list_version text)
returns jsonb
language plpgsql set search_path = ''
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
  perform duel.lock_search();

  v_open := duel.settle_open_match(v_user);
  if v_open is not null then
    select m.status into v_status from duel.matches m where m.id = v_open;
    if v_status = 'playing' then
      return duel.reply(v_open, duel.seat_of(v_open, v_user), 'already-playing');
    elsif v_status = 'waiting' then
      perform duel.leave_open(v_open, v_user);
    end if;
  end if;
  perform duel.leave_finished(v_user);

  v_match := duel.add_match(coalesce(p_is_hard, false), false, p_kind);
  if p_kind = 'group' then
    return duel.reply(v_match, duel.take_seat(v_match, v_user, p_name));
  end if;
  insert into duel.players (match_id, seat, user_id, name, seen_at)
  values (v_match, 1, v_user, p_name, duel.clock());
  return duel.reply(v_match, 1::smallint);
end
$$;

create function duel.create_room(p_name text, p_is_hard boolean, p_list_version text) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.open_room('duel', p_name, p_is_hard, p_list_version) $$;

create function duel.create_group(p_name text, p_is_hard boolean, p_list_version text) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.open_room('group', p_name, p_is_hard, p_list_version) $$;

/* Joins the room with this code. An app that doesn't know groups can only join a duel. */
create function duel.enter_room(
  p_code text, p_name text, p_list_version text, p_knows_groups boolean
) returns jsonb
language plpgsql set search_path = ''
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
  perform duel.lock_search();
  v_open := duel.open_match(v_user);

  select m.id into v_target from duel.matches m
  where m.code = upper(trim(p_code)) and m.status <> 'finished' and not m.is_public
  order by (m.status = 'waiting') desc, m.created_at desc
  limit 1;

  -- Always in the same order, so two friends joining each other's rooms can't block each other.
  perform 1 from duel.matches m where m.id in (v_open, v_target) order by m.id for update;
  perform duel.advance(v_open);

  if exists (select 1 from duel.matches m where m.id = v_open and m.status = 'playing') then
    return duel.reply(v_open, duel.seat_of(v_open, v_user), 'already-playing');
  end if;

  select * into v_match from duel.matches m where m.id = v_target;
  if v_match.id is null or v_match.status = 'finished' or exists (
    select 1 from duel.removed_players r where r.match_id = v_target and r.user_id = v_user
  ) then
    return duel.reply(null, null, 'not-found');
  elsif v_match.kind = 'group' and not p_knows_groups then
    return duel.reply(null, null, 'old-version');
  elsif v_match.kind = 'group' then
    -- Whoever left the match is out for good, although their seat stays for the ranking.
    if exists (
      select 1 from duel.players p
      where p.match_id = v_target and p.user_id = v_user and not p.gave_up
    ) then
      return duel.reply(v_target, duel.seat_of(v_target, v_user));
    elsif v_match.status = 'playing' then
      return duel.reply(null, null, 'started');
    elsif v_match.code_from + (select s.code_expires from duel.settings s) <= duel.clock() then
      return duel.reply(null, null, 'expired');
    end if;
    -- Frees the seats of players who have been away for too long.
    perform duel.advance(v_target);
    if (select count(*) from duel.players p where p.match_id = v_target)
      >= (select s.max_players from duel.settings s) then
      return duel.reply(null, null, 'room-full');
    end if;
  elsif duel.seat_of(v_target, v_user) is not null then
    return duel.reply(v_target, duel.seat_of(v_target, v_user), 'own-room');
  elsif v_match.status = 'playing'
    or exists (select 1 from duel.players p where p.match_id = v_target and p.seat = 2) then
    -- Not full, if it was a group's room before two players started a duel in it.
    return duel.reply(null, null, case
      when p_knows_groups and v_match.player_count is not null then 'started' else 'room-full'
    end);
  elsif v_match.created_at + (select s.code_expires from duel.settings s) <= duel.clock() then
    return duel.reply(null, null, 'expired');
  end if;

  if exists (select 1 from duel.matches m where m.id = v_open and m.status = 'waiting') then
    perform duel.leave_open(v_open, v_user);
  end if;
  perform duel.leave_finished(v_user);
  if v_match.kind = 'group' then
    return duel.reply(v_target, duel.take_seat(v_target, v_user, p_name));
  end if;
  insert into duel.players (match_id, seat, user_id, name, seen_at, ready_at)
  values (v_target, 2, v_user, p_name, duel.clock(), duel.clock());
  -- The host's app answers this with a heartbeat, which starts the match.
  perform duel.changed(v_target);
  return duel.reply(v_target, 2::smallint);
end
$$;

create function duel.join_room(p_code text, p_name text, p_list_version text) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.enter_room(p_code, p_name, p_list_version, false) $$;

create function duel.join_group(p_code text, p_name text, p_list_version text) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.enter_room(p_code, p_name, p_list_version, true) $$;

/* Joins the stranger who has waited longest in the same mode, or waits for one. The app asks again
   and again while it waits, which also shows that the player is still there. */
create function duel.find_match(p_is_hard boolean, p_list_version text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_is_hard boolean := coalesce(p_is_hard, false);
  v_settings duel.settings;
  v_open duel.matches;
  v_target uuid;
  v_name text;
begin
  select * into v_settings from duel.settings;
  if p_list_version is distinct from v_settings.list_version then
    return duel.reply(null, null, 'old-version');
  end if;
  perform duel.lock_guest(v_user);
  perform duel.lock_search();

  v_target := duel.settle_open_match(v_user);
  select * into v_open from duel.matches m where m.id = v_target;
  if v_open.status = 'playing' then
    return duel.reply(v_open.id, duel.seat_of(v_open.id, v_user), 'already-playing');
  elsif v_open.kind = 'duel'
    and exists (select 1 from duel.players p where p.match_id = v_open.id and p.seat = 2) then
    -- Paired already, or with a friend while another tab was still searching.
    return duel.reply(v_open.id, duel.seat_of(v_open.id, v_user));
  end if;

  select m.id, p.name into v_target, v_name
  from duel.matches m
  join duel.players p on p.match_id = m.id
  where m.status = 'waiting' and m.is_public and m.is_hard = v_is_hard
    and p.user_id <> v_user and p.seen_at > duel.clock() - v_settings.away_after
    and not exists (select 1 from duel.players o where o.match_id = m.id and o.seat = 2)
  order by m.created_at
  limit 1
  for update of m;

  if v_target is null and v_open.is_public and v_open.is_hard = v_is_hard then
    update duel.players p set seen_at = duel.clock() where p.match_id = v_open.id;
    return duel.reply(v_open.id, 1::smallint);
  end if;

  if v_open.id is not null then
    perform duel.leave_open(v_open.id, v_user);
  end if;
  perform duel.leave_finished(v_user);
  if v_target is null then
    v_target := duel.add_match(v_is_hard, true);
    insert into duel.players (match_id, seat, user_id, name, seen_at)
    values (v_target, 1, v_user, duel.made_up_name(), duel.clock());
    return duel.reply(v_target, 1::smallint);
  end if;
  insert into duel.players (match_id, seat, user_id, name, seen_at, ready_at)
  values (v_target, 2, v_user, duel.made_up_name(v_name), duel.clock(), duel.clock());
  update duel.matches m set ready_by = duel.clock() + v_settings.ready_within where m.id = v_target;
  perform duel.changed(v_target);
  return duel.reply(v_target, 2::smallint);
end
$$;

create function duel.get_match(p_match uuid) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.reply(p_match, duel.require_seat(p_match)) $$;

/* The match to go back to after the app was closed, or how it ended. */
create function duel.current() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := duel.caller();
  v_match uuid := coalesce(duel.settle_open_match(v_user), duel.unseen_result(v_user));
begin
  return duel.reply(v_match, duel.seat_of(v_match, v_user));
end
$$;

/* Who may listen to a match's live messages. */
create function duel.is_member(p_match uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from duel.players p
    where p.match_id = p_match and p.user_id = auth.uid() and not p.gave_up
  )
$$;

-- Guesses ----------------------------------------------------------------------------------------

/* The colors of a guess. Must match src/engine/feedback.ts. */
create function duel.score(p_guess text, p_answer text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_colors text[] := array['0', '0', '0', '0', '0'];
  -- Letters of the answer that no green tile has used.
  v_left text := '';
  v_at int;
begin
  for i in 1..5 loop
    if substr(p_guess, i, 1) = substr(p_answer, i, 1) then
      v_colors[i] := '2';
    else
      v_left := v_left || substr(p_answer, i, 1);
    end if;
  end loop;
  for i in 1..5 loop
    v_at := strpos(v_left, substr(p_guess, i, 1));
    if v_colors[i] = '0' and v_at > 0 then
      v_colors[i] := '1';
      v_left := overlay(v_left placing '' from v_at for 1);
    end if;
  end loop;
  return array_to_string(v_colors, '');
end
$$;

/* Hard mode: greens stay in place and yellows are used again. Must match src/engine/hardMode.ts. */
create function duel.breaks_hard_mode(p_guess text, p_earlier text[], p_colors text[])
returns boolean
language sql immutable set search_path = ''
as $$
  with tiles as (
    select g.turn, spot, substr(g.word, spot, 1) as letter, substr(g.colors, spot, 1) as color
    from unnest(p_earlier, p_colors) with ordinality as g (word, colors, turn),
      generate_series(1, 5) as spot
  )
  select exists (select 1 from tiles where color = '2' and substr(p_guess, spot, 1) <> letter)
    or exists (
      select 1 from tiles where color <> '0'
      group by turn, letter
      having count(*) > length(p_guess) - length(replace(p_guess, letter, ''))
    )
$$;

-- Rounds -----------------------------------------------------------------------------------------

/* Adds a round with a word this match hasn't used. gen_random_uuid can't be predicted, unlike
   random(). */
create function duel.add_round(p_match uuid, p_number int, p_starts_at timestamptz) returns void
language sql volatile set search_path = ''
as $$
  insert into duel.rounds (match_id, number, answer, starts_at, ends_at)
  select p_match, p_number, w.word, p_starts_at, p_starts_at + s.round_length
  from duel.settings s, duel.words w
  where w.is_answer
    and not exists (select 1 from duel.rounds r where r.match_id = p_match and r.answer = w.word)
  order by gen_random_uuid()
  limit 1
$$;

/* Ends the open round, gives the point, and adds the next round or finishes the match. The next
   round starts by itself after the reveal and the countdown, so no timer has to fire here. */
create function duel.end_round(p_match uuid, p_number int, p_winner smallint, p_at timestamptz)
returns void
language plpgsql set search_path = ''
as $$
declare
  v_settings duel.settings;
  v_first int;
  v_second int;
begin
  select * into v_settings from duel.settings;
  update duel.rounds r set ended_at = p_at, winner_seat = p_winner
  where r.match_id = p_match and r.number = p_number;
  update duel.players p set score = p.score + 1 where p.match_id = p_match and p.seat = p_winner;
  select max(p.score) filter (where p.seat = 1), max(p.score) filter (where p.seat = 2)
  into v_first, v_second
  from duel.players p where p.match_id = p_match;

  if greatest(v_first, v_second) >= v_settings.target_points then
    perform duel.finish(p_match, p_winner, 'points');
  elsif p_number >= v_settings.max_rounds then
    perform duel.finish(
      p_match, case when v_first > v_second then 1 when v_second > v_first then 2 end::smallint,
      'rounds'
    );
  else
    perform duel.add_round(p_match, p_number + 1, p_at + v_settings.reveal + v_settings.countdown);
    perform duel.changed(p_match);
  end if;
end
$$;

/* Ends a group's round once nobody who is here can still guess, or its time is up. Then adds the
   next one or finishes the match. Returns whether it did. */
create function duel.end_group_round(p_match uuid) returns boolean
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

/* The part of duel.advance for groups. */
create function duel.advance_group(p_match uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_now timestamptz := duel.clock();
  v_settings duel.settings;
  v_match duel.matches;
  v_were int;
  v_here smallint[];
begin
  select * into v_settings from duel.settings;
  select * into v_match from duel.matches m where m.id = p_match;
  if v_match.status = 'waiting' then
    select count(*) into v_were from duel.players p where p.match_id = p_match;
    delete from duel.players p
    where p.match_id = p_match and p.seat <> v_match.host_seat
      and p.seen_at <= v_now - v_settings.seat_for;
    -- A host without company keeps the room, or sharing its code from another app would lose it.
    -- Someone joining is what brings them back, so they have as long again from then.
    delete from duel.players p
    where p.match_id = p_match and p.seat = v_match.host_seat
      and greatest(p.seen_at, v_match.code_from) <= v_now - v_settings.seat_for
      and exists (select 1 from duel.players o where o.match_id = p_match and o.seat <> p.seat);
    if v_match.code_from + v_settings.code_expires <= v_now and not exists (
      select 1 from duel.players p
      where p.match_id = p_match and p.seen_at > v_now - v_settings.seat_for
    ) then
      perform duel.finish(p_match, null, 'cancelled');
    elsif (select count(*) from duel.players p where p.match_id = p_match) < v_were then
      perform duel.tidy_room(p_match);
    end if;
  elsif v_match.status = 'playing' then
    select coalesce(array_agg(p.seat), '{}') into v_here
    from duel.players p
    where p.match_id = p_match and not p.gave_up and p.seen_at > v_now - v_settings.gone_after;
    if cardinality(v_here) = 0 then
      perform duel.finish(p_match, null, 'abandoned');
    elsif cardinality(v_here) = 1 then
      perform duel.finish(p_match, v_here[1], case
        when exists (
          select 1 from duel.players p
          where p.match_id = p_match and not p.gave_up and p.seat <> v_here[1]
        ) then 'disconnected' else 'left'
      end);
    else
      perform duel.end_group_round(p_match);
    end if;
  end if;
end
$$;

/* Ends whatever ran out of time: a player's absence, a round or an unused room. The caller must hold
   the match's row lock. */
create function duel.advance(p_match uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_now timestamptz := duel.clock();
  v_settings duel.settings;
  v_match duel.matches;
  v_here smallint[];
  v_is_ready boolean;
  v_round int;
begin
  select * into v_settings from duel.settings;
  select * into v_match from duel.matches m where m.id = p_match;
  if v_match.kind = 'group' then
    perform duel.advance_group(p_match);
    return;
  end if;
  select coalesce(array_agg(p.seat), '{}') into v_here
  from duel.players p
  where p.match_id = p_match and p.seen_at > v_now - v_settings.gone_after;

  if v_match.status = 'waiting' then
    if v_match.ready_by is not null then
      -- Once both are ready, the start still needs a sign of life from both apps.
      select bool_and(p.is_ready) into v_is_ready from duel.players p where p.match_id = p_match;
      if v_now >= v_match.ready_by
        and (not v_is_ready or v_now >= v_match.ready_by + v_settings.ready_for) then
        perform duel.finish(p_match, null, 'cancelled');
      end if;
    elsif cardinality(v_here) = 0
      and (v_match.is_public or v_match.created_at + v_settings.code_expires <= v_now) then
      perform duel.finish(p_match, null, 'cancelled');
    end if;
  elsif v_match.status = 'playing' then
    if cardinality(v_here) = 0 then
      perform duel.finish(p_match, null, 'abandoned');
    elsif cardinality(v_here) = 1 then
      perform duel.finish(p_match, v_here[1], 'disconnected');
    else
      select r.number into v_round from duel.rounds r
      where r.match_id = p_match and r.ended_at is null and r.ends_at <= v_now;
      if v_round is not null then
        perform duel.end_round(p_match, v_round, null, v_now);
      end if;
    end if;
  end if;
end
$$;

/* Starts a waiting match once both players' apps have just answered. Someone who shared the code
   from another app may have been here a moment ago, and still miss the start. */
create function duel.begin_if_ready(p_match uuid) returns boolean
language plpgsql set search_path = ''
as $$
declare
  v_now timestamptz := duel.clock();
  v_settings duel.settings;
begin
  select * into v_settings from duel.settings;
  if (
    select count(*) from duel.players p
    where p.match_id = p_match and p.is_ready and p.ready_at >= v_now - v_settings.ready_for
  ) < 2 then
    return false;
  end if;
  update duel.matches m set status = 'playing' where m.id = p_match and m.status = 'waiting';
  if not found then
    return false;
  end if;
  perform duel.add_round(p_match, 1, v_now + v_settings.countdown);
  return true;
end
$$;

/* Locks the match, so requests are handled one at a time, in the order they got here. */
create function duel.enter(p_match uuid) returns smallint
language plpgsql set search_path = ''
as $$
begin
  -- Strangers can't make anyone wait for the lock.
  perform duel.require_seat(p_match);
  perform 1 from duel.matches m where m.id = p_match for update;
  perform duel.advance(p_match);
  -- A group's player may have lost their seat meanwhile, or got another one.
  return duel.require_seat(p_match);
end
$$;

/* Notes that a player is here, and tells the others if they were thought to be away. Comes after
   duel.enter, so someone who was gone for too long can't undo their own loss. */
create function duel.arrive(p_match uuid, p_seat smallint) returns void
language plpgsql set search_path = ''
as $$
declare
  v_now timestamptz := duel.clock();
  v_was_away boolean;
  v_was_ready boolean;
  v_can_start boolean;
begin
  select p.seen_at < v_now - s.away_after, coalesce(p.ready_at >= v_now - s.ready_for, false)
  into v_was_away, v_was_ready
  from duel.players p, duel.settings s where p.match_id = p_match and p.seat = p_seat;
  select m.kind = 'duel' and m.status = 'waiting' and (
    select count(*) from duel.players p where p.match_id = p_match
  ) = 2 into v_can_start
  from duel.matches m where m.id = p_match;

  update duel.players p
  set seen_at = v_now, ready_at = case when v_can_start then v_now else p.ready_at end
  where p.match_id = p_match and p.seat = p_seat;
  -- The message also asks the other app to answer. It is sent only by a player who wasn't ready
  -- yet, or two apps would keep answering each other.
  if duel.begin_if_ready(p_match) or v_was_away or (v_can_start and not v_was_ready) then
    perform duel.changed(p_match);
  end if;
end
$$;

/* A heartbeat confirms presence, but only an explicit READY confirms intent. A duel starts once both
   are ready. In a group's room, it lets the host start. */
create function duel.ready(p_match uuid, p_word text) returns jsonb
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

/* Judges a guess in the open round. Returns what is wrong with it, or null once it is stored. */
create function duel.judge_guess(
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

create function duel.submit_guess(p_match uuid, p_round int, p_turn int, p_guess text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
  v_problem text;
begin
  perform duel.arrive(p_match, v_seat);
  v_problem := duel.judge_guess(p_match, v_seat, p_round, p_turn, p_guess);
  return duel.reply(p_match, v_seat, v_problem, true);
end
$$;

/* Says the player is still here, and moves the match on when time has run out. */
create function duel.heartbeat(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
begin
  perform duel.arrive(p_match, v_seat);
  return duel.reply(p_match, v_seat, p_is_brief => true);
end
$$;

-- What only a group's host can do -----------------------------------------------------------------

/* Why a player may not change a room, or null if they may. */
create function duel.host_problem(p_match uuid, p_seat smallint) returns text
language sql stable set search_path = ''
as $$
  select case
    when m.kind <> 'group' or m.status <> 'waiting' then 'started'
    when m.host_seat <> p_seat then 'not-host'
  end
  from duel.matches m where m.id = p_match
$$;

/* Takes the name too, because someone else may have taken the seat since the host looked. */
create function duel.remove_player(p_match uuid, p_seat int, p_name text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
  v_problem text;
  v_user uuid;
begin
  perform duel.arrive(p_match, v_seat);
  v_problem := duel.host_problem(p_match, v_seat);
  if v_problem is null and p_seat <> v_seat then
    delete from duel.players p where p.match_id = p_match and p.seat = p_seat and p.name = p_name
    returning p.user_id into v_user;
    if found then
      insert into duel.removed_players (match_id, user_id) values (p_match, v_user);
      perform duel.changed(p_match);
    end if;
  end if;
  return duel.reply(p_match, v_seat, v_problem);
end
$$;

/* Replaces the code of a room, so the old one lets nobody in any more. */
create function duel.new_code(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
  v_problem text;
  v_is_new boolean := false;
begin
  perform duel.arrive(p_match, v_seat);
  v_problem := duel.host_problem(p_match, v_seat);
  if v_problem is null then
    -- Tries again in the rare case that another open room has the same code.
    while not v_is_new loop
      begin
        update duel.matches m set code = duel.new_code(), code_from = duel.clock()
        where m.id = p_match;
        v_is_new := true;
      exception when unique_violation then
        null;
      end;
    end loop;
    perform duel.changed(p_match);
  end if;
  return duel.reply(p_match, v_seat, v_problem);
end
$$;

/* Starts a match for everyone in the room, here or away, once the host and someone else are ready.
   Waiting for all would let one missing player block the rest. Two players get a duel. */
create function duel.start(p_match uuid) returns jsonb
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

-- Leaving and rematches --------------------------------------------------------------------------

/* A group goes on without the player, who can't come back to it. */
create function duel.leave_group(p_match uuid, p_seat smallint) returns void
language plpgsql set search_path = ''
as $$
declare
  v_gave_up boolean;
  v_version bigint;
begin
  if exists (select 1 from duel.matches m where m.id = p_match and m.status = 'waiting') then
    perform duel.leave_open(p_match, duel.caller());
    return;
  end if;
  update duel.players p set has_left = true, gave_up = m.status = 'playing'
  from duel.matches m
  where m.id = p_match and p.match_id = p_match and p.seat = p_seat
  returning p.gave_up, m.version into v_gave_up, v_version;
  if not v_gave_up then
    return;
  end if;
  -- Only one may be left now, or nobody who still guesses.
  perform duel.advance(p_match);
  if exists (select 1 from duel.matches m where m.id = p_match and m.version = v_version) then
    perform duel.rank_players(p_match);
    perform duel.changed(p_match);
  end if;
end
$$;

/* Ends a duel for both, closes its waiting room, or goes home after the result. */
create function duel.leave(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint;
  v_status text;
  v_next uuid;
begin
  perform duel.require_seat(p_match);
  -- Guests first, as in duel.rematch, because this may close the next match too.
  perform duel.lock_guest(u.user_id)
  from (select p.user_id from duel.players p where p.match_id = p_match order by p.user_id) u;
  v_seat := duel.enter(p_match);
  if exists (select 1 from duel.matches m where m.id = p_match and m.kind = 'group') then
    perform duel.leave_group(p_match, v_seat);
    return duel.reply(null, null);
  end if;
  update duel.players p set has_left = true, wants_rematch = false
  where p.match_id = p_match and p.seat = v_seat;
  select m.status, m.next_match_id into v_status, v_next from duel.matches m where m.id = p_match;
  if v_status = 'playing' then
    perform duel.finish(p_match, (3 - v_seat)::smallint, 'left');
  elsif v_status = 'waiting' then
    perform duel.finish(p_match, null, 'cancelled');
  else
    perform duel.changed(p_match);
    -- The other player may have accepted a rematch just before, and would wait for nobody.
    select m.id into v_next from duel.matches m
    where m.id = v_next and m.status = 'waiting' for update;
    if v_next is not null then
      update duel.players p set has_left = true
      where p.match_id = v_next and p.user_id = duel.caller();
      perform duel.finish(v_next, null, 'cancelled');
    end if;
  end if;
  return duel.reply(p_match, v_seat);
end
$$;

/* Asks for a rematch. The second player to ask creates the new match. */
create function duel.rematch(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.require_seat(p_match);
  v_match duel.matches;
  v_next uuid;
begin
  -- Guests before matches, like every other function, so nothing can wait in a circle.
  perform duel.lock_guest(u.user_id)
  from (select p.user_id from duel.players p where p.match_id = p_match order by p.user_id) u;
  perform duel.enter(p_match);
  perform duel.arrive(p_match, v_seat);

  select * into v_match from duel.matches m where m.id = p_match;
  if v_match.kind <> 'duel' or v_match.status <> 'finished' or v_match.next_match_id is not null
    or exists (select 1 from duel.players p where p.match_id = p_match and p.has_left) then
    return duel.reply(p_match, v_seat);
  end if;

  update duel.players p set wants_rematch = true where p.match_id = p_match and p.seat = v_seat;
  if (select bool_and(p.wants_rematch) and count(*) = 2 from duel.players p where p.match_id = p_match)
  then
    v_next := duel.add_match(v_match.is_hard, v_match.is_public);
    insert into duel.players (match_id, seat, user_id, name, seen_at)
    select v_next, p.seat, p.user_id, p.name, p.seen_at
    from duel.players p where p.match_id = p_match;
    if v_match.is_public then
      update duel.matches m
      set ready_by = duel.clock() + (select s.ready_within from duel.settings s)
      where m.id = v_next;
    end if;
    update duel.matches m set next_match_id = v_next where m.id = p_match;
  end if;
  perform duel.changed(p_match);
  return duel.reply(p_match, v_seat);
end
$$;

/* Opens the next room of a group, or joins it if someone else from the match did. The host stays host.
   A friend who was faster only looks after the room until then. Says why someone is not with the others. */
create function duel.play_again(p_match uuid) returns jsonb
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
  v_problem text;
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
    if v_next.status = 'playing' then
      v_problem := 'started';
    elsif v_next.kind = 'group' and v_next.status = 'waiting'
      and (select count(*) from duel.players p where p.match_id = v_next.id)
        >= (select s.max_players from duel.settings s) then
      v_problem := 'room-full';
    end if;
    v_room := duel.add_match(v_match.is_hard, false, 'group');
    -- One that others can still join stays the place to meet.
    update duel.matches m set next_match_id = v_room
    where m.id = p_match and (v_next.status is distinct from 'waiting' or v_next.kind = 'duel');
  end if;
  v_new_seat := duel.take_seat(v_room, v_user, v_name);
  if v_match.host_seat = v_seat then
    update duel.matches m set host_seat = v_new_seat where m.id = v_room;
  end if;
  return duel.reply(v_room, v_new_seat, v_problem);
end
$$;

-- Clean-up ---------------------------------------------------------------------------------------

/* Closes matches that everyone walked away from, and deletes old ones. Runs on a schedule. */
create function duel.sweep() returns void
language plpgsql set search_path = ''
as $$
declare
  v_match uuid;
begin
  for v_match in
    select m.id from duel.matches m where m.status <> 'finished' for update skip locked
  loop
    perform duel.advance(v_match);
  end loop;
  delete from duel.matches m using duel.settings s
  where m.finished_at < duel.clock() - s.keep_for;
end
$$;

/* Deletes guests nobody has used for a long time. Runs on a schedule. An open app renews its session
   every hour, which doesn't count as signing in. */
create function duel.forget_guests() returns void
language sql volatile set search_path = ''
as $$
  delete from auth.users u using duel.settings s
  where u.is_anonymous
    and greatest(u.created_at, u.last_sign_in_at) < duel.clock() - s.guests_for
    and not exists (
      select 1 from auth.sessions e
      where e.user_id = u.id
        and greatest(e.created_at, e.updated_at, e.refreshed_at at time zone 'utc')
          >= duel.clock() - s.guests_for
    )
$$;

-- Live messages ----------------------------------------------------------------------------------

-- Only a match's players can listen to it. Nobody can send, because no policy allows it.
create policy "duel players can listen" on realtime.messages for select to authenticated
using (
  extension = 'broadcast'
  -- In a case, because Postgres could otherwise read the ID of a topic that has none.
  and case
    when (select realtime.topic()) ~ '^duel:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then duel.is_member(substr((select realtime.topic()), 6)::uuid)
    else false
  end
);

-- What the app can call --------------------------------------------------------------------------

create function public.duel_create_room(player_name text, is_hard boolean, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.create_room(player_name, is_hard, list_version) $$;

create function public.duel_join_room(room_code text, player_name text, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.join_room(room_code, player_name, list_version) $$;

create function public.duel_create_group(player_name text, is_hard boolean, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.create_group(player_name, is_hard, list_version) $$;

create function public.duel_join_group(room_code text, player_name text, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.join_group(room_code, player_name, list_version) $$;

create function public.duel_remove_player(match_id uuid, seat int, player_name text) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.remove_player(match_id, seat, player_name) $$;

create function public.duel_new_code(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.new_code(match_id) $$;

create function public.duel_start(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.start(match_id) $$;

create function public.duel_play_again(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.play_again(match_id) $$;

create function public.duel_find_match(is_hard boolean, list_version text) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.find_match(is_hard, list_version) $$;

create function public.duel_get_match(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.get_match(match_id) $$;

create function public.duel_current() returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.current() $$;

create function public.duel_submit_guess(
  match_id uuid, round_number int, turn_number int, guess text
) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.submit_guess(match_id, round_number, turn_number, guess) $$;

create function public.duel_ready(match_id uuid, word text) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.ready(match_id, word) $$;

create function public.duel_heartbeat(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.heartbeat(match_id) $$;

create function public.duel_leave(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.leave(match_id) $$;

create function public.duel_rematch(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.rematch(match_id) $$;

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
