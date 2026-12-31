-- Groups of up to ten players in one room.
alter table duel.settings
  add column max_players int not null default 10,
  add column group_rounds int not null default 5,
  add column group_reveal interval not null default '8 seconds',
  add column seat_for interval not null default '2 minutes';
alter table duel.matches
  add column kind text not null default 'duel' check (kind in ('duel', 'group')),
  add column host_seat smallint,
  add column code_from timestamptz;
alter table duel.players drop constraint players_seat_check,
  add constraint players_seat_check check (seat between 1 and 10),
  add column joined_at timestamptz;
create table duel.removed_players (
  match_id uuid not null references duel.matches (id) on delete cascade,
  user_id uuid not null,
  primary key (match_id, user_id)
);
alter table duel.removed_players enable row level security;
revoke all on duel.removed_players from public, anon, authenticated;
drop function duel.add_match(boolean, boolean);

/* Lets the players know there is something new. The message itself says nothing about it. */
create or replace function duel.changed(p_match uuid) returns void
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

/* A group as the player in one seat may see it. */
create function duel.group_view(p_match uuid, p_seat smallint) returns jsonb
language sql volatile set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'version', m.version,
    'serverNow', duel.ms(duel.clock()),
    'status', m.status,
    'code', case when m.status = 'waiting' then m.code end,
    'expiresAt', duel.ms(m.code_from + s.code_expires),
    'lastsUntil', 0,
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
            'place', 0,
            'isAway', p.seen_at < duel.clock() - s.away_after,
            'hasLeft', false
          )
          order by p.joined_at, p.seat
        )
        from duel.players p
        where p.match_id = m.id
      ),
      '[]'
    ),
    'rounds', '[]'::jsonb,
    'result', case
      when m.status = 'finished' then jsonb_build_object('reason', m.end_reason)
    end
  )
  from duel.matches m, duel.settings s
  where m.id = p_match
$$;

/* A group has its own field, because an app from before groups would take it for a duel. */
create or replace function duel.reply(p_match uuid, p_seat smallint, p_problem text default null)
returns jsonb
language sql volatile set search_path = ''
as $$
  select case (select m.kind from duel.matches m where m.id = p_match)
      when 'duel' then jsonb_build_object('match', duel.view(p_match, p_seat))
      when 'group' then jsonb_build_object('match', null, 'group', duel.group_view(p_match, p_seat))
      else jsonb_build_object('match', null)
    end
    || case when p_problem is null then '{}' else jsonb_build_object('problem', p_problem) end
$$;

/* The match a guest is in, if any. A duel's room whose code ran out unused doesn't count, and neither
   does a search that its app stopped asking about. */
create or replace function duel.open_match(p_user uuid) returns uuid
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

create or replace function duel.create_room(p_name text, p_is_hard boolean, p_list_version text) returns jsonb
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
    if duel.seat_of(v_target, v_user) is not null then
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
    return duel.reply(null, null, 'room-full');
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

create or replace function duel.join_room(p_code text, p_name text, p_list_version text) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.enter_room(p_code, p_name, p_list_version, false) $$;

create function duel.join_group(p_code text, p_name text, p_list_version text) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select duel.enter_room(p_code, p_name, p_list_version, true) $$;

/* Joins the stranger who has waited longest in the same mode, or waits for one. The app asks again
   and again while it waits, which also shows that the player is still there. */
create or replace function duel.find_match(p_is_hard boolean, p_list_version text) returns jsonb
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

/* The part of duel.advance for groups. */
create function duel.advance_group(p_match uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_now timestamptz := duel.clock();
  v_settings duel.settings;
  v_match duel.matches;
  v_were int;
begin
  select * into v_settings from duel.settings;
  select * into v_match from duel.matches m where m.id = p_match;
  if v_match.status = 'waiting' then
    select count(*) into v_were from duel.players p where p.match_id = p_match;
    delete from duel.players p
    where p.match_id = p_match and p.seat <> v_match.host_seat
      and p.seen_at <= v_now - v_settings.seat_for;
    -- A host without company keeps the room, or sharing its code from another app would lose it.
    delete from duel.players p
    where p.match_id = p_match and p.seat = v_match.host_seat
      and p.seen_at <= v_now - v_settings.seat_for
      and exists (select 1 from duel.players o where o.match_id = p_match and o.seat <> p.seat);
    if v_match.code_from + v_settings.code_expires <= v_now and not exists (
      select 1 from duel.players p
      where p.match_id = p_match and p.seen_at > v_now - v_settings.seat_for
    ) then
      perform duel.finish(p_match, null, 'cancelled');
    elsif (select count(*) from duel.players p where p.match_id = p_match) < v_were then
      perform duel.tidy_room(p_match);
    end if;
  end if;
end
$$;

/* Ends whatever ran out of time: a player's absence, a round or an unused room. The caller must hold
   the match's row lock. */
create or replace function duel.advance(p_match uuid) returns void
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

/* Locks the match, so requests are handled one at a time, in the order they got here. */
create or replace function duel.enter(p_match uuid) returns smallint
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
create or replace function duel.arrive(p_match uuid, p_seat smallint) returns void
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

/* A heartbeat confirms presence, but only an explicit READY confirms intent. */
create or replace function duel.ready(p_match uuid, p_word text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
begin
  if p_word is distinct from 'ready' or not exists (
    select 1 from duel.matches m where m.id = p_match and m.kind = 'duel' and m.status = 'waiting'
    and (select count(*) from duel.players p where p.match_id = p_match) = 2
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

create function duel.remove_player(p_match uuid, p_seat int) returns jsonb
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
    delete from duel.players p where p.match_id = p_match and p.seat = p_seat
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

create function duel.leave_group(p_match uuid, p_seat smallint) returns void
language plpgsql set search_path = ''
as $$
begin
  if exists (select 1 from duel.matches m where m.id = p_match and m.status = 'waiting') then
    perform duel.leave_open(p_match, duel.caller());
  end if;
end
$$;

/* Ends a duel for both, closes its waiting room, or goes home after the result. A group goes on
   without the player. */
create or replace function duel.leave(p_match uuid) returns jsonb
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
create or replace function duel.rematch(p_match uuid) returns jsonb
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

create function public.duel_create_group(player_name text, is_hard boolean, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.create_group(player_name, is_hard, list_version) $$;

create function public.duel_join_group(room_code text, player_name text, list_version text)
returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.join_group(room_code, player_name, list_version) $$;

create function public.duel_remove_player(match_id uuid, seat int) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.remove_player(match_id, seat) $$;

create function public.duel_new_code(match_id uuid) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.new_code(match_id) $$;

-- Everyone may run a new function until it is closed.
revoke execute on function
  duel.group_view(uuid, smallint),
  duel.add_match(boolean, boolean, text),
  duel.tidy_room(uuid),
  duel.leave_open(uuid, uuid),
  duel.take_seat(uuid, uuid, text),
  duel.open_room(text, text, boolean, text),
  duel.create_group(text, boolean, text),
  duel.enter_room(text, text, text, boolean),
  duel.join_group(text, text, text),
  duel.advance_group(uuid),
  duel.host_problem(uuid, smallint),
  duel.remove_player(uuid, int),
  duel.new_code(uuid),
  duel.leave_group(uuid, smallint),
  public.duel_create_group(text, boolean, text),
  public.duel_join_group(text, text, text),
  public.duel_remove_player(uuid, int),
  public.duel_new_code(uuid)
from public, anon, authenticated;
grant execute on function
  duel.create_group(text, boolean, text),
  public.duel_create_group(text, boolean, text),
  duel.join_group(text, text, text),
  public.duel_join_group(text, text, text),
  duel.remove_player(uuid, int),
  public.duel_remove_player(uuid, int),
  duel.new_code(uuid),
  public.duel_new_code(uuid)
to authenticated;
