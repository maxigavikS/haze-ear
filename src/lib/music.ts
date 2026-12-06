// Музыкальная теория: ноты, интервалы, аккорды, лады, прогрессии.
import { getSettings } from './store'

export const PC_EN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const PC_RU = ['До', 'До♯', 'Ре', 'Ре♯', 'Ми', 'Фа', 'Фа♯', 'Соль', 'Соль♯', 'Ля', 'Ля♯', 'Си']
export const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11]
export const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12)

export const pc = (midi: number) => ((midi % 12) + 12) % 12

/** Название ноты без октавы по настройке (C/До). */
export function pcName(p: number): string {
  const s = getSettings()
  return (s.noteNames === 'ru' ? PC_RU : PC_EN)[pc(p)]
}

/** Номер октавы: FL Studio — C5 = средняя до (MIDI 60); научная — C4. */
export function octaveOf(midi: number): number {
  const s = getSettings()
  return Math.floor(midi / 12) - (s.octaveStyle === 'fl' ? 0 : 1)
}

export function noteName(midi: number, withOctave = true): string {
  return withOctave ? `${pcName(midi)}${octaveOf(midi)}` : pcName(midi)
}

export function midiToFreq(midi: number, cents = 0): number {
  const a4 = getSettings().a4
  return a4 * Math.pow(2, (midi - 69 + cents / 100) / 12)
}

export function freqToMidi(f: number): number {
  const a4 = getSettings().a4
  return 69 + 12 * Math.log2(f / a4)
}

export interface IntervalDef { st: number; short: string; name: string }
export const INTERVALS: IntervalDef[] = [
  { st: 0, short: 'ч1', name: 'Унисон' },
  { st: 1, short: 'м2', name: 'Малая секунда' },
  { st: 2, short: 'б2', name: 'Большая секунда' },
  { st: 3, short: 'м3', name: 'Малая терция' },
  { st: 4, short: 'б3', name: 'Большая терция' },
  { st: 5, short: 'ч4', name: 'Кварта' },
  { st: 6, short: 'тт', name: 'Тритон' },
  { st: 7, short: 'ч5', name: 'Квинта' },
  { st: 8, short: 'м6', name: 'Малая секста' },
  { st: 9, short: 'б6', name: 'Большая секста' },
  { st: 10, short: 'м7', name: 'Малая септима' },
  { st: 11, short: 'б7', name: 'Большая септима' },
  { st: 12, short: 'ч8', name: 'Октава' },
]
export const intervalName = (st: number) => INTERVALS.find(i => i.st === st)?.name ?? `${st} пт`

export interface ChordDef { id: string; name: string; suffix: string; st: number[] }
export const CHORDS: ChordDef[] = [
  { id: 'maj', name: 'Мажор', suffix: '', st: [0, 4, 7] },
  { id: 'min', name: 'Минор', suffix: 'm', st: [0, 3, 7] },
  { id: 'dim', name: 'Уменьшённый', suffix: 'dim', st: [0, 3, 6] },
  { id: 'aug', name: 'Увеличенный', suffix: 'aug', st: [0, 4, 8] },
  { id: 'sus2', name: 'Sus2', suffix: 'sus2', st: [0, 2, 7] },
  { id: 'sus4', name: 'Sus4', suffix: 'sus4', st: [0, 5, 7] },
  { id: 'maj7', name: 'Большой мажорный септ (maj7)', suffix: 'maj7', st: [0, 4, 7, 11] },
  { id: 'm7', name: 'Минорный септ (m7)', suffix: 'm7', st: [0, 3, 7, 10] },
  { id: '7', name: 'Доминантсепт (7)', suffix: '7', st: [0, 4, 7, 10] },
  { id: 'm7b5', name: 'Полууменьшённый (m7♭5)', suffix: 'm7♭5', st: [0, 3, 6, 10] },
  { id: 'add9', name: 'Add9', suffix: 'add9', st: [0, 4, 7, 14] },
  { id: 'madd9', name: 'Minor add9', suffix: 'm(add9)', st: [0, 3, 7, 14] },
]
export const chordById = (id: string) => CHORDS.find(c => c.id === id)!

export interface ScaleDef { id: string; name: string; st: number[] }
export const SCALES: ScaleDef[] = [
  { id: 'major', name: 'мажор', st: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', name: 'натуральный минор', st: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'harm', name: 'гармонический минор', st: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'pentaMin', name: 'минорная пентатоника', st: [0, 3, 5, 7, 10] },
  { id: 'pentaMaj', name: 'мажорная пентатоника', st: [0, 2, 4, 7, 9] },
  { id: 'dorian', name: 'дорийский', st: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'фригийский', st: [0, 1, 3, 5, 7, 8, 10] },
]
export const scaleById = (id: string) => SCALES.find(s => s.id === id)!

export const ROMAN_MAJ = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

/** Аккорд на ступени лада (трезвучие по терциям). */
export function diatonicTriad(root: number, scale: number[], degree: number, seventh = false): number[] {
  const n = scale.length
  const notes: number[] = []
  const count = seventh ? 4 : 3
  for (let i = 0; i < count; i++) {
    const idx = degree + i * 2
    notes.push(root + scale[idx % n] + 12 * Math.floor(idx / n))
  }
  return notes
}

export interface ProgressionDef { id: string; label: string; mode: 'minor' | 'major'; degrees: number[] }
// Типичные для эмо / клауд / трэпа
export const PROGRESSIONS: ProgressionDef[] = [
  { id: 'i-VI-III-VII', label: 'i – VI – III – VII', mode: 'minor', degrees: [0, 5, 2, 6] },
  { id: 'i-iv-VI-V', label: 'i – iv – VI – v', mode: 'minor', degrees: [0, 3, 5, 4] },
  { id: 'i-VII-VI-VII', label: 'i – VII – VI – VII', mode: 'minor', degrees: [0, 6, 5, 6] },
  { id: 'VI-VII-i-i', label: 'VI – VII – i – i', mode: 'minor', degrees: [5, 6, 0, 0] },
  { id: 'i-VI-iv-VII', label: 'i – VI – iv – VII', mode: 'minor', degrees: [0, 5, 3, 6] },
  { id: 'i-iv-i-VI', label: 'i – iv – i – VI', mode: 'minor', degrees: [0, 3, 0, 5] },
  { id: 'I-V-vi-IV', label: 'I – V – vi – IV', mode: 'major', degrees: [0, 4, 5, 3] },
  { id: 'vi-IV-I-V', label: 'vi – IV – I – V', mode: 'major', degrees: [5, 3, 0, 4] },
  { id: 'I-vi-IV-V', label: 'I – vi – IV – V', mode: 'major', degrees: [0, 5, 3, 4] },
  { id: 'IV-V-iii-vi', label: 'IV – V – iii – vi', mode: 'major', degrees: [3, 4, 2, 5] },
]

/** Подписать прогрессию буквами в конкретной тональности. */
export function progressionLetters(p: ProgressionDef, root: number): string {
  const scale = p.mode === 'minor' ? SCALES[1].st : SCALES[0].st
  return p.degrees
    .map(d => {
      const tri = diatonicTriad(root, scale, d)
      const third = tri[1] - tri[0]
      const fifth = tri[2] - tri[0]
      const suf = fifth === 6 ? 'dim' : third === 3 ? 'm' : ''
      return PC_EN[pc(tri[0])] + suf
    })
    .join(' – ')
}

/** Сократить аккорд в удобный регистр (компактное голосоведение вокруг center). */
export function voiceNear(notes: number[], center: number): number[] {
  return notes.map(n => {
    let x = n
    while (x < center - 7) x += 12
    while (x > center + 7) x -= 12
    return x
  }).sort((a, b) => a - b)
}
