import { supabase } from './supabase'
import type { Game, Player, Result, Tournament } from './types'

/*
 * Local-first tournament changes.
 * Every change the organiser makes (a result, starting a tournament, the next round's pairings) is written to this
 * device first as an "op", shown immediately, and then synced to Supabase in the background. If the connection is down
 * the ops simply wait, in order, and are sent when it returns.
 */

export type GameRow = Game
export type Op =
  | { id: string; at: number; kind: 'result'; gameId: string; result: Result | null }
  | { id: string; at: number; kind: 'round'; games: GameRow[]; patch: Partial<Tournament> }
  | { id: string; at: number; kind: 'patch'; patch: Partial<Tournament> }
type NewOp =
  | { kind: 'result'; gameId: string; result: Result | null }
  | { kind: 'round'; games: GameRow[]; patch: Partial<Tournament> }
  | { kind: 'patch'; patch: Partial<Tournament> }

export interface Snapshot { tournament: Tournament; players: Player[]; games: Game[]; savedAt: number }

const EVT = 'chesshost:ops-changed'
const opsKey = (tid: string) => `chesshost:ops:${tid}`
const snapKey = (tid: string) => `chesshost:snap:${tid}`
const slugKey = (slug: string) => `chesshost:slug:${slug}`

export function uid(): string {
  const c: Crypto | undefined = typeof crypto !== 'undefined' ? crypto : undefined
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const b = new Uint8Array(16)
  if (c) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function isNetworkError(e: unknown): boolean {
  const m = String((e as { message?: string })?.message ?? e)
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed|network request failed|internet/i.test(m)
}

/* ---------- storage ---------- */
function get<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback } catch { return fallback }
}
function set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* storage full or blocked */ } }

export const readOps = (tid: string): Op[] => get<Op[]>(opsKey(tid), [])
function writeOps(tid: string, ops: Op[]) {
  try { if (ops.length) localStorage.setItem(opsKey(tid), JSON.stringify(ops)); else localStorage.removeItem(opsKey(tid)) } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(EVT, { detail: tid }))
}
export const onOpsChanged = (fn: (tid: string) => void) => {
  const h = (e: Event) => fn((e as CustomEvent<string>).detail)
  const s = (e: StorageEvent) => { if (e.key?.startsWith('chesshost:ops:')) fn(e.key.slice('chesshost:ops:'.length)) }
  window.addEventListener(EVT, h); window.addEventListener('storage', s)
  return () => { window.removeEventListener(EVT, h); window.removeEventListener('storage', s) }
}

export function queueOp(tid: string, op: NewOp) {
  let ops = readOps(tid)
  if (op.kind === 'result') ops = ops.filter((o) => !(o.kind === 'result' && o.gameId === op.gameId))   // latest wins
  ops.push({ ...op, id: uid(), at: Date.now() } as Op)
  writeOps(tid, ops)
}
export const clearOps = (tid: string) => writeOps(tid, [])

export function saveSnapshot(s: Snapshot) {
  set(snapKey(s.tournament.id), s)
  set(slugKey(s.tournament.slug), s.tournament.id)
}
export const readSnapshot = (tid: string) => get<Snapshot | null>(snapKey(tid), null)
export function readSnapshotBySlug(slug: string) {
  const id = get<string | null>(slugKey(slug), null)
  return id ? readSnapshot(id) : null
}

/* ---------- apply pending ops on top of the last known server state ---------- */
export function applyOps(base: { tournament: Tournament; games: Game[] }, ops: Op[]) {
  let tournament = base.tournament
  let games = base.games
  for (const op of ops) {
    if (op.kind === 'result') {
      games = games.map((g) => (g.id === op.gameId ? { ...g, result: op.result } : g))
    } else if (op.kind === 'round') {
      const have = new Set(games.map((g) => g.id))
      games = [...games, ...op.games.filter((g) => !have.has(g.id))]
      tournament = { ...tournament, ...op.patch }
    } else {
      tournament = { ...tournament, ...op.patch }
    }
  }
  if (games !== base.games) games = [...games].sort((a, b) => a.round - b.round || a.board - b.board)
  return { tournament, games }
}

/* ---------- send pending ops, in order ---------- */
export async function flushOps(tid: string): Promise<{ sent: number; error?: string }> {
  let sent = 0
  for (const op of readOps(tid)) {
    let error: { message: string } | null = null
    if (op.kind === 'result') {
      ;({ error } = await supabase.from('games').update({ result: op.result }).eq('id', op.gameId))
    } else if (op.kind === 'round') {
      ;({ error } = await supabase.from('games').upsert(op.games, { onConflict: 'id' }))      // upsert: safe to retry
      if (!error) ({ error } = await supabase.from('tournaments').update(op.patch).eq('id', tid))
    } else {
      ;({ error } = await supabase.from('tournaments').update(op.patch).eq('id', tid))
    }
    if (error) return isNetworkError(error) ? { sent } : { sent, error: error.message }
    writeOps(tid, readOps(tid).filter((o) => o.id !== op.id))
    sent++
  }
  return { sent }
}

/** Tournament-level changes still waiting to sync (so lists show a tournament you just started offline as live). */
export function withPendingPatches(t: Tournament): Tournament {
  let out = t
  for (const op of readOps(t.id)) if (op.kind === 'round' || op.kind === 'patch') out = { ...out, ...op.patch }
  return out
}
