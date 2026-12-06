// Голосовые упражнения: микрофон, распознавание высоты, визуализация «линия голоса поверх целевой ноты».
import { useEffect, useRef, useState } from 'react'
import type { VoiceTask } from '../exercises/types'
import { startMic, type Mic } from '../lib/audio/pitch'
import { ac, out, stopAll, tone } from '../lib/audio/engine'
import { freqToMidi, noteName, isBlack } from '../lib/music'
import { setSettings, getSettings } from '../lib/store'
import { Icon, Kbd, Orb } from '../components/ui'
import { useHotkeys, type Result } from './ChoiceKeys'

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#fff'

let sharedMic: Mic | null = null
async function getMic(): Promise<Mic> {
  if (!sharedMic) sharedMic = await startMic()
  return sharedMic
}
export function releaseMic() { sharedMic?.stop(); sharedMic = null }

interface Sample { t: number; m: number | null }

function useMic() {
  const [state, setState] = useState<'off' | 'asking' | 'on' | 'denied'>(sharedMic ? 'on' : 'off')
  const enable = async () => {
    setState('asking')
    try { await getMic(); setState('on') } catch { setState('denied') }
  }
  return { state, enable }
}

function MicGate({ state, enable }: { state: string; enable: () => void }) {
  return (
    <div className="mic-gate">
      <div className="mic-icon">{Icon.mic(34)}</div>
      {state === 'denied' ? (
        <>
          <p><b>Нет доступа к микрофону.</b> Разреши его в настройках сайта (значок замка в адресной строке) и обнови страницу.</p>
          <button className="cta-btn" onClick={enable}>Попробовать снова</button>
        </>
      ) : (
        <>
          <p>Для этого упражнения нужен микрофон. Звук никуда не отправляется — всё анализируется прямо на устройстве.</p>
          <button className="cta-btn" onClick={enable} disabled={state === 'asking'}>{state === 'asking' ? 'Жду разрешения…' : 'Включить микрофон'}</button>
        </>
      )}
    </div>
  )
}

/** Холст: целевые ноты (полосы) и линия голоса. */
function PitchCanvas({ samples, targets, cur, tol, lo, hi, now }: { samples: Sample[]; targets: number[]; cur: number; tol: number; lo: number; hi: number; now: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const dpr = window.devicePixelRatio || 1
    const W = cv.clientWidth, H = cv.clientHeight
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr }
    const g = cv.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    const span = 5 // секунд на экране
    const x = (t: number) => W - 40 - ((now - t) / span) * (W - 60)
    const y = (m: number) => H - ((m - lo) / (hi - lo)) * H
    // строки нот
    g.font = '11px "Golos Text", sans-serif'
    for (let m = Math.ceil(lo); m <= Math.floor(hi); m++) {
      g.fillStyle = isBlack(m) ? css('--roll-black') : 'transparent'
      g.fillRect(0, y(m + 0.5), W, y(m - 0.5) - y(m + 0.5))
      if (m % 12 === 0 || (hi - lo) < 14) { g.fillStyle = css('--mute'); g.fillText(noteName(m), 6, y(m) + 4) }
    }
    // цели
    const rose = css('--rose')
    targets.forEach((tm, i) => {
      const active = i === cur
      const done = i < cur
      const half = tol / 100
      g.globalAlpha = done ? 0.25 : active ? 0.9 : 0.35
      g.fillStyle = rose
      const x0 = targets.length > 1 ? W - 40 + (i - cur) * 46 - 20 : 0
      const w = targets.length > 1 ? 40 : W
      if (targets.length > 1) { g.beginPath(); g.roundRect(x0, y(tm + half), w, Math.max(6, y(tm - half) - y(tm + half)), 6); g.fill() }
      else {
        const grad = g.createLinearGradient(0, 0, W, 0)
        grad.addColorStop(0, 'transparent'); grad.addColorStop(0.15, rose); grad.addColorStop(1, rose)
        g.fillStyle = grad
        g.globalAlpha = 0.35
        g.fillRect(0, y(tm + half), W, Math.max(4, y(tm - half) - y(tm + half)))
        g.globalAlpha = 0.9
        g.fillRect(0, y(tm) - 0.75, W, 1.5)
      }
      g.globalAlpha = 1
    })
    // линия голоса
    const ok = css('--ok'), ink = css('--ink')
    g.lineWidth = 3.5
    g.lineCap = 'round'
    g.lineJoin = 'round'
    let prev: Sample | null = null
    for (const s of samples) {
      if (now - s.t > span) continue
      if (s.m !== null && prev && prev.m !== null && Math.abs(s.m - prev.m) < 1.5) {
        const tgt = targets[Math.min(cur, targets.length - 1)]
        const inTol = Math.abs((s.m - tgt) * 100) <= tol
        g.strokeStyle = inTol ? ok : ink
        g.shadowColor = inTol ? ok : 'transparent'
        g.shadowBlur = inTol ? 12 : 0
        g.beginPath(); g.moveTo(x(prev.t), y(prev.m)); g.lineTo(x(s.t), y(s.m)); g.stroke()
      }
      prev = s
    }
    g.shadowBlur = 0
    const last = samples[samples.length - 1]
    if (last && last.m !== null && now - last.t < 0.2) {
      g.fillStyle = ink
      g.beginPath(); g.arc(x(last.t), y(last.m), 6, 0, Math.PI * 2); g.fill()
    }
  })
  return <canvas ref={ref} className="pitch-canvas" />
}

export function VoiceRunner({ task, answered, onAnswer }: { task: VoiceTask; answered: Result | null; onAnswer: (r: Result) => void }) {
  const { state, enable } = useMic()
  const [samples, setSamples] = useState<Sample[]>([])
  const [cur, setCur] = useState(0)
  const [heard, setHeard] = useState<{ m: number | null; cents: number | null }>({ m: null, cents: null })
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const st = useRef({ muteUntil: 0, inTime: 0, last: 0, cur: 0, holdVals: [] as number[], holdStart: 0, start: 0, done: false, frame: 0 })

  const play = async () => {
    if (!task.play) return
    stopAll()
    setPlaying(true)
    st.current.muteUntil = performance.now() + (task.mode === 'sequence' ? task.targets.length * 550 + 500 : 1700)
    await task.play()
    setTimeout(() => setPlaying(false), 1500)
  }

  useEffect(() => {
    st.current = { muteUntil: 0, inTime: 0, last: performance.now(), cur: 0, holdVals: [], holdStart: 0, start: performance.now(), done: false, frame: 0 }
    setSamples([]); setCur(0); setProgress(0)
    if (state === 'on') { const t = setTimeout(play, 300); return () => clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task, state])

  useEffect(() => {
    if (state !== 'on' || !sharedMic) return
    let raf = 0
    const mic = sharedMic
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const s = st.current
      const now = performance.now()
      if (s.done || answered) return
      if (++s.frame % 2) return
      // время между обработанными кадрами (кадры могут приходить реже, если вкладка в фоне)
      const dt = Math.min(0.25, (now - s.last) / 1000)
      s.last = now
      const r = mic.read()
      const m = r.freq ? freqToMidi(r.freq) : null
      const muted = now < s.muteUntil
      const sample: Sample = { t: now / 1000, m: muted ? null : m }
      setSamples(prev => [...prev.filter(p => now / 1000 - p.t < 6), sample])
      if (muted) return
      const tgt = task.targets[s.cur]
      let cents: number | null = null
      if (m !== null) {
        cents = (m - tgt) * 100
        if (task.octaveFree) cents = ((cents % 1200) + 1800) % 1200 - 600
      }
      setHeard({ m, cents })
      const inTol = cents !== null && Math.abs(cents) <= task.tolCents
      const elapsed = (now - s.start) / 1000

      if (task.mode === 'hold') {
        if (!s.holdStart && cents !== null && Math.abs(cents) < 150) s.holdStart = now
        if (s.holdStart) {
          if (cents !== null) s.holdVals.push(cents)
          else s.holdVals.push(NaN)
          const p = (now - s.holdStart) / 1000 / task.holdSec
          setProgress(Math.min(1, p))
          if (p >= 1) {
            s.done = true
            const vals = s.holdVals.filter(v => !isNaN(v))
            const inPct = vals.filter(v => Math.abs(v) <= task.tolCents).length / Math.max(1, s.holdVals.length)
            const mean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length)
            const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, vals.length))
            const ok = inPct >= 0.7
            onAnswer({ ok, sc: Math.round(sd), exp: task.expLabel, got: `${Math.round(inPct * 100)}% в зоне`, note: `В зоне ${Math.round(inPct * 100)}% времени · разброс ±${Math.round(sd)}¢ · в среднем ${mean > 0 ? 'выше' : 'ниже'} на ${Math.abs(Math.round(mean))}¢` })
          }
        } else if (elapsed > 20) { s.done = true; onAnswer({ ok: false, exp: task.expLabel, got: 'нет звука', note: 'Не услышал голос — проверь микрофон' }) }
        return
      }

      if (inTol) s.inTime += dt
      else s.inTime = Math.max(0, s.inTime - dt * 0.5)
      setProgress(Math.min(1, s.inTime / task.holdSec))
      if (s.inTime >= task.holdSec) {
        s.inTime = 0
        if (task.mode === 'match' || s.cur + 1 >= task.targets.length) {
          s.done = true
          setProgress(1)
          onAnswer({ ok: true, exp: task.expLabel, got: task.expLabel, sc: cents !== null ? Math.abs(Math.round(cents)) : undefined, note: cents !== null ? `Точность ${Math.abs(Math.round(cents))}¢` : undefined })
        } else {
          s.cur++
          setCur(s.cur)
          if (task.guide) { const c = ac(); tone(c, out(), task.targets[s.cur], c.currentTime + 0.01, 0.45, { vel: 0.35 }); s.muteUntil = now + 380 }
        }
      }
      const limit = task.mode === 'sequence' ? 12 + task.targets.length * 3 : 15
      if (elapsed > limit) {
        s.done = true
        const got = m !== null ? noteName(Math.round(m)) : 'нет звука'
        onAnswer({ ok: false, exp: task.expLabel, got, note: task.mode === 'sequence' ? `Дошёл до ${s.cur + 1}-й ноты из ${task.targets.length}` : `Нужно было ${task.expLabel}${m !== null ? `, ты пел ~${got}` : ''}` })
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [state, task, answered, onAnswer])

  useHotkeys({ ' ': () => { play() } }, [task, state])

  if (state !== 'on') return <div className="runner"><MicGate state={state} enable={enable} /></div>

  const all = [...task.targets]
  const lo = Math.min(...all) - 4, hi = Math.max(...all) + 4
  const cents = heard.cents
  return (
    <div className="runner">
      <div className="voice-top">
        <Orb onClick={play} playing={playing} size={84} />
        <div className="voice-readout">
          <div className="vr-note">{heard.m !== null ? noteName(Math.round(heard.m)) : '—'}</div>
          <div className={`vr-cents ${cents !== null && Math.abs(cents) <= task.tolCents ? 'ok' : ''}`}>
            {cents === null ? 'пой' : Math.abs(cents) <= task.tolCents ? 'в зоне' : cents > 0 ? `выше на ${Math.round(cents)}¢` : `ниже на ${Math.round(-cents)}¢`}
          </div>
          <div className="vr-target">Цель: <b>{noteName(task.targets[cur])}</b></div>
        </div>
      </div>
      <PitchCanvas samples={samples} targets={task.targets} cur={cur} tol={task.tolCents} lo={lo} hi={hi} now={performance.now() / 1000} />
      <div className="hold-bar"><i style={{ width: `${progress * 100}%` }} /></div>
      <div className="stage-lbl">{task.mode === 'hold' ? `Держи ${task.holdSec} с` : task.mode === 'sequence' ? `Нота ${cur + 1} из ${task.targets.length}` : 'Удержи в зоне'} · ещё раз <Kbd>Пробел</Kbd></div>
    </div>
  )
}

export function RangeRunner({ onAnswer, answered }: { onAnswer: (r: Result) => void; answered: Result | null }) {
  const { state, enable } = useMic()
  const [phase, setPhase] = useState<'low' | 'high' | 'done'>('low')
  const [low, setLow] = useState<number | null>(null)
  const [high, setHigh] = useState<number | null>(null)
  const [heard, setHeard] = useState<number | null>(null)
  const stable = useRef({ m: 0, since: 0 })

  useEffect(() => {
    if (state !== 'on' || !sharedMic || phase === 'done') return
    let raf = 0, f = 0
    const mic = sharedMic
    const loop = () => {
      raf = requestAnimationFrame(loop)
      if (++f % 2) return
      const r = mic.read()
      if (!r.freq) { setHeard(null); stable.current.since = 0; return }
      const m = freqToMidi(r.freq)
      const rm = Math.round(m)
      setHeard(m)
      const now = performance.now()
      if (Math.abs(m - rm) < 0.5 && rm === stable.current.m) {
        if (stable.current.since && now - stable.current.since > 350) {
          if (phase === 'low') setLow(v => (v === null || rm < v ? rm : v))
          else setHigh(v => (v === null || rm > v ? rm : v))
        }
      } else { stable.current = { m: rm, since: now } }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [state, phase])

  if (state !== 'on') return <div className="runner"><MicGate state={state} enable={enable} /></div>

  const save = () => {
    if (low === null || high === null || high - low < 3) return
    setSettings({ voiceLow: low + 1, voiceHigh: high - 1 })
    setPhase('done')
    onAnswer({ ok: true, sc: high - low, exp: `${noteName(low)}–${noteName(high)}`, got: `${noteName(low)}–${noteName(high)}`, note: `Твой диапазон: ${noteName(low)} – ${noteName(high)} (${high - low} полутонов). Упражнения подстроятся под него.` })
  }
  const old = getSettings()
  return (
    <div className="runner range">
      <div className="range-now">
        <div className="vr-note big">{heard !== null ? noteName(Math.round(heard)) : '—'}</div>
        <div className="stage-lbl">{phase === 'low' ? 'Спой как можно НИЖЕ — плавно съезжай вниз и задержись' : phase === 'high' ? 'Теперь как можно ВЫШЕ — без крика, можно фальцетом' : 'Готово!'}</div>
      </div>
      <div className="range-cards">
        <div className={`range-card ${phase === 'low' ? 'on' : ''}`}><small>Самая низкая</small><b>{low !== null ? noteName(low) : '—'}</b></div>
        <div className={`range-card ${phase === 'high' ? 'on' : ''}`}><small>Самая высокая</small><b>{high !== null ? noteName(high) : '—'}</b></div>
      </div>
      {old.voiceLow !== null && phase !== 'done' && <div className="stage-lbl">Сейчас в профиле: {noteName(old.voiceLow!)} – {noteName(old.voiceHigh!)}</div>}
      {!answered && phase === 'low' && <button className="cta-btn" disabled={low === null} onClick={() => setPhase('high')}>Дальше — верх</button>}
      {!answered && phase === 'high' && <button className="cta-btn" disabled={high === null || low === null} onClick={save}>Сохранить диапазон</button>}
    </div>
  )
}
