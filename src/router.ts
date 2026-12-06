import { useSyncExternalStore } from 'react'

const sub = (l: () => void) => { window.addEventListener('hashchange', l); return () => window.removeEventListener('hashchange', l) }
const get = () => (location.hash.replace(/^#/, '') || '/')

export function useRoute(): string[] {
  const h = useSyncExternalStore(sub, get)
  return h.split('?')[0].split('/').filter(Boolean)
}

export function go(path: string) {
  location.hash = path
  window.scrollTo({ top: 0 })
}
