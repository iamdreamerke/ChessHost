# ChessHost ♟

Chess tournament hosting app — React + Vite + TypeScript + Supabase, with the dark chess.com-style UI.

**Features:** organiser accounts · create tournaments (Swiss / Round Robin / Knockout) · QR + link self-registration · saved player roster (CSV import) · auto pairings · result entry · live standings (Buchholz tie-break) · realtime TV display (Casual / Esports / Kids) · downloadable PNG/PDF certificates · online and in-person events with offline-safe result entry · free for everyone, with no plans or limits.

## Setup (5 minutes)

1. **Create a Supabase project** at https://supabase.com
2. **Run the schema:** Dashboard → SQL Editor → New query → paste all of `supabase/schema.sql` → Run
3. **Add your keys:** copy `.env.example` to `.env` and fill in (Dashboard → Project Settings → API)
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
4. **Install & run**
   ```bash
   npm install
   npm run dev
   ```
5. **While developing:** Dashboard → Authentication → Providers → Email → turn **off** "Confirm email" so sign-ups log in instantly.

## Routes

| Route | Who | What |
|---|---|---|
| `/login` | public | Sign in / create account |
| `/join/:slug` | public | Player self-registration (the QR code points here) |
| `/tv/:slug` | public | Full-screen live TV display (realtime) |
| `/tournaments` | organiser | Dashboard, create, invite, edit players, certificates |
| `/tournaments/:id` | organiser | Control room: pairings, results, next round |
| `/tournaments/:id/standings` | organiser | Full standings |
| `/tournaments/:id/tv` | organiser | TV preview, theme picker, full screen |
| `/players` | organiser | Saved roster, import CSV/TXT |
| `/settings` | organiser | Profile |

## How tournaments work

- **Swiss:** round 1 splits the seed list top-half vs bottom-half; later rounds pair by points, avoid rematches, balance colours, and give the bye to the lowest-ranked player who hasn't had one.
- **Round Robin:** circle method, every player meets every other once; odd player counts rotate the bye.
- **Knockout:** top seeds get byes to fill the bracket; winners advance; draws are disabled.
- Scoring: win 1, draw ½, bye 1. Tie-break: Buchholz → wins → name.
- Players are locked once a tournament starts. "Next round" unlocks when every result is in; the last round becomes "Finish tournament".

## Security notes

- Row Level Security is on for every table. Organisers only write to their own data.
- `tournaments`, `players` and `games` are **publicly readable** on purpose (the TV display and join page work without login). Don't put sensitive info in player names.
- Public sign-up goes through the `join_tournament()` function, which checks that registration is open and enforces name rules and the Free-plan player cap.

## Deploy

```bash
npm run build      # outputs dist/
```
Works on Vercel / Netlify / Cloudflare Pages (SPA rewrites included: `vercel.json`, `public/_redirects`).
Set the two `VITE_` env vars in the host, then add your deployed URL under Supabase → Authentication → URL Configuration (Site URL + Redirect URLs).

## Not wired up yet

- The control-room board is a decorative preview. Players play on their own boards (chess.com, OTB, etc.); you record the results.

## Online or in-person events

When you create a tournament, choose **Online** or **In person** (with an optional venue). In-person events are run over the board: you enter results in the control room as boards finish, and players can still register by QR code or link.

### If the connection drops

Results you enter while offline are saved on the device and shown immediately. A banner in the control room shows how many are waiting, and they sync automatically when the connection returns (or press **Sync now**). "Next round" waits until everything has synced.
Limits: keep the control room tab open (don't refresh it while offline), and use one device for results during an outage.

## Free for everyone

There are no plans, payments or limits. Run `supabase/migration-open-access.sql` once to remove the old limits from an existing database.

## Install as an app, and work offline

ChessHost is a progressive web app. On a phone or laptop open the site and use **Install app** in the sidebar (Chrome, Edge, Android), or on iPhone: Share → **Add to Home Screen**. Once installed (or even just opened once online) it loads with no internet.

**What works offline** (organiser device)
- Open the control room, enter results, start a tournament, and **generate the next round's pairings**. Everything is saved on the device first and shown immediately, then synced in order when the connection returns (a banner shows what is waiting; **Sync now** forces it).
- The tournaments list, standings, TV display and the chess clock.
- Open each tournament once while online so it is saved on the device.

**What needs a connection:** adding or editing players, invite/QR sign-ups, spectator pages for other people, and generating certificates for the first time (the artwork is then cached).

**Use one device** for results during an outage. If two devices change the same round while offline, the second to sync is rejected and you can retry or discard its changes.

When a new version is deployed, a banner offers **Refresh to update**. It never reloads on its own in the middle of a game.

## Chess clock

`/clock` (also in the sidebar) is a full-screen clock for over-the-board games: increment or delay, move counter, pause, low-time warning beeps, flag detection, screen kept awake, and **Face to face** mode that turns the top player's half upside down so the phone can lie flat between two players. Tap your own half after your move, or press Space on a laptop. It keeps exact time even if the screen locks or the page reloads.
From a board in the control room, **Open chess clock** uses that board's names and the tournament's time control, and records the result straight into the tournament (saved offline too).
