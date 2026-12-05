import { supabase } from './supabase'
import type { Result } from './types'

/* Results entered while the connection is down are kept on this device and sent when it returns. */

export interface PendingResult { gameId: string; result: Result | null; at: number }
const key = (tournamentId: string) => `chesshost:outbox:${tournamentId}`

export function readOutbox(tournamentId: string): PendingResult[] {
  try { return JSON.parse(localStorage.getItem(key(tournamentId)) ?? '[]') as PendingResult[] } catch { return [] }
}
function writeOutbox(tournamentId: string, list: PendingResult[]) {
  try {
    if (list.length) localStorage.setItem(key(tournamentId), JSON.stringify(list))
    else localStorage.removeItem(key(tournamentId))
  } catch { /* storage full or blocked: nothing more we can do */ }
}

/** Keeps only the latest entry per game. */
export function queueResult(tournamentId: string, gameId: string, result: Result | null) {
  const rest = readOutbox(tournamentId).filter((p) => p.gameId !== gameId)
  writeOutbox(tournamentId, [...rest, { gameId, result, at: Date.now() }])
}

export function dropPending(tournamentId: string, gameId: string) {
  writeOutbox(tournamentId, readOutbox(tournamentId).filter((p) => p.gameId !== gameId))
}

export function isNetworkError(e: unknown): boolean {
  const m = String((e as { message?: string })?.message ?? e)
  return (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|networkerror|load failed|network request failed/i.test(m)
}

/** Sends queued results in order. Stops at the first network failure; drops entries the server refuses (e.g. deleted game). */
export async function flushOutbox(tournamentId: string): Promise<{ sent: number; left: number }> {
  let sent = 0
  for (const p of readOutbox(tournamentId)) {
    const { error } = await supabase.from('games').update({ result: p.result }).eq('id', p.gameId)
    if (error && isNetworkError(error)) break
    dropPending(tournamentId, p.gameId)
    if (!error) sent++
  }
  return { sent, left: readOutbox(tournamentId).length }
}
