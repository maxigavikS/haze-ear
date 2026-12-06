import { EXERCISES, byId } from '../exercises/registry'
import { SECTIONS } from '../exercises/types'
import { confusions, dayKey, statsFor, streakDays, useData, type Attempt } from '../lib/store'
import { go } from '../router'
import { startSession } from './Session'

function lastDays(n: number) {
  const out: string[] = []
  const d = new Date()
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d); x.setDate(d.getDate() - i); out.push(dayKey(x.getTime())) }
  return out
}

function DayChart({ attempts, days = 14 }: { attempts: Attempt[]; days?: number }) {
  const ds = lastDays(days)
  const per = ds.map(k => { const a = attempts.filter(x => dayKey(x.t) === k); return { k, n: a.length, acc: a.length ? a.filter(x => x.ok).length / a.length : null } })
  const maxN = Math.max(1, ...per.map(p => p.n))
  const W = 100 / days
  const pts = per.map((p, i) => (p.acc === null ? null : `${i * W + W / 2},${100 - p.acc * 100}`)).filter(Boolean)
  return (
    <div className="daychart">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="dc-svg">
        {per.map((p, i) => <rect key={p.k} x={i * W + W * 0.18} width={W * 0.64} y={100 - (p.n / maxN) * 100} height={(p.n / maxN) * 100} rx="1" className="dc-bar" />)}
        {pts.length > 1 && <polyline points={pts.join(' ')} className="dc-line" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="dc-x">{per.map((p, i) => <span key={p.k}>{i % 2 === (days - 1) % 2 ? Number(p.k.slice(8)) : ''}</span>)}</div>
      <div className="dc-legend"><span><i className="lg-bar" />ответов в день</span><span><i className="lg-line" />точность</span></div>
    </div>
  )
}

export function Progress({ id }: { id?: string }) {
  const data = useData()
  if (id) return <ExerciseStats id={id} />
  const at = data.attempts
  const ok = at.filter(a => a.ok).length
  const conf = confusions(at, undefined, 8)
  return (
    <div className="progress fade-in">
      <h1 className="u page-title">Прогресс</h1>
      <div className="kpis">
        <div className="kpi"><b>{streakDays(at)}</b><small>дней подряд</small></div>
        <div className="kpi"><b>{at.length}</b><small>ответов</small></div>
        <div className="kpi"><b>{at.length ? Math.round((ok / at.length) * 100) : 0}%</b><small>точность</small></div>
      </div>
      <div className="card"><h3 className="u">Последние 2 недели</h3><DayChart attempts={at} /></div>
      <div className="card">
        <h3 className="u">Где ошибаешься чаще всего</h3>
        {conf.length ? (
          <div className="conf">
            {conf.map((c, i) => (
              <button key={i} className="conf-row" onClick={() => startSession({ kind: 'free', ids: [c.e], mode: 'endless', amount: 0, title: '' })}>
                <span><small>{byId(c.e)?.title}</small>«{c.exp}» ↔ ты ответил «{c.got}»</span><b>{c.n}×</b>
              </button>
            ))}
          </div>
        ) : <p className="mute">Пока нечего показать — ошибки появятся здесь, и тренировка дня будет на них давить.</p>}
      </div>
      {SECTIONS.map(sec => (
        <div key={sec.id} className="card">
          <h3 className="u"><i className="dot" style={{ background: sec.color }} />{sec.title}</h3>
          <div className="ex-table">
            {EXERCISES.filter(e => e.section === sec.id).map(e => {
              const s = statsFor(at, e.id)
              return (
                <button key={e.id} className="ex-row" onClick={() => go(`/progress/${e.id}`)}>
                  <span>{e.title}</span>
                  <span className="mute">{s.n ? `${s.n} отв.` : '—'}</span>
                  <span className="mute">{s.n ? `${(s.avgMs / 1000).toFixed(1)} с` : ''}</span>
                  <b className={s.n && s.acc < 0.6 ? 'weak' : ''}>{s.n ? `${Math.round(s.acc * 100)}%` : ''}</b>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function ExerciseStats({ id }: { id: string }) {
  const data = useData()
  const ex = byId(id)
  if (!ex) return null
  const at = data.attempts.filter(a => a.e === id)
  const s = statsFor(data.attempts, id)
  const conf = confusions(data.attempts, id, 8)
  const scs = at.filter(a => a.sc !== undefined).slice(-30)
  const unit = ex.section === 'rhythm' && ex.id.startsWith('tap') || ex.id === 'flow' ? 'мс' : ex.section === 'voice' ? '¢' : ''
  return (
    <div className="progress fade-in">
      <button className="chip" onClick={() => go('/progress')}>← Прогресс</button>
      <h1 className="u page-title">{ex.title}</h1>
      <div className="kpis">
        <div className="kpi"><b>{s.n ? Math.round(s.acc * 100) : 0}%</b><small>точность</small></div>
        <div className="kpi"><b>{s.n ? (s.avgMs / 1000).toFixed(1) : '—'}</b><small>сек на ответ</small></div>
        <div className="kpi"><b>{data.levels[id] ?? 1}</b><small>уровень</small></div>
      </div>
      <div className="card"><h3 className="u">По дням</h3><DayChart attempts={at} days={21} /></div>
      {scs.length > 2 && unit && (
        <div className="card"><h3 className="u">Точность, {unit} (последние)</h3>
          <div className="sparks">{scs.map((a, i) => <i key={i} className={a.ok ? 'ok' : 'bad'} style={{ height: `${Math.min(100, (a.sc! / Math.max(...scs.map(x => x.sc!), 1)) * 100)}%` }} title={`${a.sc} ${unit}`} />)}</div>
        </div>
      )}
      <div className="card">
        <h3 className="u">Путаешь</h3>
        {conf.length ? <div className="conf">{conf.map((c, i) => <div key={i} className="conf-row"><span>«{c.exp}» ↔ «{c.got}»</span><b>{c.n}×</b></div>)}</div> : <p className="mute">Ошибок нет — или пока мало ответов.</p>}
      </div>
      <button className="cta-btn" onClick={() => startSession({ kind: 'free', ids: [id], mode: 'endless', amount: 0, title: ex.title })}>Тренировать</button>
    </div>
  )
}
