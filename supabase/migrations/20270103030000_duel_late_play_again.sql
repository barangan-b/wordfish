-- Someone who presses Play again after the others have started, or when their room is full, is told why
-- they are alone in a new room.

/* Opens the next room of a group, or joins it if someone else from the match did. The host stays host.
   A friend who was faster only looks after the room until then. Says why someone is not with the others. */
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
