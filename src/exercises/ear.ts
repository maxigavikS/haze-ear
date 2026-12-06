// Раздел 1: слух — ноты и гармония.
import { playNotes, type NoteEv } from '../lib/audio/engine'
import {
  CHORDS, INTERVALS, PROGRESSIONS, SCALES, WHITE_PCS, diatonicTriad, intervalName, noteName, pc, pcName,
  progressionLetters, voiceNear, chordById,
} from '../lib/music'
import { pick, rand, shuffle, type Exercise, type Option } from './types'

const pcOptions = (pcs: number[]): Option[] => pcs.map(p => ({ id: String(p), label: pcName(p) }))
const ALL12 = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

const noteRef: Exercise = {
  id: 'note-ref',
  section: 'ear',
  title: 'Угадай ноту',
  short: 'Звучит эталон, потом нота — назови её',
  levels: ['Эталон «До», белые клавиши', 'Эталон «До», все 12 нот', 'Эталон «Ля», две октавы', 'Случайный эталон', 'Случайный эталон, три октавы'],
  make(lv) {
    const pcs = lv === 1 ? WHITE_PCS : ALL12
    const span = lv >= 5 ? 36 : lv >= 3 ? 24 : 12
    const base = 60 - (span > 12 ? 12 : 0)
    const target = base + rand(0, span - 1)
    const tp = pc(target)
    if (!pcs.includes(tp)) return noteRef.make(lv)
    const refPc = lv <= 2 ? 0 : lv === 3 ? 9 : rand(0, 11)
    const ref = 60 + refPc
    const play = (m: number) => playNotes([{ midi: ref, t: 0, dur: 0.9 }, { midi: m, t: 1.3, dur: 1.1 }])
    return {
      kind: 'choice',
      prompt: 'Какая нота прозвучала второй?',
      hint: `Эталон — ${pcName(refPc)}`,
      options: pcOptions(pcs),
      answer: String(tp),
      play: () => { play(target) },
      playOption: id => { play(target - tp + Number(id)) },
      explain: `Это ${noteName(target)}`,
      cols: pcs.length > 7 ? 4 : 3,
    }
  },
}

const noteAbs: Exercise = {
  id: 'note-abs',
  section: 'ear',
  title: 'Абсолютный слух',
  short: 'Нота без эталона — тренировка памяти на высоту',
  levels: ['Выбор из До, Ми, Соль', 'Белые клавиши, одна октава', 'Белые клавиши, две октавы', 'Все 12 нот', 'Все 12 нот, три октавы'],
  make(lv) {
    const pcs = lv === 1 ? [0, 4, 7] : lv <= 3 ? WHITE_PCS : ALL12
    const span = lv >= 5 ? 3 : lv >= 3 ? 2 : 1
    const tp = pick(pcs)
    const oct = rand(0, span - 1) - (span > 1 ? 1 : 0)
    const target = 60 + tp + 12 * oct
    return {
      kind: 'choice',
      prompt: 'Что это за нота?',
      hint: 'Без эталона — просто вспоминай звучание',
      options: pcOptions(pcs),
      answer: String(tp),
      play: () => { playNotes([{ midi: target, t: 0, dur: 1.3 }]) },
      playOption: id => { playNotes([{ midi: target - tp + Number(id), t: 0, dur: 1.3 }]) },
      explain: `Это ${noteName(target)}`,
      cols: pcs.length > 7 ? 4 : 3,
    }
  },
}

const intervals: Exercise = {
  id: 'intervals',
  section: 'ear',
  title: 'Интервалы',
  short: 'Какой интервал прозвучал: вверх, вниз, вместе',
  levels: ['Терции, кварта, квинта, октава — вверх', '+ секунды и сексты', 'Все интервалы вверх', 'Вверх и вниз', 'Вверх, вниз и одновременно'],
  make(lv) {
    const sets = [[3, 4, 5, 7, 12], [1, 2, 3, 4, 5, 7, 8, 9, 12], INTERVALS.slice(1).map(i => i.st), INTERVALS.slice(1).map(i => i.st), INTERVALS.slice(1).map(i => i.st)]
    const set = sets[lv - 1]
    const st = pick(set)
    const dir = lv <= 3 ? 'up' : lv === 4 ? pick(['up', 'down']) : pick(['up', 'down', 'harm'])
    const root = rand(55, 67)
    const seq = (s: number): NoteEv[] => {
      if (dir === 'harm') return [{ midi: root, t: 0, dur: 1.6 }, { midi: root + s, t: 0, dur: 1.6 }]
      if (dir === 'down') return [{ midi: root + 12, t: 0, dur: 0.9 }, { midi: root + 12 - s, t: 1.0, dur: 1.1 }]
      return [{ midi: root, t: 0, dur: 0.9 }, { midi: root + s, t: 1.0, dur: 1.1 }]
    }
    const dirName = dir === 'up' ? 'вверх' : dir === 'down' ? 'вниз' : 'одновременно'
    return {
      kind: 'choice',
      prompt: 'Какой интервал?',
      hint: dirName[0].toUpperCase() + dirName.slice(1),
      options: set.map(s => ({ id: String(s), label: intervalName(s) })),
      answer: String(st),
      play: () => { playNotes(seq(st)) },
      playOption: id => { playNotes(seq(Number(id))) },
      explain: `Это ${intervalName(st).toLowerCase()}`,
      cols: 2,
    }
  },
}

const degrees: Exercise = {
  id: 'degrees',
  section: 'ear',
  title: 'Ступени',
  short: 'Задана тональность — какая ступень прозвучала',
  levels: ['Мажор: 1, 3, 5', 'Мажор: все 7 ступеней', 'Минор: все 7 ступеней', 'Мажор и минор вперемешку', 'Нота в другой октаве'],
  make(lv) {
    const minor = lv === 3 || (lv >= 4 && Math.random() < 0.5)
    const scale = minor ? SCALES[1].st : SCALES[0].st
    const root = rand(55, 62)
    const allowed = lv === 1 ? [0, 2, 4] : [0, 1, 2, 3, 4, 5, 6]
    const deg = pick(allowed)
    const oct = lv === 5 ? pick([-12, 0, 12]) : 0
    const cadence = (): NoteEv[] => {
      const evs: NoteEv[] = []
      const degs = [0, 3, 4, 0]
      degs.forEach((d, i) => {
        let tri = voiceNear(diatonicTriad(root, scale, d), root + 4)
        if (minor && d === 4) tri = voiceNear([root + 7, root + 11, root + 14], root + 4) // гармонический V
        tri.forEach(m => evs.push({ midi: m, t: i * 0.75, dur: 0.7, vel: 0.5 }))
        evs.push({ midi: root - 12 + scale[d], t: i * 0.75, dur: 0.7, vel: 0.5 })
      })
      return evs
    }
    const note = (d: number) => root + scale[d] + oct
    const play = (d: number) => playNotes([...cadence(), { midi: note(d), t: 3.6, dur: 1.2, vel: 0.9 }])
    const keyName = `${pcName(root)} ${minor ? 'минор' : 'мажор'}`
    return {
      kind: 'choice',
      prompt: 'Какая ступень?',
      hint: `Тональность: ${keyName}. Сначала каденция, потом нота`,
      options: allowed.map(d => ({ id: String(d), label: `${d + 1}`, sub: pcName(root + scale[d]) })),
      answer: String(deg),
      play: () => { play(deg) },
      playOption: id => { play(Number(id)) },
      explain: `${deg + 1}-я ступень — ${pcName(root + scale[deg])}`,
      cols: allowed.length > 4 ? 4 : 3,
    }
  },
}

const chords: Exercise = {
  id: 'chords',
  section: 'ear',
  title: 'Аккорды',
  short: 'Мажор, минор, уменьшённый, септаккорды, sus, add9',
  levels: ['Мажор / минор', '+ уменьшённый, увеличенный', '+ sus2, sus4', '+ maj7, m7, 7', '+ m7♭5, add9, m(add9)'],
  make(lv) {
    const sets = [['maj', 'min'], ['maj', 'min', 'dim', 'aug'], ['maj', 'min', 'dim', 'aug', 'sus2', 'sus4'], ['maj', 'min', 'sus4', 'maj7', 'm7', '7'], ['maj7', 'm7', '7', 'm7b5', 'add9', 'madd9', 'sus2', 'dim']]
    const set = sets[lv - 1]
    const id = pick(set)
    const root = rand(50, 62)
    const play = (cid: string) => {
      const st = chordById(cid).st
      const evs: NoteEv[] = st.map(s => ({ midi: root + s, t: 0, dur: 1.6, vel: 0.55 }))
      if (lv <= 3) st.forEach((s, i) => evs.push({ midi: root + s, t: 1.9 + i * 0.32, dur: 0.6, vel: 0.65 }))
      playNotes(evs)
    }
    return {
      kind: 'choice',
      prompt: 'Какой аккорд?',
      hint: lv <= 3 ? 'Сначала вместе, потом по нотам' : 'Только вместе',
      options: set.map(c => ({ id: c, label: chordById(c).name })),
      answer: id,
      play: () => play(id),
      playOption: c => play(c),
      explain: `${pcName(root)}${chordById(id).suffix} — ${chordById(id).name.toLowerCase()}`,
      cols: 2,
    }
  },
}

const progressions: Exercise = {
  id: 'progressions',
  section: 'ear',
  title: 'Прогрессии',
  short: 'Какая из прогрессий прозвучала (эмо / трэп)',
  levels: ['3 варианта, минор', '4 варианта, минор', '4 варианта, минор и мажор', '5 вариантов', '6 вариантов, без баса'],
  make(lv) {
    const n = [3, 4, 4, 5, 6][lv - 1]
    const pool = lv <= 2 ? PROGRESSIONS.filter(p => p.mode === 'minor') : PROGRESSIONS
    const opts = shuffle(pool).slice(0, n)
    const ans = pick(opts)
    const root = rand(55, 62)
    const play = (pid: string) => {
      const p = PROGRESSIONS.find(x => x.id === pid)!
      const scale = p.mode === 'minor' ? SCALES[1].st : SCALES[0].st
      const evs: NoteEv[] = []
      p.degrees.forEach((d, i) => {
        const tri = voiceNear(diatonicTriad(root, scale, d), root + 5)
        tri.forEach(m => evs.push({ midi: m, t: i * 1.05, dur: 1, vel: 0.5 }))
        if (lv < 5) evs.push({ midi: root - 12 + scale[d] - (scale[d] > 6 ? 12 : 0), t: i * 1.05, dur: 1, vel: 0.6 })
      })
      playNotes(evs)
    }
    return {
      kind: 'choice',
      prompt: 'Какая прогрессия?',
      hint: 'Четыре аккорда',
      options: opts.map(p => ({ id: p.id, label: p.label, sub: progressionLetters(p, root) })),
      answer: ans.id,
      play: () => play(ans.id),
      playOption: id => play(id),
      explain: `${ans.label}: ${progressionLetters(ans, root)}`,
      cols: 1,
    }
  },
}

const pitchCompare: Exercise = {
  id: 'pitch-compare',
  section: 'ear',
  title: 'Выше или ниже',
  short: 'Вторая нота выше или ниже первой',
  levels: ['Разница 100 центов', '50 центов', '25 центов', '12 центов', '6 центов'],
  make(lv) {
    const cents = [100, 50, 25, 12, 6][lv - 1]
    const up = Math.random() < 0.5
    const m = rand(57, 72)
    const play = (u: boolean) => playNotes([{ midi: m, t: 0, dur: 0.8 }, { midi: m, t: 1.0, dur: 0.8, cents: u ? cents : -cents }])
    return {
      kind: 'choice',
      prompt: 'Вторая нота…',
      hint: `Разница — ${cents} центов`,
      options: [{ id: 'up', label: 'Выше' }, { id: 'down', label: 'Ниже' }],
      answer: up ? 'up' : 'down',
      play: () => { play(up) },
      playOption: id => { play(id === 'up') },
      explain: `Вторая нота ${up ? 'выше' : 'ниже'} на ${cents}¢`,
      cols: 2,
    }
  },
}

const tuning: Exercise = {
  id: 'tuning',
  section: 'ear',
  title: 'Настроено или расстроено',
  short: 'Нота ровно или ушла вверх/вниз на сколько-то центов',
  levels: ['±50 центов', '±30 центов', '±20 центов', '±12 центов', 'Угадай, на сколько'],
  make(lv) {
    const m = rand(57, 69)
    if (lv === 5) {
      const vals = [-40, -20, -10, 0, 10, 20, 40]
      const v = pick(vals)
      const play = (c: number) => playNotes([{ midi: m, t: 0, dur: 1 }, { midi: m, t: 1.2, dur: 1, cents: c }, { midi: m, t: 2.5, dur: 1.4 }, { midi: m, t: 2.5, dur: 1.4, cents: c }])
      return {
        kind: 'choice', prompt: 'На сколько расстроена вторая нота?', hint: 'Потом обе вместе — слушай биения',
        options: vals.map(x => ({ id: String(x), label: x === 0 ? 'Ровно' : `${x > 0 ? '+' : '−'}${Math.abs(x)}¢` })),
        answer: String(v), play: () => { play(v) }, playOption: id => { play(Number(id)) },
        explain: v === 0 ? 'Настроено ровно' : `${v > 0 ? 'Выше' : 'Ниже'} на ${Math.abs(v)} центов`, cols: 4,
      }
    }
    const c = [50, 30, 20, 12][lv - 1]
    const v = pick([0, c, -c])
    const play = (x: number) => playNotes([{ midi: m, t: 0, dur: 1 }, { midi: m, t: 1.2, dur: 1, cents: x }, { midi: m, t: 2.5, dur: 1.4 }, { midi: m, t: 2.5, dur: 1.4, cents: x }])
    return {
      kind: 'choice', prompt: 'Вторая нота настроена?', hint: 'Потом обе вместе — слушай биения',
      options: [{ id: String(-c), label: 'Ниже' }, { id: '0', label: 'Ровно' }, { id: String(c), label: 'Выше' }],
      answer: String(v), play: () => { play(v) }, playOption: id => { play(Number(id)) },
      explain: v === 0 ? 'Настроено ровно' : `${v > 0 ? 'Выше' : 'Ниже'} на ${c} центов`, cols: 3,
    }
  },
}

export const EAR: Exercise[] = [noteRef, noteAbs, intervals, degrees, chords, progressions, pitchCompare, tuning]
export { CHORDS }
