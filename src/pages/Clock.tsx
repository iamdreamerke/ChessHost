import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Icon from '../components/Icon'
import Modal from '../components/Modal'
import { useTournament } from '../hooks/useTournament'
import { queueOp } from '../lib/offline'
import { cfgFrom, fmt, initClock, other, pause, press, resume, start, tick, view, type ClockCfg, type ClockState, type Side } from '../lib/clock'
import { resultText } from '../lib/utils'
import type { Result } from '../lib/types'

const MINUTES = [1, 3, 5, 10, 15, 25, 30, 45, 60, 90]
const INCS = [0, 1, 2, 3, 5, 10, 30]
const DELAYS = [0, 2, 3, 5, 10]

interface ViewProps {
  storageKey: string
  defaultMinutes: number
  white: string
  black: string
  recorded?: Result | null
  onRecord?: (r: Result) => void
  exitTo: string
  subtitle?: string
}

function load(key: string, fallback: ClockCfg): ClockState {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as ClockState | null
    if (s?.cfg) return tick(s, Date.now())
  } catch { /* ignore */ }
  return initClock(fallback)
}

function ClockView({ storageKey, defaultMinutes, white, black, recorded, onRecord, exitTo, subtitle }: ViewProps) {
  const nav = useNavigate()
  const [s, setS] = useState<ClockState>(() => load(storageKey, cfgFrom(defaultMinutes, 0, 0)))
  const [now, setNow] = useState(Date.now())
  const [sound, setSound] = useState(() => localStorage.getItem('chesshost:clock:sound') !== '0')
  const [f2f, setF2f] = useState(() => localStorage.getItem('chesshost:clock:f2f') !== '0')
  const [settings, setSettings] = useState(false)
  const [resultOpen, setResultOpen] = useState(false)
  const [done, setDone] = useState<Result | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const lastSec = useRef<number | null>(null)

  // settings form
  const [mins, setMins] = useState(String(s.cfg.baseMs / 60000))
  const [inc, setInc] = useState(String(s.cfg.incMs / 1000))
  const [delay, setDelay] = useState(String(s.cfg.delayMs / 1000))
  const [mode, setMode] = useState<'inc' | 'delay'>(s.cfg.delayMs > 0 ? 'delay' : 'inc')

  const beep = useCallback((freq = 880, ms = 70, vol = 0.12) => {
    if (!sound) return
    try {
      audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
      const ctx = audio.current
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.frequency.value = freq; g.gain.value = vol
      o.connect(g); g.connect(ctx.destination)
      o.start(); o.stop(ctx.currentTime + ms / 1000)
    } catch { /* audio unavailable */ }
  }, [sound])

  // timing loop: state is derived from timestamps, this just refreshes the display and detects the flag
  useEffect(() => {
    const iv = setInterval(() => {
      const t = Date.now()
      setNow(t)
      setS((prev) => tick(prev, t))
    }, 100)
    return () => clearInterval(iv)
  }, [])

  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify(s)) } catch { /* ignore */ } }, [s, storageKey])
  useEffect(() => { localStorage.setItem('chesshost:clock:sound', sound ? '1' : '0') }, [sound])
  useEffect(() => { localStorage.setItem('chesshost:clock:f2f', f2f ? '1' : '0') }, [f2f])

  const v = view(s, now)

  // warning ticks in the last 10 seconds
  useEffect(() => {
    if (!s.running || s.flagged) { lastSec.current = null; return }
    const secs = Math.ceil(v[s.turn] / 1000)
    if (secs <= 10 && secs > 0 && secs !== lastSec.current) { lastSec.current = secs; beep(secs <= 3 ? 1200 : 700, 50, 0.08) }
  })

  // flag fall
  useEffect(() => {
    if (!s.flagged) return
    beep(440, 250, 0.2); setTimeout(() => beep(440, 250, 0.2), 320); setTimeout(() => beep(440, 400, 0.2), 640)
    try { navigator.vibrate?.([200, 100, 200]) } catch { /* ignore */ }
    setResultOpen(true)
  }, [s.flagged]) // eslint-disable-line react-hooks/exhaustive-deps

  // keep the screen on while a game is running
  useEffect(() => {
    if (!s.running) return
    let lock: { release: () => Promise<void> } | null = null
    ;(navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {})
    return () => { void lock?.release() }
  }, [s.running])

  const tap = useCallback((side: Side) => {
    const t = Date.now()
    setS((prev) => {
      if (!prev.started) return start(prev, t)
      return press(prev, side, t)
    })
    beep(side === 'w' ? 520 : 440, 45, 0.1)
    try { navigator.vibrate?.(15) } catch { /* ignore */ }
  }, [beep])

  // Space bar = the side to move presses its button (handy on a laptop)
  const turnRef = useRef<Side>('w'); turnRef.current = s.turn
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.code !== 'Space' || resultOpen || settings || /INPUT|SELECT|TEXTAREA/.test(el.tagName)) return
      e.preventDefault(); tap(turnRef.current)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [tap, resultOpen, settings])

  function applySettings() {
    const next = cfgFrom(Number(mins) || 1, mode === 'inc' ? Number(inc) : 0, mode === 'delay' ? Number(delay) : 0)
    setS(initClock(next)); setDone(null); setSettings(false)
  }
  function reset() {
    if (s.started && !s.flagged && !confirm('Reset the clock? The game in progress will be lost.')) return
    setS(initClock(s.cfg)); setDone(null)
  }
  function endGame() { setS((p) => pause(p, Date.now())); setResultOpen(true) }

  function choose(r: Result) {
    setDone(r)
    onRecord?.(r)
    setResultOpen(false)
    if (onRecord) nav(exitTo)
  }

  const flaggedName = s.flagged ? (s.flagged === 'w' ? white : black) : ''
  const suggested: Result | null = s.flagged ? (s.flagged === 'w' ? '0-1' : '1-0') : null
  const names: Record<Side, string> = { w: white, b: black }
  const sideCls = (side: Side) =>
    'clock-side ' + (side === 'b' ? 'top' : 'bottom') +
    (s.turn === side && s.running ? ' active' : '') +
    (s.flagged === side ? ' flag' : '') +
    (s.started && !s.running && !s.flagged ? ' paused' : '') +
    (s.turn === side && s.running && v[side] < 30_000 ? ' low' : '')

  const sideBtn = (side: Side) => (
    <button className={sideCls(side)} onPointerDown={(e) => { e.preventDefault(); tap(side) }} aria-label={`${names[side]} clock`}>
      <span className="cs-name">{names[side]}</span>
      <span className="cs-time">{fmt(v[side])}</span>
      <span className="cs-meta">
        {s.flagged === side ? 'Out of time' : !s.started ? (side === 'w' ? 'White starts' : 'Tap to start') : `${s.moves[side]} move${s.moves[side] === 1 ? '' : 's'}`}
        {s.cfg.incMs > 0 && ` · +${s.cfg.incMs / 1000}s`}
        {s.cfg.delayMs > 0 && s.turn === side && s.running ? ` · delay ${Math.ceil(v.delayLeft / 1000)}s` : s.cfg.delayMs > 0 ? ` · ${s.cfg.delayMs / 1000}s delay` : ''}
      </span>
    </button>
  )

  const ctrl = useMemo(() => {
    const base = s.cfg.baseMs < 60_000 ? `${Math.round(s.cfg.baseMs / 1000)}s` : `${+(s.cfg.baseMs / 60000).toFixed(2)} min`
    return `${base}${s.cfg.incMs ? ` + ${s.cfg.incMs / 1000}s` : ''}${s.cfg.delayMs ? ` · ${s.cfg.delayMs / 1000}s delay` : ''}`
  }, [s.cfg])

  return (
    <div className="clock-page" data-f2f={f2f ? '1' : '0'}>
      {sideBtn('b')}
      <div className="clock-bar">
        {s.started && !s.flagged
          ? <button className="cbtn primary" onClick={() => setS((p) => (p.running ? pause(p, Date.now()) : resume(p, Date.now())))}><Icon name={s.running ? 'pause' : 'play'} size={15} />{s.running ? 'Pause' : 'Resume'}</button>
          : !s.started && <button className="cbtn primary" onClick={() => tap('w')}><Icon name="play" size={15} />Start</button>}
        <button className="cbtn" onClick={endGame}><Icon name="flag" size={15} />Result</button>
        <button className="cbtn" onClick={reset}><Icon name="reset" size={15} />Reset</button>
        <button className="cbtn" onClick={() => setSettings(true)}><Icon name="sliders" size={15} />{ctrl}</button>
        <button className="cbtn" onClick={() => setSound((x) => !x)} aria-label="Sound"><Icon name={sound ? 'volume' : 'volume-off'} size={15} /></button>
        <button className={'cbtn' + (f2f ? ' on' : '')} onClick={() => setF2f((x) => !x)} aria-label="Face to face"><Icon name="flip" size={15} />Face to face</button>
        <button className="cbtn" onClick={() => nav(exitTo)}><Icon name="x" size={15} />Exit</button>
      </div>
      {sideBtn('w')}
      {subtitle && <div className="clock-sub">{subtitle}</div>}

      <Modal open={settings} onClose={() => setSettings(false)} title="Time control" width={420}>
        <div className="form-row">
          <label>Time per player (minutes)</label>
          <div className="chip-row">
            {MINUTES.map((m) => <button key={m} className={'chip-btn' + (Number(mins) === m ? ' on' : '')} onClick={() => setMins(String(m))}>{m}</button>)}
          </div>
          <input className="field" type="number" min="0.5" step="0.5" value={mins} onChange={(e) => setMins(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Extra time</label>
          <div className="choice-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className={'choice' + (mode === 'inc' ? ' selected' : '')} onClick={() => setMode('inc')}><b>Increment</b><small>Added after each move</small></button>
            <button className={'choice' + (mode === 'delay' ? ' selected' : '')} onClick={() => setMode('delay')}><b>Delay</b><small>Grace before time runs</small></button>
          </div>
          <select className="field" style={{ marginTop: 8 }} value={mode === 'inc' ? inc : delay} onChange={(e) => (mode === 'inc' ? setInc(e.target.value) : setDelay(e.target.value))}>
            {(mode === 'inc' ? INCS : DELAYS).map((x) => <option key={x} value={x}>{x === 0 ? 'None' : `${x} seconds`}</option>)}
          </select>
        </div>
        <p className="panel-hint">Changing the time control resets the clock.</p>
        <div className="modal-foot">
          <button className="btn btn-outline" onClick={() => setSettings(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={applySettings}>Apply</button>
        </div>
      </Modal>

      <Modal open={resultOpen} onClose={() => setResultOpen(false)} title={s.flagged ? `Time! ${flaggedName} ran out of time` : 'How did the game end?'} width={420}>
        {(recorded || done) && <div className="notice ok">Result {recorded ? 'already recorded' : 'chosen'}: {resultText(done ?? recorded ?? null)}</div>}
        {s.flagged && <p className="panel-hint" style={{ marginBottom: 12 }}>A flag fall normally loses the game, unless the opponent can't possibly checkmate (then it's a draw).</p>}
        <div className="result-options">
          {([['1-0', 'White wins', white], ['1/2-1/2', 'Draw', 'Both players'], ['0-1', 'Black wins', black]] as [Result, string, string][]).map(([r, label, who]) => (
            <button key={r} className={'result-option' + (suggested === r ? ' picked' : '')} onClick={() => choose(r)}>
              <span>{resultText(r)}</span><b>{label}</b><small>{who}</small>
            </button>
          ))}
        </div>
        <div className="modal-foot">
          {!s.flagged && s.started && <button className="btn btn-outline" onClick={() => { setS((p) => resume(p, Date.now())); setResultOpen(false) }}>Keep playing</button>}
          <button className="btn btn-outline" onClick={() => setResultOpen(false)}>Close</button>
        </div>
        {!onRecord && <p className="panel-hint" style={{ marginTop: 10 }}>This is the free clock. Open the clock from a board in the control room to record the result straight into the tournament.</p>}
      </Modal>
    </div>
  )
}

/** Clock opened from a board in the control room: names, time control and result recording come from the tournament. */
function LinkedClock({ tid, gid }: { tid: string; gid: string }) {
  const { tournament: t, players, games, loading, unreachable } = useTournament({ id: tid })
  const g = games.find((x) => x.id === gid)
  const name = (id: string | null) => players.find((p) => p.id === id)?.name ?? '—'
  if (loading) return <div className="spinner">Loading…</div>
  if (unreachable || !t || !g) return <div className="notice" style={{ margin: 20 }}>This board isn't available on this device. <Link to="/tournaments">Back</Link></div>
  return (
    <ClockView
      key={gid}
      storageKey={`chesshost:clock:${gid}`}
      defaultMinutes={t.clock_minutes ?? 15}
      white={name(g.white_id)}
      black={name(g.black_id)}
      recorded={g.result}
      onRecord={(r) => queueOp(tid, { kind: 'result', gameId: gid, result: r })}
      exitTo={`/tournaments/${tid}`}
      subtitle={`${t.name} · Round ${g.round} · Board ${g.board}`}
    />
  )
}

export default function ClockPage() {
  const { tid, gid } = useParams()
  if (tid && gid) return <LinkedClock tid={tid} gid={gid} />
  return <ClockView storageKey="chesshost:clock:free" defaultMinutes={10} white="White" black="Black" exitTo="/" />
}
