import { useEffect } from 'react'
import { useRoute, go } from './router'
import { streakDays, useData, useSettings } from './lib/store'
import { loadPiano, unlock } from './lib/audio/engine'
import { startMidi } from './lib/midi'
import { Icon } from './components/ui'
import { Home, Catalog } from './screens/Home'
import { Session } from './screens/Session'
import { Mix } from './screens/Mix'
import { Progress } from './screens/Progress'
import { Settings } from './screens/Settings'

const NAV = [
  { path: '', label: 'Сегодня', icon: Icon.home },
  { path: 'catalog', label: 'Упражнения', icon: Icon.note },
  { path: 'mix', label: 'Микс', icon: Icon.mix },
  { path: 'progress', label: 'Прогресс', icon: Icon.chart },
  { path: 'settings', label: 'Настройки', icon: Icon.gear },
]

export default function App() {
  const route = useRoute()
  const s = useSettings()
  const data = useData()
  const page = route[0] ?? ''

  useEffect(() => { document.documentElement.dataset.theme = s.theme }, [s.theme])
  useEffect(() => {
    // первый жест пользователя: разблокировать звук, подгрузить пианино, подключить MIDI (если есть)
    const once = () => { unlock(); loadPiano(); startMidi() }
    window.addEventListener('pointerdown', once, { once: true })
    window.addEventListener('keydown', once, { once: true })
    return () => { window.removeEventListener('pointerdown', once); window.removeEventListener('keydown', once) }
  }, [])

  const streak = streakDays(data.attempts)
  const playing = page === 'play'

  return (
    <>
      <div className="haze" aria-hidden><i /><i /><i /></div>
      <div className="grain" aria-hidden />
      <div className={`shell ${playing ? 'is-playing' : ''}`}>
        {!playing && (
          <header className="top">
            <button className="logo u" onClick={() => go('/')}>haze<span>.</span>ear</button>
            <nav className="desk-nav">
              {NAV.map(n => <button key={n.path} className={page === n.path ? 'on' : ''} onClick={() => go('/' + n.path)}>{n.label}</button>)}
            </nav>
            {streak > 0 ? <span className="chip streak" title="Дней подряд">{Icon.flame()} {streak}</span> : <span />}
          </header>
        )}
        <main>
          {page === '' && <Home />}
          {page === 'catalog' && <Catalog section={route[1]} />}
          {page === 'play' && <Session />}
          {page === 'mix' && <Mix />}
          {page === 'progress' && <Progress id={route[1]} />}
          {page === 'settings' && <Settings />}
        </main>
      </div>
      {!playing && (
        <nav className="bottom">
          {NAV.map(n => (
            <button key={n.path} className={page === n.path ? 'on' : ''} onClick={() => go('/' + n.path)} aria-label={n.label}>
              {n.icon(21)}<span>{n.label}</span>
            </button>
          ))}
        </nav>
      )}
    </>
  )
}
