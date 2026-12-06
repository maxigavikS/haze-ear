// Раздел 5: ритм и флоу.
import { playBuffer, stopAll } from '../lib/audio/engine'
import { renderEvents, type Ev } from '../lib/audio/render'
import { pick, rand, shuffle, type Exercise } from './types'

const tapRhythm: Exercise = {
  id: 'tap-rhythm', section: 'rhythm', title: 'Отстучи ритм', short: 'Услышь ритм и повтори тапом или клавишей',
  levels: ['Четверти и восьмые, ±120 мс', 'Восьмые с паузами, ±90 мс', 'Шестнадцатые, ±70 мс', 'Синкопы, ±55 мс', 'С триолями, ±45 мс'],
  make(lv) {
    let onsets: number[] = []
    const grid = lv <= 2 ? 0.5 : 0.25
    const steps = 4 / grid
    const density = [0.55, 0.5, 0.45, 0.45, 0.45][lv - 1]
    for (let i = 0; i < steps; i++) {
      const pos = i * grid
      const strong = pos % 1 === 0
      const p = lv === 4 ? (strong ? density * 0.6 : density * 1.1) : strong ? density + 0.3 : density - 0.1
      if (i === 0 && lv < 4) onsets.push(0)
      else if (Math.random() < p) onsets.push(pos)
    }
    if (lv === 5) {
      // одна доля — триоль
      const beat = rand(1, 3)
      onsets = onsets.filter(o => Math.floor(o) !== beat).concat([beat, beat + 1 / 3, beat + 2 / 3]).sort((a, b) => a - b)
    }
    if (onsets.length < 3) return tapRhythm.make(lv)
    return {
      kind: 'tap', mode: 'rhythm', bpm: lv <= 2 ? 80 : 90, onsets, bars: 1, withBeat: false, tolMs: [120, 90, 70, 55, 45][lv - 1],
      prompt: 'Отстучи этот ритм', hint: 'Сначала послушай, потом 4 щелчка отсчёта — и стучи', expLabel: `${onsets.length} ударов`,
      grid: lv === 5 ? 3 : 1 / grid,
    }
  },
}

const tapBeat: Exercise = {
  id: 'tap-beat', section: 'rhythm', title: 'Попадание в долю', short: 'Стучи в долю — спешишь или опаздываешь?',
  levels: ['Метроном, 80 BPM', 'Метроном, 95 BPM', 'Под бит, 140 BPM (четверти)', 'Под бит, без метронома', 'На слабые доли (офф-бит)'],
  make(lv) {
    const bpm = [80, 95, 140, 150, 90][lv - 1]
    const off = lv === 5
    return {
      kind: 'tap', mode: 'beat', bpm, onsets: off ? [0.5, 1.5, 2.5, 3.5] : [0, 1, 2, 3], bars: 4, withBeat: lv >= 3, tolMs: [60, 50, 45, 40, 45][lv - 1],
      prompt: off ? 'Стучи между долями' : 'Стучи ровно в долю', hint: '1 такт отсчёта, потом 4 такта — стучи на каждую долю', expLabel: 'ровно в долю',
      grid: off ? 2 : 1,
    }
  },
}

// Оригинальные строки для тренировки флоу (разбиты на слоги)
const LINES: string[][] = [
  ['Я', 'не', 'сплю', 'о', 'пять', 'до', 'ут', 'ра'],
  ['Дым', 'над', 'го', 'ро', 'дом', 'в_ок', 'не', 'лу', 'на'],
  ['Всё', 'что', 'бы', 'ло', '—', 'пе', 'пел', 'и', 'до', 'жди'],
  ['Хо', 'лод', 'но', 'вну', 'три', 'но', 'я', 'и', 'ду', 'впе', 'рёд'],
  ['Серд', 'це', 'бьёт', 'ся', 'в_такт', 'бит', 'ка', 'ча', 'ет', 'зал'],
  ['Ночь', 'не', 'он', 'на', 'ре', 'пи', 'те', 'о', 'дин', 'и', 'тот', 'же', 'трек'],
  ['Те', 'ни', 'на', 'сте', 'не', 'я', 'о', 'дин'],
  ['Па', 'да', 'ю', 'и', 'сно', 'ва', 'встаю'],
].map(l => l.filter(s => s !== '—'))

const flow: Exercise = {
  id: 'flow', section: 'rhythm', title: 'Флоу: слоги под бит', short: 'Схема слогов — отстучи их под бит',
  levels: ['Ровные восьмые', 'Восьмые и шестнадцатые', 'Синкопы', 'Триольный флоу', 'Плотно, с паузами'],
  make(lv) {
    const triplet = lv === 4
    const stepsPerBeat = triplet ? 3 : lv === 1 ? 2 : 4
    const total = stepsPerBeat * 4
    const line = pick(LINES.filter(l => l.length <= (lv === 1 ? 8 : total - 2)))
    const n = line.length
    let positions: number[]
    if (lv === 1) positions = Array.from({ length: n }, (_, i) => i)
    else {
      // выбрать n позиций из сетки, первая — на сильную долю (кроме синкоп)
      const all = Array.from({ length: total }, (_, i) => i)
      const weight = (i: number) => (lv === 3 ? (i % stepsPerBeat === 0 ? 0.6 : 1.2) : i % stepsPerBeat === 0 ? 1.6 : i % 2 === 0 ? 1.1 : 0.7)
      positions = shuffle(all).sort((a, b) => weight(b) * Math.random() - weight(a) * Math.random()).slice(0, n).sort((a, b) => a - b)
      if (lv !== 3 && !positions.includes(0)) { positions[0] = 0; positions.sort((a, b) => a - b) }
    }
    const onsets = positions.map(p => p / stepsPerBeat)
    return {
      kind: 'tap', mode: 'flow', bpm: triplet ? 75 : 85, onsets, bars: 2, withBeat: true, tolMs: [100, 85, 75, 70, 60][lv - 1],
      syllables: line, grid: stepsPerBeat,
      prompt: 'Читай и стучи слоги', hint: 'Такт отсчёта, потом 2 такта: каждый слог — тап', expLabel: line.join('-'),
    }
  },
}

const meter: Exercise = {
  id: 'meter', section: 'rhythm', title: 'Размер', short: '3/4, 4/4, 6/8 — по акцентам',
  levels: ['3/4 или 4/4', '+ 6/8', 'Барабаны вместо метронома', '+ 5/4', 'Тихие акценты'],
  async make(lv) {
    const set = lv === 1 ? ['3/4', '4/4'] : lv <= 3 ? ['3/4', '4/4', '6/8'] : ['3/4', '4/4', '6/8', '5/4']
    const ans = pick(set)
    const bpm = rand(85, 110)
    const render = async (m: string) => {
      const evs: Ev[] = []
      const b = 60 / bpm
      const sixEight = m === '6/8'
      const per = sixEight ? 6 : Number(m[0])
      const unit = sixEight ? b / 2 : b
      const accent = lv === 5 ? 0.75 : 1
      for (let i = 0; i < per * 4; i++) {
        const first = i % per === 0
        const mid = sixEight && i % per === 3
        const t = i * unit
        if (lv >= 3) {
          if (first) evs.push({ t, kind: 'drum', drum: 'kick', vel: accent })
          else if (mid || (!sixEight && i % per === Math.floor(per / 2) + (per === 5 ? 1 : 0))) evs.push({ t, kind: 'drum', drum: 'snare', vel: 0.7 })
          evs.push({ t, kind: 'drum', drum: 'hat', vel: first ? 0.9 : 0.55 })
        } else evs.push({ t, kind: 'drum', drum: first ? 'clickHi' : 'click', vel: first ? accent : mid ? 0.6 : 0.45 })
      }
      return renderEvents(evs, per * 4 * unit + 0.3)
    }
    const cache = new Map<string, AudioBuffer>()
    const get = async (m: string) => { if (!cache.has(m)) cache.set(m, await render(m)); return cache.get(m)! }
    await get(ans)
    return {
      kind: 'choice', prompt: 'Какой размер?', hint: 'Слушай, где сильная доля', options: set.map(s => ({ id: s, label: s })), answer: ans,
      play: async () => { stopAll(); playBuffer(await get(ans)) }, playOption: async id => { stopAll(); playBuffer(await get(id)) }, explain: `Размер ${ans}`, cols: set.length,
    }
  },
}

const division: Exercise = {
  id: 'division', section: 'rhythm', title: 'Деление доли', short: 'Восьмые, шестнадцатые или триоли',
  levels: ['Восьмые или шестнадцатые', '+ триоли', 'Быстрый темп', '+ секстоли', 'Со свингом'],
  async make(lv) {
    const set = lv === 1 ? [2, 4] : lv <= 3 ? [2, 3, 4] : [2, 3, 4, 6]
    const L: Record<number, string> = { 2: 'Восьмые', 3: 'Триоли', 4: 'Шестнадцатые', 6: 'Секстоли' }
    const ans = pick(set)
    const bpm = lv >= 3 ? rand(120, 150) : rand(70, 90)
    const render = async (d: number) => {
      const b = 60 / bpm
      const evs: Ev[] = []
      for (let beat = 0; beat < 8; beat++) {
        evs.push({ t: beat * b, kind: 'drum', drum: beat % 2 ? 'snare' : 'kick', vel: 0.8 })
        for (let k = 0; k < d; k++) evs.push({ t: beat * b + (k * b) / d + (lv === 5 && k % 2 ? b / d / 3 : 0), kind: 'drum', drum: 'rim', vel: k ? 0.4 : 0.7 })
      }
      return renderEvents(evs, 8 * b + 0.3)
    }
    const cache = new Map<number, AudioBuffer>()
    const get = async (d: number) => { if (!cache.has(d)) cache.set(d, await render(d)); return cache.get(d)! }
    await get(ans)
    return {
      kind: 'choice', prompt: 'Как делится доля?', hint: `${bpm} BPM · кик/снейр — четверти`, options: set.map(s => ({ id: String(s), label: L[s] })), answer: String(ans),
      play: async () => { stopAll(); playBuffer(await get(ans)) }, playOption: async id => { stopAll(); playBuffer(await get(Number(id))) }, explain: L[ans], cols: 2,
    }
  },
}

export const RHYTHM: Exercise[] = [tapRhythm, tapBeat, flow, meter, division]
