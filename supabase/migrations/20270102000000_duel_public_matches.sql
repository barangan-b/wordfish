-- Matches against strangers. A search is a waiting match with one player in it.
alter table duel.matches add column is_public boolean not null default false,
  add column ready_by timestamptz;
alter table duel.settings add column ready_within interval not null default '20 seconds';
create index matches_search on duel.matches (is_hard, created_at)
  where status = 'waiting' and is_public;
drop function duel.add_match(boolean);

/* The match as the player in one seat may see it. Every reply is built here. */
create or replace function duel.view(p_match uuid, p_seat smallint) returns jsonb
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

/* The match a guest is in, if any. A room whose code ran out unused doesn't count, and neither does
   a search that its app stopped asking about. */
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
          when m.is_public then p.seen_at > duel.clock() - s.gone_after
          else m.created_at + s.code_expires > duel.clock()
        end
        or exists (select 1 from duel.players o where o.match_id = m.id and o.seat = 2)
      )
    )
  order by m.created_at desc
  limit 1
$$;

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

create function duel.add_match(p_is_hard boolean, p_is_public boolean) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_match uuid;
begin
  -- Tries again in the rare case that another open room has the same code.
  while v_match is null loop
    insert into duel.matches (code, is_hard, is_public, created_at)
    values (duel.new_code(), p_is_hard, p_is_public, duel.clock())
    on conflict (code) where status = 'waiting' do nothing
    returning id into v_match;
  end loop;
  return v_match;
end
$$;

create or replace function duel.create_room(p_name text, p_is_hard boolean, p_list_version text) returns jsonb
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

  v_open := duel.settle_open_match(v_user);
  if v_open is not null then
    select m.status into v_status from duel.matches m where m.id = v_open;
    if v_status = 'playing' then
      return duel.reply(v_open, duel.seat_of(v_open, v_user), 'already-playing');
    elsif v_status = 'waiting' then
      perform duel.finish(v_open, null, 'cancelled');
    end if;
  end if;
  perform duel.leave_finished(v_user);

  v_match := duel.add_match(coalesce(p_is_hard, false), false);
  insert into duel.players (match_id, seat, user_id, name, seen_at)
  values (v_match, 1, v_user, p_name, duel.clock());
  return duel.reply(v_match, 1::smallint);
end
$$;

create or replace function duel.join_room(p_code text, p_name text, p_list_version text) returns jsonb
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
  perform duel.leave_finished(v_user);
  insert into duel.players (match_id, seat, user_id, name, seen_at, ready_at)
  values (v_target, 2, v_user, p_name, duel.clock(), duel.clock());
  -- The host's app answers this with a heartbeat, which starts the match.
  perform duel.changed(v_target);
  return duel.reply(v_target, 2::smallint);
end
$$;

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
  elsif exists (select 1 from duel.players p where p.match_id = v_open.id and p.seat = 2) then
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
    perform duel.finish(v_open.id, null, 'cancelled');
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

/* Ends the match for both, closes a waiting room, or goes home after the result. */
create or replace function duel.leave(p_match uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.require_seat(p_match);
  v_status text;
  v_next uuid;
begin
  -- Guests first, as in duel.rematch, because this may close the next match too.
  perform duel.lock_guest(u.user_id)
  from (select p.user_id from duel.players p where p.match_id = p_match order by p.user_id) u;
  perform duel.enter(p_match);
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
  if v_match.status <> 'finished' or v_match.next_match_id is not null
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

create function public.duel_find_match(is_hard boolean, list_version text) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.find_match(is_hard, list_version) $$;

-- Everyone may run a new function until it is closed.
revoke execute on function duel.lock_search(), duel.made_up_name(text),
  duel.add_match(boolean, boolean), duel.find_match(boolean, text),
  public.duel_find_match(boolean, text) from public, anon, authenticated;
grant execute on function duel.find_match(boolean, text), public.duel_find_match(boolean, text)
  to authenticated;
