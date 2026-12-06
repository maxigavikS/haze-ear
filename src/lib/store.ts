// Локальное хранилище: настройки, прогресс, сохранённые тренировки. Всё на устройстве.
import { useSyncExternalStore } from 'react'

export type Instrument = 'piano' | 'guitar' | '808' | 'sine'

export interface Settings {
  theme: 'dark' | 'light'
  noteNames: 'en' | 'ru'
  octaveStyle: 'fl' | 'sci'
  a4: number
  instrument: Instrument
  latencyMs: number          // калибровка задержки для ритм-упражнений
  feedbackSounds: boolean
  volume: number
  autoLevel: boolean
  voiceLow: number | null    // диапазон голоса (MIDI)
  voiceHigh: number | null
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  noteNames: 'en',
  octaveStyle: 'fl',
  a4: 440,
  instrument: 'piano',
  latencyMs: 0,
  feedbackSounds: true,
  volume: 0.85,
  autoLevel: true,
  voiceLow: null,
  voiceHigh: null,
}

export interface Attempt {
  e: string        // id упражнения
  t: number        // время (ms epoch)
  ok: boolean
  ms: number       // время ответа
  lv: number
  exp?: string     // правильный ответ (метка)
  got?: string     // мой ответ (метка)
  sc?: number      // оценка 0..1 / мс / центы — для голоса и ритма
}

export interface SavedWorkout { id: string; name: string; exercises: string[]; mode: 'count' | 'time'; amount: number }

interface Data {
  settings: Settings
  attempts: Attempt[]
  levels: Record<string, number>
  workouts: SavedWorkout[]
}

const KEY = 'haze-ear-v1'
const MAX_ATTEMPTS = 20000

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw)
      return {
        settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
        attempts: Array.isArray(d.attempts) ? d.attempts : [],
        levels: d.levels || {},
        workouts: d.workouts || [],
      }
    }
  } catch { /* повреждённые данные — начинаем с нуля */ }
  return { settings: { ...DEFAULT_SETTINGS }, attempts: [], levels: {}, workouts: [] }
}

let data: Data = load()
const listeners = new Set<() => void>()
let version = 0

function commit() {
  version++
  try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* переполнено */ }
  listeners.forEach(l => l())
}

export function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export const getSettings = () => data.settings
export const getData = () => data

export function setSettings(patch: Partial<Settings>) {
  data = { ...data, settings: { ...data.settings, ...patch } }
  commit()
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, () => data.settings)
}

export function useData(): Data {
  useSyncExternalStore(subscribe, () => version)
  return data
}

export function getLevel(id: string): number {
  return data.levels[id] ?? 1
}

export function setLevel(id: string, lv: number) {
  data = { ...data, levels: { ...data.levels, [id]: Math.max(1, Math.min(5, lv)) } }
  commit()
}

/** Записать попытку; вернуть новый уровень, если сработал автоподъём. */
export function recordAttempt(a: Attempt): number | null {
  const attempts = data.attempts.length >= MAX_ATTEMPTS ? data.attempts.slice(-MAX_ATTEMPTS + 1) : data.attempts.slice()
  attempts.push(a)
  data = { ...data, attempts }
  let leveled: number | null = null
  if (data.settings.autoLevel && a.ok) {
    const mine = attempts.filter(x => x.e === a.e && x.lv === a.lv).slice(-5)
    const lv = getLevel(a.e)
    if (mine.length === 5 && mine.every(x => x.ok) && lv < 5 && a.lv === lv) {
      data = { ...data, levels: { ...data.levels, [a.e]: lv + 1 } }
      leveled = lv + 1
    }
  }
  commit()
  return leveled
}

export function saveWorkout(w: SavedWorkout) {
  data = { ...data, workouts: [...data.workouts.filter(x => x.id !== w.id), w] }
  commit()
}
export function deleteWorkout(id: string) {
  data = { ...data, workouts: data.workouts.filter(x => x.id !== id) }
  commit()
}

export function exportJSON(): string {
  return JSON.stringify({ app: 'haze-ear', version: 1, exportedAt: new Date().toISOString(), ...data }, null, 1)
}

export function importJSON(text: string): { ok: boolean; message: string } {
  try {
    const d = JSON.parse(text)
    if (!d || !Array.isArray(d.attempts)) return { ok: false, message: 'Это не файл прогресса haze.ear' }
    // Объединяем: попытки без дублей, уровни — максимум, настройки — из файла
    const seen = new Set(data.attempts.map(a => `${a.e}|${a.t}`))
    const merged = [...data.attempts]
    for (const a of d.attempts as Attempt[]) if (!seen.has(`${a.e}|${a.t}`)) merged.push(a)
    merged.sort((a, b) => a.t - b.t)
    const levels = { ...data.levels }
    for (const [k, v] of Object.entries(d.levels || {})) levels[k] = Math.max(levels[k] ?? 1, v as number)
    const workouts = [...data.workouts]
    for (const w of (d.workouts || []) as SavedWorkout[]) if (!workouts.some(x => x.id === w.id)) workouts.push(w)
    data = { settings: { ...DEFAULT_SETTINGS, ...data.settings, ...(d.settings || {}) }, attempts: merged.slice(-MAX_ATTEMPTS), levels, workouts }
    commit()
    return { ok: true, message: `Готово: перенесено ${d.attempts.length} ответов` }
  } catch {
    return { ok: false, message: 'Не удалось прочитать файл' }
  }
}

export function resetAll() {
  data = { settings: data.settings, attempts: [], levels: {}, workouts: data.workouts }
  commit()
}

// ---- статистика ----
export const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function streakDays(attempts: Attempt[]): number {
  const days = new Set(attempts.map(a => dayKey(a.t)))
  let n = 0
  const d = new Date()
  if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1) // серия жива, если вчера занимался
  while (days.has(dayKey(d.getTime()))) { n++; d.setDate(d.getDate() - 1) }
  return n
}

export interface ExStats { n: number; acc: number; avgMs: number; recentAcc: number }
export function statsFor(attempts: Attempt[], id: string): ExStats {
  const mine = attempts.filter(a => a.e === id)
  if (!mine.length) return { n: 0, acc: 0, avgMs: 0, recentAcc: 0 }
  const ok = mine.filter(a => a.ok).length
  const recent = mine.slice(-30)
  return {
    n: mine.length,
    acc: ok / mine.length,
    avgMs: mine.reduce((s, a) => s + a.ms, 0) / mine.length,
    recentAcc: recent.filter(a => a.ok).length / recent.length,
  }
}

export function confusions(attempts: Attempt[], id?: string, limit = 6) {
  const m = new Map<string, { e: string; exp: string; got: string; n: number }>()
  for (const a of attempts) {
    if (a.ok || !a.exp || !a.got || (id && a.e !== id)) continue
    const k = `${a.e}|${a.exp}|${a.got}`
    const v = m.get(k) || { e: a.e, exp: a.exp, got: a.got, n: 0 }
    v.n++
    m.set(k, v)
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, limit)
}
