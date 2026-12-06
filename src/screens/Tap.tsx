// Ритм: отстучать ритм, попадание в долю, флоу по слогам. Точность — в миллисекундах.
import { useEffect, useRef, useState } from 'react'
import type { TapTask } from '../exercises/types'
import { ac, drum, eventToAudioTime, out, stopAll } from '../lib/audio/engine'
import { drumEvents, scheduleEvents, type Ev } from '../lib/audio/render'
import { getSettings } from '../lib/store'
import { Icon, Kbd } from '../components/ui'
import type { Result } from './ChoiceKeys'

interface Hit { exp: number; tap: number | null; err: number | null }

type Phase = 'idle' | 'listen' | 'count' | 'go' | 'done'

/** Сопоставить ожидаемые удары и тапы (жадно по ближайшему). */
export function matchTaps(expected: number[], taps: number[], window: number): { hits: Hit[]; extra: number } {
  const used = new Set<number>()
  const hits: Hit[] = expected.map(e => {
    let best = -1, bd = Infinity
    taps.forEach((t, i) => { if (!used.has(i) && Math.abs(t - e) < bd) { bd = Math.abs(t - e); best = i } })
    if (best >= 0 && bd <= window) { used.add(best); return { exp: e, tap: taps[best], err: (taps[best] - e) * 1000 } }
    return { exp: e, tap: null, err: null }
  })
  return { hits, extra: taps.length - used.size }
}

export function TapRunner({ task, answered, onAnswer }: { task: TapTask; answered: Result | null; onAnswer: (r: Result) => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [hits, setHits] = useState<Hit[]>([])
  const [cursor, setCursor] = useState(-1)
  const [flash, setFlash] = useState(0)
  const [taps, setTaps] = useState<number[]>([])
  const sched = useRef({ start: 0, end: 0, exp: [] as number[], barStart: 0, timers: [] as number[] })
  const tapsRef = useRef<number[]>([])
  const b = 60 / task.bpm
  const barLen = 4 * b

  useEffect(() => { setPhase('idle'); setHits([]); setTaps([]); setCursor(-1); tapsRef.current = [] }, [task])
  useEffect(() => () => { sched.current.timers.forEach(clearTimeout); stopAll() }, [])

  const backing = (t0: number, bars: number): Ev[] => {
    const evs: Ev[] = []
    if (task.withBeat) {
      evs.push(...drumEvents(task.bpm, bars, { hats: task.bpm > 120 ? 'eighth' : 'sixteenth' }).map(e => ({ ...e, t: e.t + t0 })))
    } else {
      for (let i = 0; i < bars * 4; i++) evs.push({ t: t0 + i * b, kind: 'drum', drum: i % 4 === 0 ? 'clickHi' : 'click', vel: task.mode === 'rhythm' ? 0.35 : 0.6 })
    }
    return evs
  }

  const start = () => {
    stopAll()
    sched.current.timers.forEach(clearTimeout)
    const c = ac()
    const t0 = c.currentTime + 0.15
    tapsRef.current = []
    setTaps([]); setHits([])
    const evs: Ev[] = []
    let userStart: number
    if (task.mode === 'rhythm') {
      // послушать: такт ритма поверх метронома, затем отсчёт и твой такт
      evs.push(...backing(0, 1))
      task.onsets.forEach(o => evs.push({ t: o * b, kind: 'drum', drum: 'rim', vel: 1 }))
      for (let i = 0; i < 4; i++) evs.push({ t: barLen + i * b, kind: 'drum', drum: i ? 'click' : 'clickHi', vel: 0.8 })
      evs.push(...backing(2 * barLen, 1))
      userStart = 2 * barLen
    } else {
      evs.push(...backing(0, 1 + task.bars))
      if (!task.withBeat) for (let i = 0; i < 4; i++) evs.push({ t: i * b, kind: 'drum', drum: 'clickHi', vel: 0.25 })
      userStart = barLen
    }
    scheduleEvents(c, out(), evs, t0)
    const reps = task.mode === 'rhythm' ? 1 : task.bars
    const exp: number[] = []
    for (let r = 0; r < reps; r++) task.onsets.forEach(o => exp.push(t0 + userStart + r * barLen + o * b))
    const end = t0 + userStart + reps * barLen
    sched.current = { start: t0, end, exp, barStart: t0 + userStart, timers: [] }
    const ms = (t: number) => Math.max(0, (t - c.currentTime) * 1000)
    if (task.mode === 'rhythm') {
      setPhase('listen')
      sched.current.timers.push(window.setTimeout(() => setPhase('count'), ms(t0 + barLen)))
      sched.current.timers.push(window.setTimeout(() => setPhase('go'), ms(t0 + userStart - b / 2)))
    } else {
      setPhase('count')
      sched.current.timers.push(window.setTimeout(() => setPhase('go'), ms(t0 + userStart - b / 2)))
    }
    sched.current.timers.push(window.setTimeout(finish, ms(end + b * 0.6)))
  }

  const finish = () => {
    const lat = getSettings().latencyMs / 1000
    const tps = tapsRef.current.map(t => t - lat)
    const { hits, extra } = matchTaps(sched.current.exp, tps, Math.max(0.15, (task.tolMs * 2.5) / 1000))
    setHits(hits)
    setPhase('done')
    const errs = hits.filter(h => h.err !== null).map(h => h.err!)
    const missed = hits.filter(h => h.err === null).length
    const mean = errs.reduce((a, x) => a + x, 0) / Math.max(1, errs.length)
    const absMean = errs.reduce((a, x) => a + Math.abs(x), 0) / Math.max(1, errs.length)
    const sd = Math.sqrt(errs.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, errs.length))
    let ok: boolean
    let note: string
    const tendency = Math.abs(mean) < 8 ? 'ровно в долю' : mean < 0 ? `спешишь на ${Math.round(-mean)} мс` : `опаздываешь на ${Math.round(mean)} мс`
    if (task.mode === 'beat') {
      ok = missed <= 1 && Math.abs(mean) <= task.tolMs * 0.6 && sd <= task.tolMs
      note = `В среднем ты ${tendency} · разброс ±${Math.round(sd)} мс${missed ? ` · пропущено ${missed}` : ''}`
    } else {
      const bad = hits.filter(h => h.err === null || Math.abs(h.err) > task.tolMs).length
      ok = bad === 0 && extra <= (task.mode === 'flow' ? 1 : 0)
      note = `Попаданий ${hits.length - bad} из ${hits.length}${extra ? ` · лишних ${extra}` : ''} · средняя ошибка ${Math.round(absMean)} мс, ${tendency}`
    }
    onAnswer({ ok, sc: Math.round(absMean), exp: task.expLabel, got: ok ? task.expLabel : `${Math.round(absMean)} мс`, note })
  }

  const tap = (evTime: number) => {
    if (phase === 'idle' || phase === 'done' || answered) return
    const t = eventToAudioTime(evTime)
    tapsRef.current.push(t)
    setTaps([...tapsRef.current])
    setFlash(f => f + 1)
    // тихий звук тапа (не мешает слышать бит)
    const c = ac()
    drum(c, out(), 'rim', c.currentTime, 0.25)
  }

  // клавиатура: пробел / J / F / любая буква
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey) return
      if (e.key === 'Enter' || e.key === 'Escape') return
      if (phase === 'idle' && (e.key === ' ' || e.key === 'r')) { e.preventDefault(); start(); return }
      if (phase === 'done' && e.key === 'r') { start(); return }
      if (phase !== 'idle' && phase !== 'done') { e.preventDefault(); tap(e.timeStamp) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  // курсор по слогам
  useEffect(() => {
    if (phase !== 'go' && phase !== 'count') return
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const c = ac()
      const t = c.currentTime - (c.outputLatency || 0)
      const rel = (t - sched.current.barStart) / b
      if (rel < 0) { setCursor(-1); return }
      const beat = rel % 4
      let idx = -1
      task.onsets.forEach((o, i) => { if (beat >= o - 0.05) idx = i })
      setCursor(idx)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [phase, task, b])

  const playBack = (mine: boolean) => {
    stopAll()
    const c = ac()
    const t0 = c.currentTime + 0.1
    const evs: Ev[] = backing(0, 1)
    if (mine) {
      const lat = getSettings().latencyMs / 1000
      taps.forEach(t => { const rel = t - lat - sched.current.barStart; if (rel >= 0 && rel < barLen) evs.push({ t: rel, kind: 'drum', drum: 'rim', vel: 1 }) })
    } else task.onsets.forEach(o => evs.push({ t: o * b, kind: 'drum', drum: 'rim', vel: 1 }))
    scheduleEvents(c, out(), evs, t0)
  }

  const label = { idle: 'Нажми «Старт»', listen: 'Слушай…', count: 'Отсчёт…', go: 'Стучи!', done: 'Готово' }[phase]
  const reps = task.mode === 'rhythm' ? 1 : task.bars
  // показываем результаты только первого повтора в сетке, остальные — в цифрах
  const perBar = task.onsets.length

  return (
    <div className="runner">
      {task.syllables ? (
        <div className="flow-grid" style={{ gridTemplateColumns: `repeat(${task.grid! * 4 > 8 && window.innerWidth < 640 ? task.grid! * 2 : task.grid! * 4}, 1fr)` }}>
          {Array.from({ length: task.grid! * 4 }, (_, i) => {
            const si = task.onsets.findIndex(o => Math.abs(o * task.grid! - i) < 0.01)
            const res = si >= 0 && hits.length ? hits.filter((_, k) => k % perBar === si) : []
            const cls = si < 0 ? 'empty' : res.length ? (res.every(h => h.err !== null && Math.abs(h.err) <= task.tolMs) ? 'hit' : res.some(h => h.err !== null) ? 'near' : 'miss') : ''
            return (
              <div key={i} className={`fcell ${i % task.grid! === 0 ? 'beat' : ''} ${cls} ${si >= 0 && si === cursor ? 'cur' : ''}`}>
                {si >= 0 ? task.syllables![si].replace('_', ' ') : ''}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="rhythm-line">
          {[0, 1, 2, 3].map(i => <span key={i} className="rl-beat" style={{ left: `${(i / 4) * 100}%` }}>{i + 1}</span>)}
          {(phase === 'done' || task.mode === 'beat') && task.onsets.map((o, i) => <i key={i} className="rl-exp" style={{ left: `${(o / 4) * 100}%` }} />)}
          {hits.map((h, i) => h.tap !== null && (
            <i key={'t' + i} className={`rl-tap ${Math.abs(h.err!) <= task.tolMs ? 'ok' : 'bad'}`} style={{ left: `${((((h.tap - sched.current.barStart) / b) % 4) / 4) * 100}%` }} />
          ))}
        </div>
      )}
      <button className={`tap-pad ${phase}`} onPointerDown={e => { e.preventDefault(); if (phase === 'idle') start(); else tap(e.timeStamp) }} key={flash}>
        <span className="tap-ripple" />
        <span className="tap-label">{phase === 'idle' ? <>{Icon.play(28)} Старт</> : label}</span>
        <span className="tap-sub">{phase === 'idle' ? <>нажми, чтобы начать <Kbd>Пробел</Kbd></> : phase === 'done' ? `${taps.length} тапов` : <>тапай сюда <Kbd>Пробел</Kbd></>}</span>
      </button>
      {phase === 'done' && (
        <div className="cmp">
          {task.mode !== 'beat' && <button className="pill ok" onClick={() => playBack(false)}>{Icon.play(12)} Как надо</button>}
          {task.mode !== 'beat' && <button className="pill" onClick={() => playBack(true)}>{Icon.play(12)} Как ты</button>}
          {!answered?.ok && <button className="pill soft" onClick={start}>Ещё раз <Kbd>R</Kbd></button>}
        </div>
      )}
      {phase === 'done' && reps > 1 && task.mode === 'beat' && (
        <div className="beat-hist">
          {hits.map((h, i) => <i key={i} className={h.err === null ? 'miss' : Math.abs(h.err) <= task.tolMs ? 'ok' : 'bad'} style={{ height: `${h.err === null ? 4 : Math.min(48, Math.abs(h.err) / 2 + 4)}px`, alignSelf: h.err !== null && h.err < 0 ? 'flex-end' : 'flex-start' }} title={h.err === null ? 'мимо' : `${Math.round(h.err)} мс`} />)}
        </div>
      )}
    </div>
  )
}

/** Калибровка задержки: стучи в такт метронома, считаем среднее смещение. */
export function LatencyCalibrator({ onDone }: { onDone: (ms: number) => void }) {
  const [state, setState] = useState<'idle' | 'run' | 'done'>('idle')
  const [result, setResult] = useState<number | null>(null)
  const exp = useRef<number[]>([])
  const taps = useRef<number[]>([])
  const run = () => {
    stopAll()
    const c = ac()
    const b = 60 / 90
    const t0 = c.currentTime + 0.2
    exp.current = []
    taps.current = []
    for (let i = 0; i < 16; i++) { drum(c, out(), i % 4 ? 'click' : 'clickHi', t0 + i * b, 0.9); if (i >= 4) exp.current.push(t0 + i * b) }
    setState('run')
    setTimeout(() => {
      const { hits } = matchTaps(exp.current, taps.current, 0.35)
      const errs = hits.filter(h => h.err !== null).map(h => h.err!)
      errs.sort((a, b2) => a - b2)
      const med = errs.length ? errs[Math.floor(errs.length / 2)] : 0
      setResult(Math.round(med))
      setState('done')
    }, (16 * b + 0.8) * 1000)
  }
  return (
    <div className="calib">
      <button className={`tap-pad small ${state}`} onPointerDown={e => { e.preventDefault(); if (state === 'run') taps.current.push(eventToAudioTime(e.timeStamp)); else if (state === 'idle') run() }}>
        <span className="tap-label">{state === 'idle' ? 'Начать калибровку' : state === 'run' ? 'Стучи в каждый щелчок' : `Задержка: ${result} мс`}</span>
      </button>
      {state === 'done' && (
        <div className="cmp">
          <button className="pill ok" onClick={() => { onDone(result ?? 0); setState('idle') }}>Сохранить {result} мс</button>
          <button className="pill" onClick={() => setState('idle')}>Заново</button>
        </div>
      )}
    </div>
  )
}
