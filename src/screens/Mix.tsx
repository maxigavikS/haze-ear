import { useState } from 'react'
import { EXERCISES } from '../exercises/registry'
import { SECTIONS } from '../exercises/types'
import { deleteWorkout, saveWorkout, useData, type SavedWorkout } from '../lib/store'
import { Icon } from '../components/ui'
import { startSession } from './Session'

export function Mix() {
  const data = useData()
  const [sel, setSel] = useState<string[]>([])
  const [mode, setMode] = useState<'count' | 'time'>('count')
  const [amount, setAmount] = useState(20)
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const toggle = (id: string) => setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]))
  const toggleSec = (sid: string) => {
    const ids = EXERCISES.filter(e => e.section === sid && e.id !== 'range').map(e => e.id)
    const all = ids.every(i => sel.includes(i))
    setSel(s => (all ? s.filter(x => !ids.includes(x)) : [...new Set([...s, ...ids])]))
  }
  const amounts = mode === 'count' ? [10, 20, 30, 50] : [5, 10, 15, 20]
  const start = () => sel.length && startSession({ kind: 'mix', ids: sel, mode, amount, title: name || 'Микс' })
  const save = () => {
    if (!sel.length) return
    const w: SavedWorkout = { id: String(Date.now()), name: name.trim() || `Микс ${data.workouts.length + 1}`, exercises: sel, mode, amount }
    saveWorkout(w)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="mix fade-in">
      <h1 className="u page-title">Свой микс</h1>
      <p className="mute">Отметь любые упражнения — задания будут идти вперемешку.</p>

      {data.workouts.length > 0 && (
        <div className="saved">
          {data.workouts.map(w => (
            <div key={w.id} className="saved-card">
              <button className="saved-main" onClick={() => startSession({ kind: 'mix', ids: w.exercises, mode: w.mode, amount: w.amount, title: w.name })}>
                <b>{w.name}</b><small>{w.exercises.length} упр. · {w.mode === 'count' ? `${w.amount} заданий` : `${w.amount} мин`}</small>
              </button>
              <button className="saved-x" aria-label="Удалить" onClick={() => deleteWorkout(w.id)}>{Icon.close(16)}</button>
              <button className="saved-x" aria-label="Изменить" onClick={() => { setSel(w.exercises); setMode(w.mode); setAmount(w.amount); setName(w.name) }}>✎</button>
            </div>
          ))}
        </div>
      )}

      {SECTIONS.map(sec => (
        <div key={sec.id} className="mix-sec">
          <button className="mix-sec-h" onClick={() => toggleSec(sec.id)}><i style={{ background: sec.color }} />{sec.title}<small>выбрать все</small></button>
          <div className="mix-list">
            {EXERCISES.filter(e => e.section === sec.id && e.id !== 'range').map(e => (
              <label key={e.id} className={`mix-item ${sel.includes(e.id) ? 'on' : ''}`}>
                <input type="checkbox" checked={sel.includes(e.id)} onChange={() => toggle(e.id)} />
                <span className="box">{sel.includes(e.id) && Icon.check(14)}</span>
                <span>{e.title}</span>
              </label>
            ))}
          </div>
        </div>
      ))}

      <div className="mix-bar">
        <div className="seg">
          <button className={mode === 'count' ? 'on' : ''} onClick={() => { setMode('count'); setAmount(20) }}>Заданий</button>
          <button className={mode === 'time' ? 'on' : ''} onClick={() => { setMode('time'); setAmount(10) }}>Минут</button>
        </div>
        <div className="seg">{amounts.map(a => <button key={a} className={amount === a ? 'on' : ''} onClick={() => setAmount(a)}>{a}</button>)}</div>
        <input className="name-in" placeholder="Название (чтобы сохранить)" value={name} onChange={e => setName(e.target.value)} />
        <div className="mix-actions">
          <button className="pill big" disabled={!sel.length} onClick={save}>{saved ? 'Сохранено ✓' : 'Сохранить'}</button>
          <button className="cta-btn" disabled={!sel.length} onClick={start}>Начать · {sel.length} упр.</button>
        </div>
      </div>
    </div>
  )
}
