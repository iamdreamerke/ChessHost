-- =====================================================================
-- ChessHost — open access + online / in-person events
-- Run ONCE in: Supabase Dashboard → SQL Editor → New query
-- Safe on your existing data. Run it BEFORE deploying the new code.
-- =====================================================================

-- 1) Events can be online or in person (with an optional venue)
alter table public.tournaments add column if not exists mode text not null default 'online' check (mode in ('online','offline'));
alter table public.tournaments add column if not exists venue text;

-- 2) Free for everyone: remove the plan limits (1 event / month, 12 players) and the plan column
drop trigger if exists tournaments_free_limit on public.tournaments;
drop trigger if exists players_free_limit on public.players;
drop function if exists public.enforce_tournament_limit();
drop function if exists public.enforce_player_limit();
drop function if exists public.owner_plan(uuid);
alter table public.profiles drop column if exists plan;
