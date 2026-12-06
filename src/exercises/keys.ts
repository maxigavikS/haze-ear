// Раздел 3: клавиши, пиано-ролл FL, гриф. + «Повтори мелодию» (раздел слуха).
import { playNotes } from '../lib/audio/engine'
import { CHORDS, SCALES, WHITE_PCS, chordById, isBlack, noteName, pc, pcName } from '../lib/music'
import { pick, rand, shuffle, type Exercise, type Option } from './types'

const ALL12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

const findNote: Exercise = {
  id: 'find-note', section: 'keys', title: 'Найди ноту', short: 'Нажми нужную клавишу на пианино',
  levels: ['Белые клавиши', 'Все клавиши', 'С октавой, 2 октавы', 'С октавой, 3 октавы', 'На время'],
  make(lv) {
    const lo = lv >= 4 ? 48 : 60 - (lv >= 3 ? 12 : 0)
    const hi = lv >= 4 ? 83 : 71 + (lv >= 3 ? 12 : 12)
    let m = rand(lo, hi)
    while (lv === 1 && isBlack(m)) m = rand(lo, hi)
    const exact = lv >= 3
    return {
      kind: 'keys', layout: 'piano', lo, hi, mode: 'single', target: [m], pcsOnly: !exact,
      prompt: `Найди ${exact ? noteName(m) : pcName(m)}`,
      hint: exact ? 'Нужна именно эта октава' : 'В любой октаве',
      expLabel: exact ? noteName(m) : pcName(m),
    }
  },
}

const nameKey: Exercise = {
  id: 'name-key', section: 'keys', title: 'Как называется клавиша', short: 'Подсвечена клавиша — назови ноту',
  levels: ['Белые клавиши', 'Все клавиши', 'Все клавиши, 3 октавы', 'С номером октавы', 'С номером октавы, 4 октавы'],
  make(lv) {
    const lo = lv >= 5 ? 36 : lv >= 3 ? 48 : 60
    const hi = lv >= 5 ? 83 : lv >= 3 ? 83 : 71
    let m = rand(lo, hi)
    while (lv === 1 && isBlack(m)) m = rand(lo, hi)
    const withOct = lv >= 4
    let options: Option[]
    if (withOct) {
      const cand = shuffle([m, m + 12, m - 12, m + 1, m - 1, m + 2].filter(x => x >= lo && x <= hi)).slice(0, 3)
      if (!cand.includes(m)) cand[0] = m
      options = shuffle(cand).map(x => ({ id: String(x), label: noteName(x) }))
    } else options = (lv === 1 ? WHITE_PCS : ALL12).map(p => ({ id: String(p), label: pcName(p) }))
    return {
      kind: 'choice', prompt: 'Что это за нота?', hint: withOct ? 'С номером октавы' : undefined,
      visual: { type: 'piano', lo, hi, highlight: [m] }, options, answer: withOct ? String(m) : String(pc(m)),
      play: () => { playNotes([{ midi: m, t: 0, dur: 1 }]) },
      explain: noteName(m), cols: withOct ? 3 : lv === 1 ? 4 : 4,
    }
  },
}

const rollName: Exercise = {
  id: 'roll-name', section: 'keys', title: 'Пиано-ролл FL', short: 'Вертикальная клавиатура как в FL: назови ноту с октавой',
  levels: ['Белые, одна октава', 'Все ноты, одна октава', 'Две октавы', 'Три октавы', 'Пять октав'],
  make(lv) {
    const span = [12, 12, 24, 36, 60][lv - 1]
    const lo = 60 - Math.floor(span / 24) * 12
    const hi = lo + span - 1
    let m = rand(lo, hi)
    while (lv === 1 && isBlack(m)) m = rand(lo, hi)
    const cand = new Set<number>([m])
    const near = shuffle([m + 12, m - 12, m + 1, m - 1, m + 2, m - 2, m + 24])
    for (const x of near) { if (cand.size >= 4) break; cand.add(x) }
    return {
      kind: 'choice', prompt: 'Какая это нота?', hint: 'Нумерация октав как в FL Studio (C5 — средняя до) — можно поменять в настройках',
      visual: { type: 'roll', lo: Math.min(lo, m - 2), hi: Math.max(hi, m + 2), highlight: m },
      options: shuffle([...cand]).map(x => ({ id: String(x), label: noteName(x) })), answer: String(m),
      play: () => { playNotes([{ midi: m, t: 0, dur: 1 }]) }, explain: noteName(m), cols: 2,
    }
  },
}

const buildChord: Exercise = {
  id: 'build-chord', section: 'keys', title: 'Построй аккорд', short: 'Нажми все ноты аккорда',
  levels: ['Мажор / минор от белых', 'Мажор / минор от любой', '+ dim, aug, sus', '+ септаккорды', '+ add9, m7♭5'],
  make(lv) {
    const sets = [['maj', 'min'], ['maj', 'min'], ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'], ['maj7', 'm7', '7', 'min', 'maj'], ['add9', 'madd9', 'm7b5', 'm7', 'maj7', '7']]
    const c = chordById(pick(sets[lv - 1]))
    const rootPc = lv === 1 ? pick(WHITE_PCS) : rand(0, 11)
    const root = 60 + rootPc
    const target = c.st.map(s => root + s)
    return {
      kind: 'keys', layout: 'piano', lo: 48, hi: 83, mode: 'set', target, pcsOnly: true,
      prompt: `Построй ${pcName(rootPc)}${c.suffix}`, hint: `${c.name} · любое обращение и октава`,
      expLabel: target.map(m => pcName(m)).join(' – '),
      play: () => { playNotes(target.map(m => ({ midi: m, t: 0, dur: 1.5, vel: 0.55 }))) },
    }
  },
}

const buildScale: Exercise = {
  id: 'build-scale', section: 'keys', title: 'Найди ноты лада', short: 'Отметь все ноты гаммы',
  levels: ['До мажор, Ля минор, Соль мажор', 'Мажор и минор от любой', '+ пентатоники', '+ гармонический минор', '+ дорийский, фригийский'],
  make(lv) {
    let scale = SCALES[0]
    let rootPc = 0
    if (lv === 1) { const o = pick([[0, 0], [1, 9], [0, 7], [1, 4]]); scale = SCALES[o[0]]; rootPc = o[1] }
    else {
      const ids = [['major', 'minor'], ['major', 'minor', 'pentaMin', 'pentaMaj'], ['major', 'minor', 'pentaMin', 'harm'], ['minor', 'harm', 'dorian', 'phrygian', 'pentaMin']][lv - 2]
      const sid = pick(ids)
      scale = SCALES.find(s => s.id === sid)!
      rootPc = rand(0, 11)
    }
    const target = scale.st.map(s => 60 + rootPc + s)
    return {
      kind: 'keys', layout: 'piano', lo: 60, hi: 83, mode: 'set', target, pcsOnly: true,
      prompt: `${pcName(rootPc)} ${scale.name}`, hint: 'Отметь все ноты лада и нажми «Проверить»',
      expLabel: target.map(m => pcName(m)).join(' '),
      play: () => { playNotes([...target, 72 + rootPc].map((m, i) => ({ midi: m, t: i * 0.3, dur: 0.35 }))) },
    }
  },
}

const STRINGS = [64, 59, 55, 50, 45, 40] // 1-я (тонкая) … 6-я
const fret: Exercise = {
  id: 'fret', section: 'keys', title: 'Ноты на грифе', short: 'Какая нота на подсвеченном ладу',
  levels: ['6-я и 5-я струны, лады 0–5', 'Все струны, лады 0–5', 'Лады 0–7', 'Лады 0–12', 'Лады 0–15'],
  make(lv) {
    const maxF = [5, 5, 7, 12, 15][lv - 1]
    const s = lv === 1 ? pick([4, 5]) : rand(0, 5)
    const f = rand(0, maxF)
    const m = STRINGS[s] + f
    const pcs = lv === 1 && !isBlack(m) ? WHITE_PCS : ALL12
    return {
      kind: 'choice', prompt: 'Какая это нота?', hint: `${s + 1}-я струна, ${f} лад`,
      visual: { type: 'fret', string: s, fret: f, frets: Math.max(12, maxF) },
      options: pcs.map(p => ({ id: String(p), label: pcName(p) })), answer: String(pc(m)),
      play: () => { playNotes([{ midi: m, t: 0, dur: 1.2, inst: 'guitar' }]) }, explain: `${noteName(m)} (${s + 1}-я струна, ${f} лад)`,
      cols: 4,
    }
  },
}

const melody: Exercise = {
  id: 'melody', section: 'ear', title: 'Повтори мелодию', short: 'Услышь короткую фразу и сыграй её на клавишах',
  levels: ['3 ноты, первая подсказана', '4 ноты, первая подсказана', '5 нот, первая подсказана', '5 нот, минор', '6 нот, хроматика'],
  make(lv) {
    const n = [3, 4, 5, 5, 6][lv - 1]
    const scale = lv === 4 ? SCALES[1].st : lv === 5 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : SCALES[0].st
    const rootPc = lv <= 2 ? 0 : rand(0, 11)
    const root = 60 + rootPc
    const notes: number[] = []
    let idx = rand(0, Math.min(4, scale.length - 1))
    for (let i = 0; i < n; i++) {
      const step = lv <= 2 ? pick([-1, 1, 1, -2, 2]) : pick([-2, -1, 1, 2, 3, -3])
      if (i) idx = Math.max(0, Math.min(scale.length + 2, idx + step))
      const oct = Math.floor(idx / scale.length)
      notes.push(root + scale[idx % scale.length] + 12 * oct)
    }
    const lo = 12 * Math.floor((Math.min(...notes) - 2) / 12)
    const hi = Math.max(lo + 23, Math.max(...notes) + 2)
    return {
      kind: 'keys', layout: 'piano', lo, hi, mode: 'sequence', target: notes, pcsOnly: false,
      prompt: 'Сыграй, что услышал', hint: `${n} нот${n < 5 ? 'ы' : ''} · первая подсвечена`, given: [notes[0]],
      expLabel: notes.map(m => noteName(m)).join(' '),
      play: () => { playNotes(notes.map((m, i) => ({ midi: m, t: i * 0.45, dur: 0.42 }))) },
    }
  },
}

export const KEYS: Exercise[] = [findNote, nameKey, rollName, buildChord, buildScale, fret]
export const MELODY = melody
export { CHORDS }
