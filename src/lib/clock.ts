/*
 * Chess clock logic. Everything is derived from timestamps (Date.now), never from counting ticks, so the clock stays
 * accurate when the tab is in the background, the screen locks, or the page is refreshed mid-game.
 */
export type Side = 'w' | 'b'
export interface ClockCfg { baseMs: number; incMs: number; delayMs: number }
export interface ClockState {
  cfg: ClockCfg
  w: number; b: number          // time left for each side at the start of the current turn
  turn: Side                    // whose clock is (or will be) counting
  started: boolean
  running: boolean
  since: number                 // timestamp when counting last (re)started
  elapsed: number               // ms of the current turn used before `since` (kept across pauses)
  moves: { w: number; b: number }
  flagged: Side | null
}

export const other = (s: Side): Side => (s === 'w' ? 'b' : 'w')

export const initClock = (cfg: ClockCfg): ClockState => ({
  cfg, w: cfg.baseMs, b: cfg.baseMs, turn: 'w', started: false, running: false, since: 0, elapsed: 0, moves: { w: 0, b: 0 }, flagged: null,
})

const turnElapsed = (s: ClockState, now: number) => s.elapsed + (s.running ? Math.max(0, now - s.since) : 0)

/** Time left for both sides right now, plus the remaining delay for the side to move. */
export function view(s: ClockState, now: number) {
  const used = Math.max(0, turnElapsed(s, now) - s.cfg.delayMs)
  const left = { w: s.w, b: s.b }
  if (s.started && !s.flagged) left[s.turn] = Math.max(0, left[s.turn] - used)
  const delayLeft = s.started && s.running && !s.flagged ? Math.max(0, s.cfg.delayMs - turnElapsed(s, now)) : 0
  return { w: left.w, b: left.b, delayLeft }
}

export function start(s: ClockState, now: number): ClockState {
  return s.started ? s : { ...s, started: true, running: true, since: now, elapsed: 0 }
}

/** Marks a flag fall once the side to move is out of time. Returns the same object when nothing changed. */
export function tick(s: ClockState, now: number): ClockState {
  if (!s.running || s.flagged) return s
  if (view(s, now)[s.turn] > 0) return s
  return { ...s, [s.turn]: 0, running: false, flagged: s.turn, elapsed: 0 }
}

/** The side to move presses its button: its clock stops (plus increment) and the opponent's starts. */
export function press(s: ClockState, side: Side, now: number): ClockState {
  if (!s.running || s.flagged || side !== s.turn) return s
  const t = tick(s, now)
  if (t.flagged) return t
  const left = view(s, now)[side]
  return { ...s, [side]: left + s.cfg.incMs, moves: { ...s.moves, [side]: s.moves[side] + 1 }, turn: other(side), since: now, elapsed: 0 }
}

export function pause(s: ClockState, now: number): ClockState {
  return s.running ? { ...s, running: false, elapsed: turnElapsed(s, now) } : s
}
export function resume(s: ClockState, now: number): ClockState {
  return s.started && !s.running && !s.flagged ? { ...s, running: true, since: now } : s
}

const pad = (n: number) => String(n).padStart(2, '0')
export function fmt(ms: number): string {
  const t = Math.max(0, Math.ceil(ms / 100) * 100)
  if (t < 20_000) return `0:${pad(Math.floor(t / 1000))}.${Math.floor((t % 1000) / 100)}`
  const total = Math.ceil(t / 1000)
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

export const cfgFrom = (minutes: number, incSec: number, delaySec: number): ClockCfg => ({
  baseMs: Math.round(minutes * 60_000), incMs: incSec * 1000, delayMs: delaySec * 1000,
})
