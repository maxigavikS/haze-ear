export type SectionId = 'ear' | 'prod' | 'keys' | 'voice' | 'rhythm'

export interface Option { id: string; label: string; sub?: string }

export type Visual =
  | { type: 'piano'; lo: number; hi: number; highlight: number[] }
  | { type: 'roll'; lo: number; hi: number; highlight: number }
  | { type: 'fret'; string: number; fret: number; frets: number }
  | { type: 'text'; text: string }

export interface ChoiceTask {
  kind: 'choice'
  prompt: string
  hint?: string
  options: Option[]
  answer: string
  play?: () => void | Promise<void>
  playOption?: (id: string) => void | Promise<void>
  ab?: { a: () => void; b: () => void; aLabel: string; bLabel: string }
  visual?: Visual
  explain?: string
  /** Колонок для ответов на телефоне */
  cols?: number
}

export interface KeysTask {
  kind: 'keys'
  prompt: string
  hint?: string
  layout: 'piano' | 'roll'
  lo: number
  hi: number
  /** single: одна клавиша; set: набор (проверка по кнопке); sequence: мелодия по порядку */
  mode: 'single' | 'set' | 'sequence'
  target: number[]
  /** сравнивать только названия нот (без октавы) */
  pcsOnly: boolean
  expLabel: string
  play?: () => void | Promise<void>
  given?: number[] // подсказка: уже показанные ноты (первая нота мелодии)
}

export interface VoiceTask {
  kind: 'voice'
  prompt: string
  hint?: string
  mode: 'match' | 'hold' | 'sequence'
  targets: number[]
  holdSec: number
  tolCents: number
  octaveFree: boolean
  play?: () => void | Promise<void>
  /** проиграть ноты-ориентиры во время пения (распевка) */
  guide?: boolean
  expLabel: string
}

export interface TapTask {
  kind: 'tap'
  prompt: string
  hint?: string
  mode: 'rhythm' | 'beat' | 'flow'
  bpm: number
  /** доли (в четвертях) от начала такта, куда нужно попасть */
  onsets: number[]
  bars: number
  withBeat: boolean
  tolMs: number
  syllables?: string[]
  grid?: number // делений на долю для отображения
  expLabel: string
}

export interface RangeTask { kind: 'range'; prompt: string }

export type Task = ChoiceTask | KeysTask | VoiceTask | TapTask | RangeTask

export interface Exercise {
  id: string
  section: SectionId
  title: string
  short: string
  headphones?: boolean
  mic?: boolean
  levels: string[] // описание каждого из 5 уровней
  make: (level: number) => Task | Promise<Task>
}

export const SECTIONS: { id: SectionId; title: string; color: string; blurb: string }[] = [
  { id: 'ear', title: 'Ноты и гармония', color: 'var(--rose)', blurb: 'Интервалы, аккорды, прогрессии, ступени' },
  { id: 'prod', title: 'Продакшн и сведение', color: 'var(--sky)', blurb: 'EQ, фильтры, дилей, ревер, компрессия, 808' },
  { id: 'keys', title: 'Клавиши и гриф', color: 'var(--lilac)', blurb: 'Пианино, пиано-ролл FL, аккорды, гриф' },
  { id: 'voice', title: 'Голос', color: 'var(--amber)', blurb: 'Попадание в ноту, диапазон, распевки' },
  { id: 'rhythm', title: 'Ритм и флоу', color: 'var(--ok)', blurb: 'Тайминг, BPM, свинг, хэты, флоу' },
]

export const rand = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1))
export const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]
export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
