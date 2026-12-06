import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/unbounded/cyrillic-500.css'
import '@fontsource/unbounded/cyrillic-600.css'
import '@fontsource/unbounded/latin-500.css'
import '@fontsource/unbounded/latin-600.css'
import '@fontsource/golos-text/cyrillic-400.css'
import '@fontsource/golos-text/cyrillic-500.css'
import '@fontsource/golos-text/cyrillic-600.css'
import '@fontsource/golos-text/latin-400.css'
import '@fontsource/golos-text/latin-500.css'
import '@fontsource/golos-text/latin-600.css'
import './styles.css'
import App from './App'
import { registerSW } from 'virtual:pwa-register'

document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('haze-ear-v1') || '{}')?.settings?.theme || 'dark'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

registerSW({ immediate: true })

// Отладка: доступ к упражнениям из консоли (только в режиме разработки)
if (import.meta.env.DEV) import('./exercises/registry').then(m => { (window as unknown as Record<string, unknown>).__haze = m })
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__open = (id: string, lv?: number) => {
  const d = JSON.parse(localStorage.getItem('haze-ear-v1') || '{}')
  if (lv) { d.levels = { ...(d.levels || {}), [id]: lv }; localStorage.setItem('haze-ear-v1', JSON.stringify(d)) }
  sessionStorage.setItem('haze-ear-session', JSON.stringify({ kind: 'free', ids: [id], mode: 'endless', amount: 0, title: '' }))
  location.hash = '/play'
  location.reload()
}
