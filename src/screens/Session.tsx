// Сессия тренировки: свободная, микс, тренировка дня. Выдаёт задания, записывает результат, поднимает уровень.
import { useCallback, useEffect, useRef, useState } from 'react'
import { byId } from '../exercises/registry'
import { SECTIONS, shuffle, type Task } from '../exercises/types'
import { feedback, loadPiano, stopAll, unlock } from '../lib/audio/engine'
import { getLevel, recordAttempt, setLevel, useSettings } from '../lib/store'
import { Icon, Kbd } from '../components/ui'
import { ChoiceRunner, KeysRunner, useHotkeys, type Result } from './ChoiceKeys'
import { RangeRunner, VoiceRunner, releaseMic } from './Voice'
import { TapRunner } from './Tap'
import { go } from '../router'

export interface SessionCfg { kind: 'free' | 'mix' | 'daily'; ids: string[]; mode: 'count' | 'time' | 'endless'; amount: number; title: string }

const KEY = 'haze-ear-session'
export function startSession(cfg: SessionCfg) {
  sessionStorage.setItem(KEY, JSON.stringify(cfg))
  unlock()
  go('/play')
}
const loadCfg = (): SessionCfg | null => {
  // прямая ссылка: #/play?ex=intervals
  const q = new URLSearchParams(location.hash.split('?')[1] || '')
  const ex = q.get('ex')
  if (ex && byId(ex)) return { kind: 'free', ids: [ex], mode: 'endless', amount: 0, title: byId(ex)!.title }
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') } catch { return null }
}

interface Done { id: string; ok: boolean }

export function Session() {
  const cfg = useRef(loadCfg()).current
  useSettings()
  const [task, setTask] = useState<Task | null>(null)
  const [exId, setExId] = useState<string | null>(null)
  const [level, setLv] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [answered, setAnswered] = useState<Result | null>(null)
  const [done, setDone] = useState<Done[]>([])
  const [finished, setFinished] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [showLevels, setShowLevels] = useState(false)
  const [now, setNow] = useState(Date.now())
  const startedAt = useRef(Date.now())
  const shownAt = useRef(Date.now())
  const queue = useRef<string[]>([])
  const nonce = useRef(0)

  const nextId = useCallback((): string => {
    if (!cfg) return ''
    if (cfg.ids.length === 1) return cfg.ids[0]
    if (!queue.current.length) {
      let q = shuffle(cfg.ids)
      if (q[0] === exId && q.length > 1) q = [...q.slice(1), q[0]]
      queue.current = q
    }
    return queue.current.shift()!
  }, [cfg, exId])

  const load = useCallback(async (id: string, lv?: number) => {
    const ex = byId(id)
    if (!ex) return
    const my = ++nonce.current
    setLoading(true); setError(null); setAnswered(null); setTask(null)
    stopAll()
    const L = lv ?? getLevel(id)
    setExId(id); setLv(L)
    try {
      await Promise.race([loadPiano(), new Promise(r => setTimeout(r, 4000))])
      const t = await ex.make(L)
      if (my !== nonce.current) return
      setTask(t)
      shownAt.current = Date.now()
    } catch (e) {
      console.error(e)
      setError('Не получилось подготовить задание')
    } finally { if (my === nonce.current) setLoading(false) }
  }, [])

  useEffect(() => {
    if (!cfg) { go('/'); return }
    load(nextId())
    return () => { stopAll(); releaseMic() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (cfg?.mode !== 'time') return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [cfg])

  const onAnswer = useCallback((r: Result) => {
    if (!exId) return
    setAnswered(r)
    feedback(r.ok)
    const up = recordAttempt({ e: exId, t: Date.now(), ok: r.ok, ms: Date.now() - shownAt.current, lv: level, exp: r.exp, got: r.got, sc: r.sc })
    setDone(d => [...d, { id: exId, ok: r.ok }])
    if (up) { setToast(`Новый уровень: ${up}!`); setTimeout(() => setToast(null), 2600) }
  }, [exId, level])

  const timeLeft = cfg?.mode === 'time' ? Math.max(0, cfg.amount * 60000 - (now - startedAt.current)) : Infinity

  const next = useCallback(() => {
    if (!cfg) return
    const count = done.length
    if ((cfg.mode === 'count' && count >= cfg.amount) || (cfg.mode === 'time' && timeLeft <= 0)) { stopAll(); releaseMic(); setFinished(true); return }
    load(nextId())
  }, [cfg, done, timeLeft, load, nextId])

  useHotkeys({ Enter: () => { if (answered) next() }, Escape: () => go('/') }, [answered, next])

  if (!cfg) return null
  const ex = exId ? byId(exId) : null
  const sec = ex ? SECTIONS.find(s => s.id === ex.section) : null

  if (finished) {
    const ok = done.filter(d => d.ok).length
    const mins = Math.max(1, Math.round((Date.now() - startedAt.current) / 60000))
    const per = new Map<string, { ok: number; n: number }>()
    done.forEach(d => { const v = per.get(d.id) || { ok: 0, n: 0 }; v.n++; if (d.ok) v.ok++; per.set(d.id, v) })
    return (
      <div className="session summary fade-in">
        <div className="sum-orb"><b>{done.length ? Math.round((ok / done.length) * 100) : 0}%</b><small>точность</small></div>
        <h2 className="u">{ok / Math.max(1, done.length) >= 0.8 ? 'Красиво.' : ok / Math.max(1, done.length) >= 0.5 ? 'Хорошая работа' : 'Уши растут'}</h2>
        <p className="mute">{done.length} заданий · {mins} мин · верно {ok}</p>
        <div className="sum-list">
          {[...per.entries()].map(([id, v]) => (
            <div key={id} className="sum-row"><span>{byId(id)?.title}</span><b>{v.ok}/{v.n}</b></div>
          ))}
        </div>
        <div className="sum-btns">
          <button className="cta-btn" onClick={() => { setFinished(false); setDone([]); startedAt.current = Date.now(); load(nextId()) }}>Ещё раз</button>
          <button className="pill big" onClick={() => go('/')}>На главную</button>
        </div>
      </div>
    )
  }

  const total = cfg.mode === 'count' ? cfg.amount : 0
  const mm = Math.floor(timeLeft / 60000), ss = Math.floor((timeLeft % 60000) / 1000)
  const prompt = task && 'prompt' in task ? task.prompt : ex?.title
  const hint = task && 'hint' in task ? task.hint : undefined

  return (
    <div className="session">
      <div className="s-head">
        <button className="chip icon" onClick={() => go('/')} aria-label="Выйти">{Icon.close()}</button>
        <div className="s-progress">
          {cfg.mode === 'count' ? (
            total <= 20
              ? <div className="dots">{Array.from({ length: total }, (_, i) => <i key={i} className={i < done.length ? (done[i].ok ? 'ok' : 'bad') : i === done.length ? 'cur' : ''} />)}</div>
              : <div className="bar"><i style={{ width: `${(done.length / total) * 100}%` }} /></div>
          ) : cfg.mode === 'time' ? <span className="timer">{mm}:{String(ss).padStart(2, '0')}</span>
            : <span className="timer">{done.filter(d => d.ok).length} / {done.length}</span>}
        </div>
        <button className="chip" onClick={() => cfg.kind === 'free' && setShowLevels(v => !v)}>Ур. {level}</button>
      </div>

      {showLevels && ex && (
        <div className="levels fade-in">
          {ex.levels.map((l, i) => (
            <button key={i} className={`lvl-row ${level === i + 1 ? 'on' : ''}`} onClick={() => { setLevel(ex.id, i + 1); setShowLevels(false); load(ex.id, i + 1) }}>
              <b>{i + 1}</b><span>{l}</span>
            </button>
          ))}
        </div>
      )}

      <div className="q fade-in" key={nonce.current}>
        <small style={{ color: sec?.color }}>{ex?.title}{ex?.headphones && <span className="phones">{Icon.phones(13)} лучше в наушниках</span>}</small>
        <h2 className="u">{prompt}</h2>
        {hint && <p className="hint">{hint}</p>}
      </div>

      <div className="s-body">
        {loading && <div className="loading"><span className="spinner" />Готовлю звук…</div>}
        {error && <div className="loading">{error} <button className="pill" onClick={() => exId && load(exId)}>Ещё раз</button></div>}
        {task && !loading && (
          task.kind === 'choice' ? <ChoiceRunner task={task} answered={answered} onAnswer={onAnswer} />
            : task.kind === 'keys' ? <KeysRunner task={task} answered={answered} onAnswer={onAnswer} />
              : task.kind === 'voice' ? <VoiceRunner task={task} answered={answered} onAnswer={onAnswer} />
                : task.kind === 'tap' ? <TapRunner task={task} answered={answered} onAnswer={onAnswer} />
                  : <RangeRunner answered={answered} onAnswer={onAnswer} />
        )}
      </div>

      {answered && (
        <div className={`result ${answered.ok ? 'ok' : 'bad'} slide-up`}>
          <div className="res-text">
            <b>{answered.ok ? pickPraise() : 'Не совсем'}</b>
            <span>{answered.note ?? (!answered.ok && answered.exp ? `Правильно: ${answered.exp}` : '')}</span>
          </div>
          <button className="cta-btn" onClick={next}>Дальше <Kbd>Enter</Kbd></button>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

const PRAISE = ['Точно!', 'Да!', 'Верно', 'Есть', 'Чисто', 'В точку']
const pickPraise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)]
