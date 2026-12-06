import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { applyOps, clearOps, flushOps, isNetworkError, onOpsChanged, readOps, readSnapshot, readSnapshotBySlug, saveSnapshot, type Op, type Snapshot } from '../lib/offline'
import type { Game, Player, Tournament } from '../lib/types'

interface Key { id?: string; slug?: string }

/**
 * Loads a tournament + players + games, keeps them live (Supabase Realtime + slow polling), and works offline:
 * the last good copy is cached on the device, and the organiser's own changes are applied on top of it until they sync.
 */
export function useTournament(key: Key) {
  const [base, setBase] = useState<Snapshot | null>(null)
  const [ops, setOps] = useState<Op[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [unreachable, setUnreachable] = useState(false)       // offline and nothing cached yet
  const [stale, setStale] = useState(false)                   // showing the cached copy
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const flushing = useRef(false)

  const load = useCallback(async () => {
    // show the copy saved on this device straight away; fresh data replaces it when it arrives
    const cached = key.id ? readSnapshot(key.id) : readSnapshotBySlug(key.slug ?? '')
    if (cached) { setBase((prev) => prev ?? cached); setLoading(false) }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {      // the browser knows we're offline: don't wait
      if (cached) setStale(true); else { setUnreachable(true); setLoading(false) }
      return
    }
    let q = supabase.from('tournaments').select('*')
    q = key.id ? q.eq('id', key.id) : q.eq('slug', key.slug ?? '')
    const { data: t, error } = await q.maybeSingle()
    if (error) {
      setStale(true)
      if (!cached) isNetworkError(error) ? setUnreachable(true) : setNotFound(true)
      setLoading(false)
      return
    }
    if (!t) { setNotFound(true); setLoading(false); return }
    const [p, g] = await Promise.all([
      supabase.from('players').select('*').eq('tournament_id', t.id).order('created_at').order('name'),
      supabase.from('games').select('*').eq('tournament_id', t.id).order('round').order('board'),
    ])
    if (p.error || g.error) { setStale(true); setLoading(false); return }       // keep whatever we already have
    const snap: Snapshot = { tournament: t as Tournament, players: (p.data ?? []) as Player[], games: (g.data ?? []) as Game[], savedAt: Date.now() }
    saveSnapshot(snap)
    setBase(snap); setStale(false); setNotFound(false); setUnreachable(false); setLoading(false)
  }, [key.id, key.slug])

  useEffect(() => { load() }, [load])

  const tid = key.id ?? base?.tournament.id

  // pending local changes for this tournament
  useEffect(() => {
    if (!tid) return
    setOps(readOps(tid))
    return onOpsChanged((changed) => { if (changed === tid) setOps(readOps(tid)) })
  }, [tid])

  useEffect(() => {
    const on = () => { setOnline(true); void load() }, off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [load])

  const flush = useCallback(async (manual = false) => {
    if (!tid || flushing.current || !readOps(tid).length) return
    if (manual) setSyncError(null)
    flushing.current = true; setSyncing(true)
    const r = await flushOps(tid)
    flushing.current = false; setSyncing(false)
    setSyncError(r.error ?? null)
    setOps(readOps(tid))
    if (r.sent) await load()
  }, [tid, load])

  // send changes as soon as we're online, and keep retrying while any are waiting
  useEffect(() => {
    if (!ops.length) return
    if (online && !syncError) void flush()
    const iv = setInterval(() => { if (!syncError) void flush() }, 15000)
    return () => clearInterval(iv)
  }, [ops.length, online, syncError, flush])

  const discard = useCallback(async () => {
    if (!tid) return
    clearOps(tid); setSyncError(null); setOps([])
    await load()
  }, [tid, load])

  const id = base?.tournament.id
  useEffect(() => {
    if (!id) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 150) }
    const ch = supabase
      .channel(`tournament-${id}-${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `tournament_id=eq.${id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `tournament_id=eq.${id}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tournaments', filter: `id=eq.${id}` }, refresh)
      .subscribe()
    const poll = setInterval(load, 20000)
    return () => { clearTimeout(timer); clearInterval(poll); supabase.removeChannel(ch) }
  }, [id, load])

  const merged = useMemo(() => (base ? applyOps(base, ops) : null), [base, ops])

  return {
    tournament: (merged?.tournament ?? null) as Tournament | null,
    players: base?.players ?? [],
    games: merged?.games ?? [],
    loading, notFound, unreachable, stale, online, syncing, syncError,
    pending: ops.length,
    reload: load,
    flush: () => flush(true),
    discard,
  }
}
