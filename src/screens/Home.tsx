import { useMemo } from 'react'
import { EXERCISES, byId, dailyPlan } from '../exercises/registry'
import { SECTIONS, type SectionId } from '../exercises/types'
import { dayKey, statsFor, streakDays, useData, getData, confusions } from '../lib/store'
import { noteName } from '../lib/music'
import { Icon, Orb, Ring } from '../components/ui'
import { startSession } from './Session'
import { go } from '../router'

export function todaysPlan(): string[] {
  const k = 'haze-ear-daily'
  const today = dayKey(Date.now())
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null')
    if (v && v.date === today && Array.isArray(v.ids)) return v.ids
  } catch { /* */ }
  const ids = dailyPlan(getData().attempts)
  localStorage.setItem(k, JSON.stringify({ date: today, ids }))
  return ids
}

export function startDaily() {
  startSession({ kind: 'daily', ids: todaysPlan(), mode: 'time', amount: 10, title: 'Тренировка дня' })
}

export function sectionAcc(attempts: ReturnType<typeof useData>['attempts'], sec: SectionId) {
  const ids = new Set(EXERCISES.filter(e => e.section === sec).map(e => e.id))
  const mine = attempts.filter(a => ids.has(a.e)).slice(-80)
  return mine.length ? mine.filter(a => a.ok).length / mine.length : 0
}

const greet = () => {
  const h = new Date().getHours()
  return h < 5 ? 'Ночная смена' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'
}

export function Home() {
  const data = useData()
  const plan = useMemo(() => todaysPlan(), [])
  const streak = streakDays(data.attempts)
  const conf = confusions(data.attempts, undefined, 1)[0]
  const todayCount = data.attempts.filter(a => dayKey(a.t) === dayKey(Date.now())).length
  const s = data.settings
  const why = conf ? `Чаще всего ты путаешь «${conf.exp}» и «${conf.got}» — сегодня поработаем над этим.` : data.attempts.length ? 'Собрано из того, где ты слабее и что давно не тренировал.' : 'Первая тренировка — немного из каждого раздела. Дальше подстрою под тебя.'

  return (
    <div className="home fade-in">
      <div className="hero">
        <div>
          <p className="mute greet">{greet()}{todayCount ? ` · сегодня ${todayCount} ответов` : ''}</p>
          <h1 className="u">Уши — тоже<br />инструмент. <em>Настроим?</em></h1>
        </div>
        <div className="orbwrap">
          <Orb onClick={startDaily} size={168} label="Тренировка дня">
            <span className="orb-text"><b>Тренировка<br />дня</b><span>10 мин</span></span>
          </Orb>
          <div className="orbtxt">
            <small>Сегодня в наборе</small>
            <p>{why}</p>
            <div className="tags">{plan.map(id => <span key={id}>{byId(id)?.title}</span>)}</div>
          </div>
        </div>
      </div>

      <div className="row-head"><h3 className="u">Разделы</h3>{streak > 0 && <span className="chip">{Icon.flame()} {streak} {streak === 1 ? 'день' : streak < 5 ? 'дня' : 'дней'} подряд</span>}</div>
      <div className="secs">
        {SECTIONS.map(sec => {
          const acc = sectionAcc(data.attempts, sec.id)
          const n = EXERCISES.filter(e => e.section === sec.id).length
          const wide = sec.id === 'voice'
          return (
            <button key={sec.id} className={`sec ${wide ? 'wide' : ''}`} onClick={() => go(`/catalog/${sec.id}`)}>
              <span className="glow" style={{ background: sec.color }} />
              {!wide && <Ring value={acc} color={sec.color} />}
              <span className="sec-txt">
                <b>{sec.title}</b>
                <small>{wide ? (s.voiceLow !== null ? `Твой диапазон ${noteName(s.voiceLow!)} – ${noteName(s.voiceHigh!)} · распевка ждёт` : 'Начни с теста диапазона') : acc ? `${Math.round(acc * 100)}% точность · ${n} упр.` : `${n} упражнений`}</small>
              </span>
              {wide && <svg className="voice-wave" width="120" height="40" viewBox="0 0 120 40" fill="none" stroke="var(--amber)" strokeWidth="2.5" strokeLinecap="round"><path d="M2 28c10 0 12-16 22-16s12 10 22 10 12-18 22-18 12 22 22 22 12-10 26-10" /></svg>}
            </button>
          )
        })}
      </div>

      {data.workouts.length > 0 && (
        <>
          <div className="row-head"><h3 className="u">Мои тренировки</h3></div>
          <div className="saved">
            {data.workouts.map(w => (
              <button key={w.id} className="saved-card" onClick={() => startSession({ kind: 'mix', ids: w.exercises, mode: w.mode, amount: w.amount, title: w.name })}>
                <b>{w.name}</b><small>{w.exercises.length} упр. · {w.mode === 'count' ? `${w.amount} заданий` : `${w.amount} мин`}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <button className="mixbtn" onClick={() => go('/mix')}>{Icon.plus(18)} Собрать свой микс из упражнений</button>
      <p className="footnote">Всё хранится только на этом устройстве · {statsFor(data.attempts, '').n === 0 ? `${data.attempts.length} ответов всего` : ''}</p>
    </div>
  )
}

export function Catalog({ section }: { section?: string }) {
  const data = useData()
  const secs = section ? SECTIONS.filter(s => s.id === section) : SECTIONS
  return (
    <div className="catalog fade-in">
      <div className="cats">
        <button className={`cat ${!section ? 'on' : ''}`} onClick={() => go('/catalog')}>Все</button>
        {SECTIONS.map(s => <button key={s.id} className={`cat ${section === s.id ? 'on' : ''}`} onClick={() => go(`/catalog/${s.id}`)}>{s.title}</button>)}
      </div>
      {secs.map(sec => (
        <section key={sec.id} className="cat-sec">
          <h3 className="u"><i style={{ background: sec.color }} />{sec.title}</h3>
          <p className="mute small">{sec.blurb}</p>
          <div className="ex-grid">
            {EXERCISES.filter(e => e.section === sec.id).map(e => {
              const st = statsFor(data.attempts, e.id)
              const lv = data.levels[e.id] ?? 1
              return (
                <button key={e.id} className="ex-card" onClick={() => startSession({ kind: 'free', ids: [e.id], mode: 'endless', amount: 0, title: e.title })}>
                  <span className="ex-top">
                    <b>{e.title}</b>
                    <span className="ex-badges">{e.mic && Icon.mic(15)}{e.headphones && Icon.phones(15)}</span>
                  </span>
                  <small>{e.short}</small>
                  <span className="ex-foot">
                    <span className={st.n && st.recentAcc < 0.6 ? 'weak' : ''}>{st.n ? `${Math.round(st.recentAcc * 100)}%` : 'новое'}</span>
                    <span className="lv">{[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= lv ? 'on' : ''} style={i <= lv ? { background: sec.color } : undefined} />)}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
