alter table duel.players add column is_ready boolean not null default false;

create or replace function duel.player_view(p_match uuid, p_seat int) returns jsonb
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

create or replace function duel.begin_if_ready(p_match uuid) returns boolean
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

/* A heartbeat confirms presence, but only an explicit READY confirms intent. */
create function duel.ready(p_match uuid, p_word text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_seat smallint := duel.enter(p_match);
begin
  if p_word is distinct from 'ready' or not exists (
    select 1 from duel.matches m where m.id = p_match and m.status = 'waiting'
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

create function public.duel_ready(match_id uuid, word text) returns jsonb
language sql security invoker set search_path = ''
as $$ select duel.ready(match_id, word) $$;

revoke execute on function duel.ready(uuid, text), public.duel_ready(uuid, text) from public, anon;
grant execute on function duel.ready(uuid, text), public.duel_ready(uuid, text) to authenticated;
