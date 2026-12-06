import { pairRound, totalRoundsFor, type Pairing } from './pairing'
import { queueOp, readOps, uid, type GameRow } from './offline'
import type { Game, Player, Tournament } from './types'

/* Starting a tournament and pairing rounds are computed on this device and queued, so they work with no connection. */

function rowsFor(tournamentId: string, round: number, pairs: Pairing[]): GameRow[] {
  return pairs.map((p, i) => ({
    id: uid(),
    tournament_id: tournamentId,
    round,
    board: i + 1,
    white_id: p.white,
    black_id: p.black,
    result: p.black ? null : '1-0',      // byes score automatically
  }))
}

export function startTournament(t: Tournament, players: Player[]) {
  if (players.length < 2) throw new Error('Add at least 2 players before starting.')
  if (readOps(t.id).some((o) => o.kind === 'round' && o.games.some((g) => g.round === 1))) return   // already queued
  const total = totalRoundsFor(t.format, players.length, t.total_rounds)
  const pairs = pairRound({ ...t, total_rounds: total }, players, [], 1)
  queueOp(t.id, {
    kind: 'round',
    games: rowsFor(t.id, 1, pairs),
    patch: { status: 'live', current_round: 1, total_rounds: total, registration_open: false },
  })
}

/** Moves to the next round, or finishes the tournament after the last one. */
export function advanceRound(t: Tournament, players: Player[], games: Game[]): { finished: boolean } {
  const current = games.filter((g) => g.round === t.current_round)
  if (current.some((g) => !g.result)) throw new Error('Enter every result before moving on.')

  const pending = readOps(t.id)
  if (t.current_round >= t.total_rounds) {
    if (!pending.some((o) => o.kind === 'patch' && o.patch.status === 'finished')) queueOp(t.id, { kind: 'patch', patch: { status: 'finished' } })
    return { finished: true }
  }

  const next = t.current_round + 1
  if (pending.some((o) => o.kind === 'round' && o.games.some((g) => g.round === next))) return { finished: false }   // double-click guard
  const pairs = pairRound(t, players, games, next)
  queueOp(t.id, { kind: 'round', games: rowsFor(t.id, next, pairs), patch: { current_round: next } })
  return { finished: false }
}
