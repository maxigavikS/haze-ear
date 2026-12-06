// Раннеры: выбор ответа и клавиатурные упражнения.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChoiceTask, KeysTask } from '../exercises/types'
import { Icon, Kbd, Orb } from '../components/ui'
import { Fretboard, Piano, Roll, type KeyState } from '../components/Instruments'
import { ac, stopAll, tone, out } from '../lib/audio/engine'
import { onMidi } from '../lib/midi'
import { pc } from '../lib/music'

export interface Result { ok: boolean; got?: string; exp?: string; sc?: number; note?: string }

export function useHotkeys(map: Record<string, (e: KeyboardEvent) => void>, deps: unknown[]) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
      const fn = map[e.key] ?? map[e.code]
      if (fn) { e.preventDefault(); fn(e) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

function usePlay(play?: () => void | Promise<void>) {
  const [playing, setPlaying] = useState(false)
  const timer = useRef<number>(0)
  const run = useCallback(async () => {
    if (!play) return
    stopAll()
    setPlaying(true)
    clearTimeout(timer.current)
    try { await play() } catch { /* ignore */ }
    timer.current = window.setTimeout(() => setPlaying(false), 1600)
  }, [play])
  useEffect(() => () => clearTimeout(timer.current), [])
  return { playing, run }
}

export function ChoiceRunner({ task, answered, onAnswer }: { task: ChoiceTask; answered: Result | null; onAnswer: (r: Result) => void }) {
  const { playing, run } = usePlay(task.play)
  const [picked, setPicked] = useState<string | null>(null)

  useEffect(() => {
    setPicked(null)
    if (task.play && !task.visual) { const t = setTimeout(run, 350); return () => clearTimeout(t) }
  }, [task, run])

  const choose = (id: string) => {
    if (answered) return
    setPicked(id)
    const ok = id === task.answer
    const lab = (x: string) => task.options.find(o => o.id === x)?.label ?? x
    onAnswer({ ok, got: lab(id), exp: lab(task.answer), note: task.explain })
  }

  const keys: Record<string, () => void> = { ' ': () => run() }
  task.options.forEach((o, i) => { if (i < 9) keys[String(i + 1)] = () => choose(o.id) })
  useHotkeys(keys, [task, answered])

  const v = task.visual
  const cols = task.cols ?? 2
  return (
    <div className="runner">
      {v ? (
        <div className="visual">
          {v.type === 'piano' && <Piano lo={v.lo} hi={v.hi} states={Object.fromEntries(v.highlight.map(m => [m, 'target' as KeyState]))} labels="none" kbd={false} />}
          {v.type === 'roll' && <Roll lo={v.lo} hi={v.hi} highlight={v.highlight} />}
          {v.type === 'fret' && <Fretboard string={v.string} fret={v.fret} frets={v.frets} />}
          {v.type === 'text' && <div className="bigtext">{v.text}</div>}
          {task.play && <button className="pill soft listen-sm" onClick={run}>{Icon.play(14)} Как звучит</button>}
        </div>
      ) : (
        <div className="stage">
          <Orb onClick={run} playing={playing} size={window.innerHeight < 860 ? 128 : 170} />
          <div className="stage-lbl">Прослушать ещё раз <Kbd>Пробел</Kbd></div>
        </div>
      )}
      {task.ab && (
        <div className="ab-row">
          <button className="pill" onClick={() => task.ab!.a()}>{Icon.play(12)} {task.ab.aLabel}</button>
          <button className="pill" onClick={() => task.ab!.b()}>{Icon.play(12)} {task.ab.bLabel}</button>
        </div>
      )}
      <div className={`answers cols-${cols}`}>
        {task.options.map((o, i) => {
          const st = answered ? (o.id === task.answer ? 'right' : o.id === picked ? 'wrong' : 'dim') : ''
          return (
            <button key={o.id} className={`ans ${st}`} onClick={() => choose(o.id)} disabled={!!answered && st === 'dim'}>
              <span className="ans-l">{o.label}{o.sub && <small>{o.sub}</small>}</span>
              {i < 9 && <span className="ans-k">{i + 1}</span>}
            </button>
          )
        })}
      </div>
      {answered && !answered.ok && task.playOption && picked && (
        <div className="cmp">
          <button className="pill" onClick={() => { stopAll(); task.playOption!(picked) }}>{Icon.play(12)} Мой ответ</button>
          <button className="pill ok" onClick={() => { stopAll(); task.playOption!(task.answer) }}>{Icon.play(12)} Правильный</button>
        </div>
      )}
    </div>
  )
}

function click(m: number) {
  const c = ac()
  tone(c, out(), m, c.currentTime + 0.005, 0.6, { inst: 'piano', vel: 0.7 })
}

export function KeysRunner({ task, answered, onAnswer }: { task: KeysTask; answered: Result | null; onAnswer: (r: Result) => void }) {
  const [states, setStates] = useState<Record<number, KeyState>>({})
  const [sel, setSel] = useState<number[]>([])
  const [idx, setIdx] = useState(task.mode === 'sequence' ? (task.given?.length ?? 0) : 0)
  const [errors, setErrors] = useState(0)
  const { playing, run } = usePlay(task.play)

  useEffect(() => {
    const s: Record<number, KeyState> = {}
    task.given?.forEach(m => { s[m] = 'given' })
    setStates(s); setSel([]); setIdx(task.mode === 'sequence' ? (task.given?.length ?? 0) : 0); setErrors(0)
    if (task.mode === 'sequence' && task.play) { const t = setTimeout(run, 400); return () => clearTimeout(t) }
  }, [task, run])

  const same = (a: number, b: number) => (task.pcsOnly ? pc(a) === pc(b) : a === b)

  const finishSet = useCallback(() => {
    if (answered || task.mode !== 'set') return
    const tset = task.pcsOnly ? new Set(task.target.map(pc)) : new Set(task.target)
    const sset = task.pcsOnly ? new Set(sel.map(pc)) : new Set(sel)
    const ok = tset.size === sset.size && [...tset].every(x => sset.has(x))
    const s: Record<number, KeyState> = {}
    sel.forEach(m => { s[m] = (task.pcsOnly ? tset.has(pc(m)) : tset.has(m)) ? 'ok' : 'bad' })
    task.target.forEach(m => { if (!sel.some(x => same(x, m))) s[m] = 'hint' })
    setStates(s)
    onAnswer({ ok, got: sel.length ? [...sset].length + ' нот' : '—', exp: task.expLabel, note: `Правильно: ${task.expLabel}` })
    if (task.play) setTimeout(() => task.play!(), 250)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, sel, task])

  const press = useCallback((m: number) => {
    click(m)
    if (answered) return
    if (task.mode === 'single') {
      const ok = same(m, task.target[0])
      setStates({ [m]: ok ? 'ok' : 'bad', ...(ok ? {} : { [task.target[0]]: 'hint' }) })
      onAnswer({ ok, exp: task.expLabel, got: String(m), note: ok ? undefined : `Нужная клавиша подсвечена` })
    } else if (task.mode === 'set') {
      setSel(prev => {
        const has = prev.includes(m)
        const next = has ? prev.filter(x => x !== m) : [...prev, m]
        setStates(s => { const c = { ...s }; if (has) delete c[m]; else c[m] = 'sel'; return c })
        return next
      })
    } else {
      const want = task.target[idx]
      if (m === want) {
        setStates(s => ({ ...s, [m]: 'ok' }))
        const ni = idx + 1
        setIdx(ni)
        if (ni >= task.target.length) onAnswer({ ok: errors === 0, exp: task.expLabel, got: errors ? `${errors} ошиб.` : 'верно', note: errors ? `Мелодия: ${task.expLabel}` : undefined, sc: errors })
      } else {
        const ne = errors + 1
        setErrors(ne)
        setStates(s => ({ ...s, [m]: 'bad' }))
        setTimeout(() => setStates(s => { const c = { ...s }; if (c[m] === 'bad') delete c[m]; return c }), 450)
        if (ne >= 3) {
          const s: Record<number, KeyState> = {}
          task.target.forEach(x => { s[x] = 'hint' })
          setStates(s)
          onAnswer({ ok: false, exp: task.expLabel, got: '3 ошибки', note: `Мелодия: ${task.expLabel}` })
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answered, task, idx, errors])

  useEffect(() => onMidi((m, on) => { if (on) press(m) }), [press])

  useHotkeys({ ' ': () => run(), Enter: () => { if (task.mode === 'set' && !answered) finishSet() } }, [task, answered, finishSet, run])

  return (
    <div className="runner">
      {task.play && (
        <div className="stage small">
          <Orb onClick={run} playing={playing} size={task.mode === 'sequence' ? 120 : 96} />
          <div className="stage-lbl">{task.mode === 'sequence' ? 'Прослушать ещё раз' : 'Как звучит'} <Kbd>Пробел</Kbd></div>
        </div>
      )}
      {task.mode === 'sequence' && (
        <div className="seq-dots">{task.target.map((_, i) => <i key={i} className={i < idx ? 'on' : i === idx ? 'cur' : ''} />)}</div>
      )}
      {task.layout === 'piano'
        ? <Piano lo={task.lo} hi={task.hi} states={states} onPress={press} labels={task.mode === 'single' ? 'none' : 'c'} />
        : <Roll lo={task.lo} hi={task.hi} states={states} onPress={press} />}
      <div className="keys-hint">Клавиши компьютера <Kbd>A</Kbd><Kbd>W</Kbd><Kbd>S</Kbd>… или MIDI-клавиатура</div>
      {task.mode === 'set' && !answered && (
        <button className="cta-btn" onClick={finishSet} disabled={!sel.length}>Проверить <Kbd>Enter</Kbd></button>
      )}
    </div>
  )
}
