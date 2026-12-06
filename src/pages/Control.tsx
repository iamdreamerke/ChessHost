import Icon from '../components/Icon'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import InviteModal from '../components/modals/InviteModal'
import PlayersModal from '../components/modals/PlayersModal'
import { useAuth } from '../hooks/useAuth'
import { useTournament } from '../hooks/useTournament'
import { supabase } from '../lib/supabase'
import { advanceRound, startTournament } from '../lib/actions'
import { queueOp } from '../lib/offline'
import { computeStandings, fmtPoints } from '../lib/standings'
import { FORMAT_LABEL, SPEED_LABEL, boardClock, canLateJoin, fmtDateWeekday, friendlyError, initials, liveUrl, modeLabel, resultText } from '../lib/utils'
import type { Result } from '../lib/types'

type Tab = 'pairings' | 'results' | 'standings'
const two = (n: number) => String(n).padStart(2, '0')

export default function Control() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const { tournament: t, players, games, loading, notFound, unreachable, reload, pending, online, syncing, syncError, flush, discard } = useTournament({ id })
  const [tab, setTab] = useState<Tab>('pairings')
  const [sel, setSel] = useState(0)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [playersOpen, setPlayersOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [nextMsg, setNextMsg] = useState('')

  const pname = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players])
  const round = useMemo(
    () => games.filter((g) => g.round === t?.current_round).sort((a, b) => a.board - b.board),
    [games, t?.current_round],
  )
  const rows = useMemo(() => computeStandings(players, games), [players, games])

  if (loading) return <div className="spinner">Loading…</div>
  if (unreachable) return <div className="notice">You're offline, and this tournament isn't saved on this device yet. Open it once while online and it will work offline after that. <Link to="/tournaments">Back</Link></div>
  if (notFound || !t) return <div className="notice">Tournament not found. <Link to="/tournaments">Back to tournaments</Link></div>
  if (t.owner_id !== user?.id) return <div className="notice">This tournament belongs to another organiser.</div>

  const subline = `${FORMAT_LABEL[t.format]} · ${SPEED_LABEL[t.speed]} · ${modeLabel(t)} · ${players.length} players · ${fmtDateWeekday(t.event_date)}`

  /* ---------------- lobby (not started yet) ---------------- */
  if (t.status === 'draft') {
    return (
      <>
        <div className="play-head">
          <div><div className="eyebrow">Not started</div><h1>{t.name}</h1><p className="sub">{subline}</p></div>
          <div className="play-head-actions"><span className="status draft">Draft</span></div>
        </div>
        {msg && <div className="notice">{msg}</div>}
        <div className="empty" style={{ maxWidth: 640, margin: '0 auto' }}>
          <div className="empty-mark"><Icon name="pawn" size={17} /></div>
          <h3>{players.length} player{players.length === 1 ? '' : 's'} registered</h3>
          <p>Add players, share the QR code so people can join themselves, then start when everyone is ready.</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-outline" onClick={() => setPlayersOpen(true)}>Edit players</button>
            <button className="btn btn-outline" onClick={() => setInviteOpen(true)}><Icon name="link" /> Invite</button>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true); setMsg('')
                try { startTournament(t, players) } catch (e) { setMsg(friendlyError(e)) }
                setBusy(false)
              }}
            >Start tournament</button>
          </div>
        </div>
        <PlayersModal tournament={playersOpen ? t : null} onClose={() => setPlayersOpen(false)} onChanged={reload} />
        <InviteModal tournament={inviteOpen ? t : null} onClose={() => setInviteOpen(false)} onChanged={reload} />
      </>
    )
  }

  /* ---------------- live / finished ---------------- */
  const idx = Math.min(sel, Math.max(0, round.length - 1))
  const g = round[idx]
  const white = g ? pname.get(g.white_id) ?? '—' : '—'
  const black = g ? (g.black_id ? pname.get(g.black_id) ?? '—' : 'Bye') : '—'
  const done = round.filter((x) => x.result).length
  const inRound = new Set(round.flatMap((x) => [x.white_id, x.black_id]).filter(Boolean) as string[])
  const waiting = players.filter((p) => !inRound.has(p.id))        // registered late: paired from the next round
  const allDone = round.length > 0 && done === round.length
  const lastRound = t.current_round >= t.total_rounds
  const finished = t.status === 'finished'

  function record(r: Result | null) {
    if (!g) return
    queueOp(t!.id, { kind: 'result', gameId: g.id, result: r })
    const text = r === '1-0' ? `${white} wins` : r === '0-1' ? `${black} wins` : r ? 'Draw' : ''
    const saved = r ? `Result recorded: ${text}.` : 'Result cleared.'
    setMsg(online ? saved : `${saved} Saved on this device, it will sync when you're back online.`)
  }

  function next() {
    setMsg(''); setNextMsg('')
    try {
      const { finished: f } = advanceRound(t!, players, games)
      setSel(0); setTab('pairings')
      if (f) nav(`/tournaments/${t!.id}/standings`)
    } catch (e) { setNextMsg(friendlyError(e)) }
  }

  async function copyLive() {
    try { await navigator.clipboard.writeText(liveUrl(t!.slug)) } catch { /* ignore */ }
    setCopied(true); setTimeout(() => setCopied(false), 1800)
  }

  const pick = (i: number) => { setSel(i); setMsg('') }
  const go = (d: number) => round.length && pick((idx + d + round.length) % round.length)

  return (
    <div className="control">
      <div className="play-head">
        <div>
          <div className="eyebrow">{finished ? 'Finished' : `Round ${t.current_round} of ${t.total_rounds}`}</div>
          <h1>{t.name}</h1>
          <p className="sub">{subline}</p>
        </div>
        <div className="play-head-actions">
          <span className={'status ' + (finished ? 'finished' : 'live')}>{finished ? 'Finished' : 'Live'}</span>
          {canLateJoin(t) && <button className="btn btn-outline btn-sm" onClick={() => setPlayersOpen(true)}><Icon name="plus" size={14} /> Add player</button>}
          {canLateJoin(t) && <button className="btn btn-outline btn-sm" onClick={() => setInviteOpen(true)}><Icon name="link" size={14} /> Late entry link</button>}
          <button className="btn btn-outline btn-sm" onClick={copyLive}>{copied ? <><Icon name="check" size={14} /> Copied</> : <><Icon name="eye" size={14} /> Spectator link</>}</button>
          <Link className="btn btn-outline btn-sm" to={`/tournaments/${t.id}/tv`}><Icon name="tv" size={14} /> TV display</Link>
        </div>
      </div>

      {(pending > 0 || !online || syncError) && (
        <div className={'notice conn' + (syncError ? ' bad' : '')}>
          {syncError ? (
            <>
              <b>Couldn't sync. </b>{syncError}
              <button className="btn btn-outline btn-sm" style={{ marginLeft: 10 }} onClick={() => void flush()}>Retry</button>
              <button className="btn btn-outline btn-sm btn-danger" onClick={() => { if (confirm('Discard the changes saved on this device?')) void discard() }}>Discard</button>
            </>
          ) : (
            <>
              {!online && <b>You're offline. </b>}
              {pending > 0
                ? `${pending} change${pending === 1 ? '' : 's'} saved on this device, ${online ? 'syncing…' : 'they will sync automatically when the connection returns.'}`
                : 'Results and new rounds are saved on this device and sync when you reconnect.'}
              {pending > 0 && online && <button className="btn btn-outline btn-sm" style={{ marginLeft: 10 }} onClick={() => void flush()} disabled={syncing}>{syncing ? 'Syncing…' : 'Sync now'}</button>}
            </>
          )}
        </div>
      )}

      <div className="director-layout">
        <section className="board-card">
          <div className="bc-head">
            <button className="tool-btn" title="Previous board" onClick={() => go(-1)}><Icon name="chevron-left" /></button>
            <span>Board {two(g?.board ?? 1)} <i>of {two(round.length)}</i></span>
            <button className="tool-btn" title="Next board" onClick={() => go(1)}><Icon name="chevron-right" /></button>
          </div>
          <div className="bc-players">
            <div className="bc-side"><small>White</small><b>{white}</b></div>
            <div className="bc-vs">vs</div>
            <div className="bc-side"><small>Black</small><b>{black}</b></div>
          </div>
          {g && !g.black_id ? (
            <p className="panel-hint" style={{ textAlign: 'center', margin: '18px 0' }}>{white} has a bye this round and receives a point automatically.</p>
          ) : (
            <>
              <div className="bc-status">{g?.result ? <>Result <b className="num">{resultText(g.result)}</b></> : 'In progress'}</div>
              <div className="result-options">
                    <button className={'result-option' + (g?.result === '1-0' ? ' picked' : '')} disabled={busy || finished} onClick={() => record('1-0')}><span>1 — 0</span><b>White wins</b><small>{white}</small></button>
                    <button className={'result-option' + (g?.result === '1/2-1/2' ? ' picked' : '')} disabled={busy || finished || t.format === 'knockout'} onClick={() => record('1/2-1/2')}><span>½ — ½</span><b>Draw</b><small>{t.format === 'knockout' ? 'Not allowed in knockout' : 'Both players'}</small></button>
                    <button className={'result-option' + (g?.result === '0-1' ? ' picked' : '')} disabled={busy || finished} onClick={() => record('0-1')}><span>0 — 1</span><b>Black wins</b><small>{black}</small></button>
                  </div>
              <div className="bc-actions">
                {g?.result && !finished && <button className="btn btn-outline btn-sm" onClick={() => record(null)}>Clear result</button>}
                {g && !finished && <Link className="btn btn-outline btn-sm" to={`/clock/${t.id}/${g.id}`}><Icon name="clock" size={14} /> Open chess clock</Link>}
              </div>
            </>
          )}
          <div className="result-message">{msg || 'Pick the result when the game ends. It saves on this device first, then syncs.'}</div>
        </section>

        <aside className="game-panel">
          <div className="panel-tabs">
            {(['pairings', 'standings'] as Tab[]).map((k) => (
              <button key={k} className={'panel-tab' + (tab === k ? ' active' : '')} onClick={() => setTab(k)}>{k[0].toUpperCase() + k.slice(1)}</button>
            ))}
          </div>

          {tab === 'pairings' && (
            <div className="director-tab">
              <div className="panel-title"><b>Round {t.current_round} · Pairings</b><span className="tag green">{done} / {round.length} done</span></div>
              {waiting.length > 0 && !finished && (
                <div className="late-box">
                  <b>Joining next round ({waiting.length})</b>
                  <div className="chip-row">{waiting.map((w) => <span className="tag" key={w.id}>{w.name}</span>)}</div>
                </div>
              )}
              <div className="pairing-list">
                {round.map((x, i) => (
                  <button key={x.id} className={'pairing' + (i === idx ? ' selected' : '')} onClick={() => pick(i)}>
                    <span className="pair-no">{two(x.board)}</span>
                    <span className="pair-names"><b>{pname.get(x.white_id)}</b><small>{x.black_id ? `vs ${pname.get(x.black_id)}` : 'Bye · automatic point'}</small></span>
                    {x.result
                      ? <span className="pair-status done">{x.black_id ? resultText(x.result) : 'Bye'}</span>
                      : <span className="pair-status live-dot">Playing</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'standings' && (
            <div className="director-tab">
              <div className="panel-title"><b>Top standings</b><span className="tag green">Round {t.current_round}</span></div>
              {rows.slice(0, 5).map((r) => (
                <div className="mini-standing" key={r.player.id}><b>{r.rank}. {r.player.name}</b><strong>{fmtPoints(r.points)}</strong></div>
              ))}
              <Link className="btn btn-outline btn-sm full-btn" style={{ marginTop: 12 }} to={`/tournaments/${t.id}/standings`}>Full standings</Link>
            </div>
          )}

          <div className="panel-bottom">
            <div className="round-progress">
              <div><b>Round progress</b><strong>{done} of {round.length} results</strong></div>
              <div className="progress-track"><span style={{ width: `${round.length ? (done / round.length) * 100 : 0}%` }} /></div>
            </div>
            <Link className="btn btn-primary full-btn" to={`/tournaments/${t.id}/tv`}>Open tournament display</Link>
            <div className="panel-actions">
              {finished
                ? <Link className="btn btn-outline btn-sm" to={`/tournaments/${t.id}/standings`}>Final standings</Link>
                : <button className="btn btn-outline btn-sm" disabled={!allDone || busy} title={allDone ? '' : 'Enter all results first'} onClick={next}>{lastRound ? 'Finish tournament' : 'Next round'}</button>}
              <Link className="btn btn-outline btn-sm" to="/tournaments">Exit</Link>
            </div>
            {nextMsg && <p className="panel-hint" style={{ marginTop: 10, color: 'var(--warn)' }}>{nextMsg}</p>}
            {!allDone && !finished && <p className="panel-hint" style={{ marginTop: 10 }}>{lastRound ? 'Finish' : 'Next round'} unlocks after all results are entered.</p>}
          </div>
        </aside>
      </div>
      <PlayersModal tournament={playersOpen ? t : null} onClose={() => setPlayersOpen(false)} onChanged={reload} />
      <InviteModal tournament={inviteOpen ? t : null} onClose={() => setInviteOpen(false)} onChanged={reload} />
    </div>
  )
}
