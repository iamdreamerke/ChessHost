-- =====================================================================
-- ChessHost — late entries migration
-- Run ONCE in: Supabase Dashboard → SQL Editor → New query
-- Only changes the join function (safe on your existing data).
-- =====================================================================
-- Players can now join from the link while a SWISS tournament is live (before the final round),
-- as long as the organiser has turned "Accept late entries" on. Round robin / knockout stay closed once started.

create or replace function public.join_tournament(p_slug text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t public.tournaments; pid uuid; n text := btrim(p_name);
begin
  select * into t from public.tournaments where slug = p_slug;
  if not found then raise exception 'Tournament not found'; end if;
  if t.status = 'finished' or not t.registration_open then raise exception 'Registration is closed'; end if;
  if t.status = 'live' and (t.format <> 'swiss' or t.current_round >= t.total_rounds) then
    raise exception 'Late entries are not available for this tournament';
  end if;
  if length(n) < 2 or length(n) > 40 then raise exception 'Enter a name between 2 and 40 characters'; end if;
  if exists (select 1 from public.players where tournament_id = t.id and lower(name) = lower(n)) then
    raise exception 'That name is already registered';
  end if;
  insert into public.players (tournament_id, name) values (t.id, n) returning id into pid;
  return pid;
end $$;

grant execute on function public.join_tournament(text, text) to anon, authenticated;
