// Раздел 4: голос (микрофон + распознавание высоты).
import { playNotes } from '../lib/audio/engine'
import { SCALES, intervalName, noteName } from '../lib/music'
import { getSettings } from '../lib/store'
import { pick, rand, type Exercise } from './types'

/** Диапазон голоса из профиля (или безопасный по умолчанию). */
export function voiceRange(): [number, number] {
  const s = getSettings()
  return [s.voiceLow ?? 48, s.voiceHigh ?? 67]
}
const inRange = (margin = 2) => {
  const [lo, hi] = voiceRange()
  return rand(lo + margin, Math.max(lo + margin, hi - margin))
}

const singNote: Exercise = {
  id: 'sing-note', section: 'voice', title: 'Спой ноту', short: 'Прозвучала нота — спой её', mic: true,
  levels: ['±50 центов, любая октава', '±35 центов, любая октава', '±25 центов', '±18 центов', '±12 центов'],
  make(lv) {
    const m = inRange()
    return {
      kind: 'voice', mode: 'match', targets: [m], holdSec: 1, tolCents: [50, 35, 25, 18, 12][lv - 1], octaveFree: lv <= 2,
      prompt: 'Спой эту ноту', hint: 'Удержи в зелёной полосе 1 секунду', expLabel: noteName(m),
      play: () => { playNotes([{ midi: m, t: 0, dur: 1.6 }]) },
    }
  },
}

const holdNote: Exercise = {
  id: 'hold-note', section: 'voice', title: 'Держи ноту', short: 'Ровно держи ноту N секунд — оценка стабильности', mic: true,
  levels: ['2 секунды, ±40¢', '3 секунды, ±30¢', '4 секунды, ±25¢', '6 секунд, ±20¢', '8 секунд, ±15¢'],
  make(lv) {
    const m = inRange(3)
    return {
      kind: 'voice', mode: 'hold', targets: [m], holdSec: [2, 3, 4, 6, 8][lv - 1], tolCents: [40, 30, 25, 20, 15][lv - 1], octaveFree: true,
      prompt: `Держи ${noteName(m)}`, hint: 'Начни петь — таймер пойдёт сам', expLabel: noteName(m),
      play: () => { playNotes([{ midi: m, t: 0, dur: 1.4 }]) },
    }
  },
}

const singInterval: Exercise = {
  id: 'sing-interval', section: 'voice', title: 'Спой интервал', short: 'От данной ноты спой интервал вверх или вниз', mic: true,
  levels: ['Квинта и октава вверх', 'Терции и кварта вверх', 'Все до октавы вверх', 'Вверх и вниз', 'Вверх и вниз, ±20¢'],
  make(lv) {
    const sets = [[7, 12], [3, 4, 5, 7], [2, 3, 4, 5, 7, 8, 9, 12], [2, 3, 4, 5, 7, 9, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]]
    const st = pick(sets[lv - 1])
    const down = lv >= 4 && Math.random() < 0.5
    const [lo, hi] = voiceRange()
    const root = down ? rand(Math.min(hi - 1, lo + st + 1), hi - 1) : rand(lo + 1, Math.max(lo + 1, hi - st - 1))
    const target = down ? root - st : root + st
    return {
      kind: 'voice', mode: 'match', targets: [target], holdSec: 1, tolCents: lv === 5 ? 20 : 35, octaveFree: false,
      prompt: `${intervalName(st)} ${down ? 'вниз' : 'вверх'}`, hint: `От ${noteName(root)} — спой ${noteName(target)}`, expLabel: noteName(target),
      play: () => { playNotes([{ midi: root, t: 0, dur: 1.4 }]) },
    }
  },
}

const singScale: Exercise = {
  id: 'sing-scale', section: 'voice', title: 'Спой гамму', short: 'Пропой ступени по порядку', mic: true,
  levels: ['1-2-3 вверх-вниз', '1–5 вверх', '1–5 вверх и вниз', 'Минор 1–5–1', 'Октава вверх'],
  make(lv) {
    const minor = lv === 4
    const sc = minor ? SCALES[1].st : SCALES[0].st
    const pats = [[0, 1, 2, 1, 0], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 3, 2, 1, 0], [0, 1, 2, 3, 4, 3, 2, 1, 0], [0, 1, 2, 3, 4, 5, 6, 7]]
    const pat = pats[lv - 1]
    const span = sc[Math.max(...pat) % 7] + (Math.max(...pat) >= 7 ? 12 : 0)
    const [lo, hi] = voiceRange()
    const root = rand(lo, Math.max(lo, hi - span))
    const targets = pat.map(d => root + sc[d % 7] + (d >= 7 ? 12 : 0))
    return {
      kind: 'voice', mode: 'sequence', targets, holdSec: 0.35, tolCents: 40, octaveFree: false, guide: lv <= 2,
      prompt: `${noteName(root, false)} ${minor ? 'минор' : 'мажор'}`, hint: 'Пой ноты по порядку — каждая подсветится', expLabel: targets.map(m => noteName(m)).join(' '),
      play: () => { playNotes(targets.map((m, i) => ({ midi: m, t: i * 0.5, dur: 0.48 }))) },
    }
  },
}

const singMelody: Exercise = {
  id: 'sing-melody', section: 'voice', title: 'Спой мелодию', short: 'Повтори голосом короткую фразу', mic: true,
  levels: ['3 ноты', '4 ноты', '5 нот', '5 нот, минор', '6 нот'],
  make(lv) {
    const n = [3, 4, 5, 5, 6][lv - 1]
    const sc = lv === 4 ? SCALES[3].st : SCALES[4].st // пентатоники — удобно петь
    const [lo, hi] = voiceRange()
    const root = rand(lo, Math.max(lo, hi - 9))
    let idx = 0
    const targets: number[] = []
    for (let i = 0; i < n; i++) {
      if (i) idx = Math.max(0, Math.min(sc.length - 1, idx + pick([-1, 1, 1, 2, -2])))
      targets.push(root + sc[idx])
    }
    return {
      kind: 'voice', mode: 'sequence', targets, holdSec: 0.3, tolCents: 45, octaveFree: false,
      prompt: 'Повтори голосом', hint: `${n} нот — пой по одной, сколько нужно`, expLabel: targets.map(m => noteName(m)).join(' '),
      play: () => { playNotes(targets.map((m, i) => ({ midi: m, t: i * 0.55, dur: 0.5 }))) },
    }
  },
}

const range: Exercise = {
  id: 'range', section: 'voice', title: 'Тест диапазона', short: 'Самая низкая и самая высокая нота — сохраняется в профиль', mic: true,
  levels: ['Тест', 'Тест', 'Тест', 'Тест', 'Тест'],
  make() { return { kind: 'range', prompt: 'Тест диапазона' } },
}

const warmup: Exercise = {
  id: 'warmup', section: 'voice', title: 'Распевка дня', short: 'Пять нот вверх-вниз, поднимаемся по полутонам', mic: true,
  levels: ['3 ноты', '5 нот', '5 нот, шире', 'Арпеджио 1-3-5-8', 'Арпеджио, быстрее'],
  make(lv) {
    const [lo, hi] = voiceRange()
    const pat = lv === 1 ? [0, 2, 4, 2, 0] : lv <= 3 ? [0, 2, 4, 5, 7, 5, 4, 2, 0] : [0, 4, 7, 12, 7, 4, 0]
    const span = Math.max(...pat)
    const day = new Date().getDate()
    const steps = Math.max(1, hi - lo - span)
    const root = lo + ((day * 3 + rand(0, 2)) % steps)
    const targets = pat.map(s => root + s)
    return {
      kind: 'voice', mode: 'sequence', targets, holdSec: lv === 5 ? 0.2 : 0.3, tolCents: 45, octaveFree: false, guide: true,
      prompt: `Распевка от ${noteName(root)}`, hint: 'Пой вместе с подсказкой. Каждый день — новая тональность', expLabel: targets.map(m => noteName(m)).join(' '),
      play: () => { playNotes(targets.map((m, i) => ({ midi: m, t: i * 0.5, dur: 0.48 }))) },
    }
  },
}

export const VOICE: Exercise[] = [singNote, holdNote, singInterval, singScale, singMelody, range, warmup]
