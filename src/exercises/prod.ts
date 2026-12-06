// Раздел 2: продакшн и сведение. Всё обрабатывается в реальном времени через Web Audio (офлайн-рендер + воспроизведение).
import { playBuffer, stopAll } from '../lib/audio/engine'
import {
  getLoop, processBuffer, renderEvents, drumEvents, hatEvents, hasUserLoop, LOOP_NAMES,
  type Ev, type FxSpec, type LoopKind,
} from '../lib/audio/render'
import { pcName } from '../lib/music'
import { pick, rand, shuffle, type ChoiceTask, type Exercise, type Option } from './types'

const fmtHz = (f: number) => (f >= 1000 ? `${+(f / 1000).toFixed(1)} кГц` : `${f} Гц`)

async function source(kinds: LoopKind[]): Promise<{ buf: AudioBuffer; name: string }> {
  const k = hasUserLoop() && Math.random() < 0.5 ? 'user' : pick(kinds)
  return { buf: await getLoop(k), name: LOOP_NAMES[k] }
}

const play = (b: AudioBuffer) => { stopAll(); playBuffer(b) }

/** Общая схема: вариант → цепочка эффектов. Рендерим всё заранее, чтобы ответы можно было сравнить. */
async function fxChoice(opts: {
  prompt: string; hint?: string; options: Option[]; answer: string; dry: AudioBuffer
  chain: (id: string) => FxSpec[]; extra?: number; match?: boolean; ab?: boolean; explain: string; cols?: number
}): Promise<ChoiceTask> {
  const rendered = new Map<string, AudioBuffer>()
  const get = async (id: string) => {
    if (!rendered.has(id)) rendered.set(id, await processBuffer(opts.dry, opts.chain(id), opts.extra ?? 0, opts.match ? opts.dry : undefined))
    return rendered.get(id)!
  }
  await get(opts.answer)
  return {
    kind: 'choice',
    prompt: opts.prompt,
    hint: opts.hint,
    options: opts.options,
    answer: opts.answer,
    play: async () => play(await get(opts.answer)),
    playOption: async id => play(await get(id)),
    ab: opts.ab ? { a: () => play(opts.dry), b: async () => play(await get(opts.answer)), aLabel: 'Оригинал', bLabel: 'С обработкой' } : undefined,
    explain: opts.explain,
    cols: opts.cols ?? 2,
  }
}

const eq: Exercise = {
  id: 'eq', section: 'prod', title: 'Какая частота', short: 'Какая полоса поднята или подрезана эквалайзером', headphones: true,
  levels: ['4 полосы, подъём +12 дБ', '6 полос, +9 дБ', '8 полос, +9 дБ', '8 полос, вырез −12 дБ', '8 полос, ±6 дБ'],
  async make(lv) {
    const bands = lv === 1 ? [100, 500, 2000, 8000] : lv === 2 ? [80, 250, 700, 2000, 5000, 10000] : [63, 125, 250, 500, 1000, 2000, 4000, 8000]
    const boost = lv === 5 ? pick([true, false]) : lv !== 4
    const gain = [12, 9, 9, -12, 6][lv - 1] * (boost ? 1 : lv === 5 ? -1 : 1)
    const f = pick(bands)
    const src = await source(lv === 1 ? ['pink', 'beat'] : ['beat', 'drums', 'vox', 'pink', 'guitar'])
    return fxChoice({
      prompt: gain > 0 ? 'Какая частота поднята?' : 'Какая частота подрезана?',
      hint: `${src.name} · ${gain > 0 ? '+' : '−'}${Math.abs(gain)} дБ · сравни с оригиналом`,
      options: bands.map(b => ({ id: String(b), label: fmtHz(b) })),
      answer: String(f), dry: src.buf, ab: true, cols: bands.length > 4 ? 4 : 2,
      chain: id => [{ type: 'eq', freq: Number(id), gain, q: 1.4 }],
      explain: `${gain > 0 ? 'Подъём' : 'Вырез'} на ${fmtHz(f)}`,
    })
  },
}

const filter: Exercise = {
  id: 'filter', section: 'prod', title: 'Где фильтр', short: 'Low cut или high cut и примерно на какой частоте', headphones: true,
  levels: ['Low cut или high cut', 'Low cut: 3 частоты', 'High cut: 3 частоты', 'Тип + частота, 6 вариантов', '10 вариантов'],
  async make(lv) {
    let opts: { id: string; t: 'hp' | 'lp'; f: number }[]
    const mk = (t: 'hp' | 'lp', f: number) => ({ id: `${t}-${f}`, t, f })
    if (lv === 1) opts = [mk('hp', 500), mk('lp', 1500)]
    else if (lv === 2) opts = [mk('hp', 100), mk('hp', 300), mk('hp', 900)]
    else if (lv === 3) opts = [mk('lp', 1000), mk('lp', 3000), mk('lp', 8000)]
    else if (lv === 4) opts = [mk('hp', 100), mk('hp', 300), mk('hp', 900), mk('lp', 1000), mk('lp', 3000), mk('lp', 8000)]
    else opts = [80, 160, 320, 640, 1200].map(f => mk('hp', f)).concat([1200, 2500, 5000, 8000, 12000].map(f => mk('lp', f)))
    const ans = pick(opts)
    const src = await source(['beat', 'drums', 'guitar'])
    return fxChoice({
      prompt: 'Что за фильтр стоит?', hint: `${src.name} · сравни с оригиналом`,
      options: opts.map(o => ({ id: o.id, label: lv === 1 ? (o.t === 'hp' ? 'Low cut (срезан низ)' : 'High cut (срезан верх)') : `${o.t === 'hp' ? 'Low cut' : 'High cut'} ${fmtHz(o.f)}` })),
      answer: ans.id, dry: src.buf, ab: true, cols: lv === 1 ? 1 : 2,
      chain: id => { const o = opts.find(x => x.id === id)!; return [{ type: o.t, freq: o.f }] },
      explain: `${ans.t === 'hp' ? 'Low cut' : 'High cut'} около ${fmtHz(ans.f)}`,
    })
  },
}

const DELAYS: { id: string; label: string; beats: number }[] = [
  { id: '1/4', label: '1/4', beats: 1 }, { id: '1/8', label: '1/8', beats: 0.5 }, { id: '1/16', label: '1/16', beats: 0.25 },
  { id: '1/8.', label: '1/8 с точкой', beats: 0.75 }, { id: '1/4.', label: '1/4 с точкой', beats: 1.5 }, { id: '1/8T', label: '1/8 триоль', beats: 1 / 3 },
  { id: '1/16.', label: '1/16 с точкой', beats: 0.375 },
]
const delay: Exercise = {
  id: 'delay', section: 'prod', title: 'Время дилея', short: '1/4, 1/8, 1/16, с точкой, триоль',
  levels: ['1/4 или 1/8', '+ 1/16', '+ 1/8 с точкой', '+ 1/4 с точкой', '+ триоль и 1/16 с точкой'],
  async make(lv) {
    const set = DELAYS.slice(0, [2, 3, 4, 5, 7][lv - 1])
    const ans = pick(set)
    const bpm = rand(80, 100)
    const b = 60 / bpm
    const evs: Ev[] = []
    for (let bar = 0; bar < 2; bar++) for (let i = 0; i < 4; i++) evs.push({ t: (bar * 4 + i) * b, kind: 'drum', drum: 'click', vel: i ? 0.25 : 0.4 })
    const pluck: Ev[] = [{ t: 0, kind: 'note', midi: 69, dur: 0.18, inst: 'guitar', vel: 0.9 }, { t: 4 * b, kind: 'note', midi: 72, dur: 0.18, inst: 'guitar', vel: 0.9 }]
    const dry = await renderEvents(pluck, 8 * b + 0.5)
    const clicks = await renderEvents(evs, 8 * b + 0.5)
    const rendered = new Map<string, AudioBuffer>()
    const get = async (id: string) => {
      if (!rendered.has(id)) {
        const d = DELAYS.find(x => x.id === id)!
        const wet = await processBuffer(dry, [{ type: 'delay', time: d.beats * b, fb: 0.5, mix: 0.75 }])
        // смешиваем с метрономом
        const mix = new AudioBuffer({ numberOfChannels: 2, length: wet.length, sampleRate: wet.sampleRate })
        for (let ch = 0; ch < 2; ch++) {
          const o = mix.getChannelData(ch), w = wet.getChannelData(ch), c = clicks.getChannelData(ch)
          for (let i = 0; i < o.length; i++) o[i] = w[i] + (c[i] ?? 0)
        }
        rendered.set(id, mix)
      }
      return rendered.get(id)!
    }
    await get(ans.id)
    return {
      kind: 'choice', prompt: 'Какое время дилея?', hint: `${bpm} BPM · щелчки метронома — четверти`,
      options: set.map(d => ({ id: d.id, label: d.label })), answer: ans.id,
      play: async () => play(await get(ans.id)), playOption: async id => play(await get(id)),
      explain: `Дилей ${ans.label} — ${Math.round(ans.beats * b * 1000)} мс при ${bpm} BPM`, cols: 2,
    }
  },
}

const reverb: Exercise = {
  id: 'reverb', section: 'prod', title: 'Ревер', short: 'Маленький / средний / большой, короткий / длинный хвост', headphones: true,
  levels: ['Короткий или длинный хвост', 'Размер: маленький / средний / большой', 'Хвост: короткий / средний / длинный', 'Размер × хвост, 4 варианта', '6 вариантов'],
  async make(lv) {
    type O = { id: string; label: string; size: 0 | 1 | 2; tail: number }
    const S = ['Маленький', 'Средний', 'Большой']
    let opts: O[]
    if (lv === 1) opts = [{ id: 's', label: 'Короткий хвост', size: 1, tail: 0.5 }, { id: 'l', label: 'Длинный хвост', size: 1, tail: 3 }]
    else if (lv === 2) opts = [0, 1, 2].map(s => ({ id: `z${s}`, label: S[s], size: s as 0 | 1 | 2, tail: [0.5, 1.1, 2.2][s] }))
    else if (lv === 3) opts = [0.4, 1.2, 3.2].map((t, i) => ({ id: `t${i}`, label: ['Короткий', 'Средний', 'Длинный'][i] + ' хвост', size: 1, tail: t }))
    else {
      const sizes: (0 | 1 | 2)[] = lv === 4 ? [0, 2] : [0, 1, 2]
      opts = sizes.flatMap(s => [{ id: `${s}-s`, label: `${S[s]}, короткий`, size: s, tail: 0.6 }, { id: `${s}-l`, label: `${S[s]}, длинный`, size: s, tail: 2.8 }])
    }
    const ans = pick(opts)
    const b = 60 / 80
    const evs: Ev[] = [
      { t: 0, kind: 'drum', drum: 'snare' }, { t: 1.5 * b, kind: 'drum', drum: 'rim' },
      { t: 2 * b, kind: 'vox', midi: 64, dur: 0.6, vowel: 0 }, { t: 4 * b, kind: 'drum', drum: 'clap' },
    ]
    const dry = await renderEvents(evs, 5 * b)
    return fxChoice({
      prompt: 'Какой ревер?', hint: 'Слушай хвост после ударов', options: opts.map(o => ({ id: o.id, label: o.label })),
      answer: ans.id, dry, extra: 3.5, cols: opts.length > 3 ? 2 : 1,
      chain: id => { const o = opts.find(x => x.id === id)!; return [{ type: 'reverb', size: o.size, tail: o.tail, mix: 0.55 }] },
      explain: ans.label,
    })
  },
}

const comp: Exercise = {
  id: 'comp', section: 'prod', title: 'Компрессия', short: 'Есть ли компрессия: нет / слабая / сильная', headphones: true,
  levels: ['Нет или сильная (барабаны)', 'Нет / слабая / сильная (барабаны)', 'Три варианта, бит', 'Три варианта, вокал', 'Три варианта, любой луп'],
  async make(lv) {
    const opts = lv === 1 ? [0, 2] : [0, 1, 2]
    const ans = pick(opts) as 0 | 1 | 2
    const kinds: LoopKind[][] = [['drums'], ['drums'], ['beat'], ['vox'], ['drums', 'beat', 'vox', 'guitar']]
    const src = await source(kinds[lv - 1])
    const L = ['Без компрессии', 'Слабая', 'Сильная']
    return fxChoice({
      prompt: 'Сколько компрессии?', hint: `${src.name} · громкость выровнена, слушай атаку и «дыхание»`,
      options: opts.map(o => ({ id: String(o), label: L[o] })), answer: String(ans), dry: src.buf, match: true, ab: true,
      chain: id => [{ type: 'comp', amount: Number(id) as 0 | 1 | 2 }],
      explain: L[ans], cols: opts.length,
    })
  },
}

const sat: Exercise = {
  id: 'sat', section: 'prod', title: 'Сатурация', short: 'Сколько сатурации / дисторшна',
  levels: ['Нет или много', 'Нет / средне / много', 'Нет / чуть-чуть / средне / много', 'То же, на басу и вокале', 'То же, любой луп'],
  async make(lv) {
    const D = [1, 2.2, 6, 22]
    const L = ['Чисто', 'Чуть-чуть', 'Средне', 'Много']
    const opts = lv === 1 ? [0, 3] : lv === 2 ? [0, 2, 3] : [0, 1, 2, 3]
    const ans = pick(opts)
    const src = await source(lv <= 3 ? ['keys', 'guitar'] : lv === 4 ? ['vox', 'beat'] : ['keys', 'guitar', 'vox', 'beat', 'drums'])
    return fxChoice({
      prompt: 'Сколько сатурации?', hint: `${src.name} · громкость выровнена`,
      options: opts.map(o => ({ id: String(o), label: L[o] })), answer: String(ans), dry: src.buf, match: true, ab: true,
      chain: id => [{ type: 'sat', drive: D[Number(id)] }], explain: L[ans], cols: 2,
    })
  },
}

const pan: Exercise = {
  id: 'pan', section: 'prod', title: 'Панорама', short: 'Где звук: слева, по центру, справа', headphones: true,
  levels: ['L / C / R', '5 позиций', '7 позиций', '9 позиций', '9 позиций, бит'],
  async make(lv) {
    const sets = [[-1, 0, 1], [-1, -0.5, 0, 0.5, 1], [-1, -0.5, -0.25, 0, 0.25, 0.5, 1], [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1], [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]]
    const set = sets[lv - 1]
    const p = pick(set)
    const src = await source(lv === 5 ? ['beat', 'drums'] : ['vox', 'guitar', 'keys'])
    const lab = (x: number) => (x === 0 ? 'C' : `${x < 0 ? 'L' : 'R'}${Math.round(Math.abs(x) * 100)}`)
    return fxChoice({
      prompt: 'Где звук в панораме?', hint: 'Нужны наушники', options: set.map(x => ({ id: String(x), label: lab(x) })),
      answer: String(p), dry: src.buf, chain: id => [{ type: 'pan', pan: Number(id) }], explain: `Панорама ${lab(p)}`,
      cols: set.length > 5 ? 3 : set.length,
    })
  },
}

const loud: Exercise = {
  id: 'loudness', section: 'prod', title: 'Громче или тише', short: 'Насколько B громче или тише A (дБ)',
  levels: ['±6 дБ', '±3 и ±6 дБ', '±1, ±3, ±6 дБ', '±1, ±2, ±3 дБ', '±0.5, ±1, ±2 дБ'],
  async make(lv) {
    const sets = [[-6, 0, 6], [-6, -3, 0, 3, 6], [-6, -3, -1, 0, 1, 3, 6], [-3, -2, -1, 0, 1, 2, 3], [-2, -1, -0.5, 0, 0.5, 1, 2]]
    const set = sets[lv - 1]
    const db = pick(set)
    const src = await source(['beat', 'vox', 'drums', 'guitar', 'pink'])
    const seq = async (d: number) => {
      const half = await processBuffer(src.buf, [{ type: 'gain', db: -3 }])
      const b = await processBuffer(src.buf, [{ type: 'gain', db: -3 + d }])
      stopAll()
      const a = playBuffer(half)
      playBuffer(b, a.duration + 0.45)
    }
    const lab = (x: number) => (x === 0 ? 'Одинаково' : `${x > 0 ? '+' : '−'}${Math.abs(x)} дБ`)
    return {
      kind: 'choice', prompt: 'Насколько B отличается от A?', hint: `Сначала A, потом B · ${src.name}`,
      options: set.map(x => ({ id: String(x), label: lab(x) })), answer: String(db),
      play: () => seq(db), playOption: id => seq(Number(id)), explain: `B ${db === 0 ? 'такой же громкости' : `${db > 0 ? 'громче' : 'тише'} на ${Math.abs(db)} дБ`}`,
      cols: set.length > 5 ? 4 : 3,
    }
  },
}

const width: Exercise = {
  id: 'width', section: 'prod', title: 'Стерео или моно', short: 'Ширина стереобазы', headphones: true,
  levels: ['Моно или стерео', 'Моно / узко / стерео', 'Моно / узко / стерео / широко', 'То же, на барабанах', 'Пять степеней'],
  async make(lv) {
    const W = [{ id: '0', label: 'Моно', w: 0 }, { id: '0.4', label: 'Узко', w: 0.4 }, { id: '1', label: 'Стерео', w: 1 }, { id: '1.8', label: 'Широко', w: 1.8 }, { id: '0.7', label: 'Чуть уже', w: 0.7 }]
    const sets = [[0, 2], [0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 4, 2, 3]]
    const set = sets[lv - 1].map(i => W[i])
    const ans = pick(set)
    const src = await getLoop(lv === 4 ? 'drums' : 'beat')
    return fxChoice({
      prompt: 'Какая ширина стерео?', hint: 'Нужны наушники', options: set.map(o => ({ id: o.id, label: o.label })),
      answer: ans.id, dry: src, chain: id => [{ type: 'width', w: Number(id) }], explain: ans.label, cols: 2,
    })
  },
}

const bpmEx: Exercise = {
  id: 'bpm', section: 'prod', title: 'Угадай BPM', short: 'Темп бита, как в FL Studio',
  levels: ['Шаг 30 BPM', 'Шаг 20 BPM', 'Шаг 10 BPM', 'Шаг 6 BPM', 'Шаг 4 BPM'],
  async make(lv) {
    const step = [30, 20, 10, 6, 4][lv - 1]
    const n = 4
    const base = rand(120, 165 - step * (n - 1))
    const vals = Array.from({ length: n }, (_, i) => base + i * step)
    const bpm = pick(vals)
    const cache = new Map<number, AudioBuffer>()
    const get = async (v: number) => {
      if (!cache.has(v)) cache.set(v, await renderEvents(drumEvents(v, 2, { hats: 'eighth' }), 8 * 60 / v + 0.4))
      return cache.get(v)!
    }
    await get(bpm)
    return {
      kind: 'choice', prompt: 'Какой BPM?', hint: 'Трэп-счёт: снейр на 3-ю долю (half-time)',
      options: vals.map(v => ({ id: String(v), label: `${v}` })), answer: String(bpm),
      play: async () => play(await get(bpm)), playOption: async id => play(await get(Number(id))), explain: `${bpm} BPM`, cols: 4,
    }
  },
}

const swing: Exercise = {
  id: 'swing', section: 'prod', title: 'Свинг', short: 'Есть ли свинг на хэтах и сколько',
  levels: ['Ровно или свинг', 'Ровно / 30 / 60%', '0 / 20 / 40 / 60%', '0 / 15 / 30 / 45 / 60%', 'То же, полный бит'],
  async make(lv) {
    const sets = [[0, 60], [0, 30, 60], [0, 20, 40, 60], [0, 15, 30, 45, 60], [0, 15, 30, 45, 60]]
    const set = sets[lv - 1]
    const s = pick(set)
    const bpm = rand(70, 85) * 2 // трэп 140–170
    const cache = new Map<number, AudioBuffer>()
    const get = async (v: number) => {
      if (!cache.has(v)) {
        const evs = drumEvents(bpm, 2, { hats: 'sixteenth', swing: v / 100 })
        cache.set(v, await renderEvents(lv === 5 ? evs : evs.filter(e => e.kind !== 'drum' || e.drum !== 'clap'), 8 * 60 / bpm + 0.4))
      }
      return cache.get(v)!
    }
    await get(s)
    return {
      kind: 'choice', prompt: 'Сколько свинга на хэтах?', hint: `${bpm} BPM, хэты 1/16`,
      options: set.map(v => ({ id: String(v), label: v === 0 ? 'Ровно' : `${v}%` })), answer: String(s),
      play: async () => play(await get(s)), playOption: async id => play(await get(Number(id))),
      explain: s === 0 ? 'Без свинга' : `Свинг ${s}%`, cols: set.length > 3 ? 3 : set.length,
    }
  },
}

const hats: Exercise = {
  id: 'hats', section: 'prod', title: 'Хэты', short: 'Восьмые, шестнадцатые, триоли, роллы',
  levels: ['Восьмые или шестнадцатые', '+ триоли', '+ роллы', 'Под полным битом', 'Разный темп'],
  async make(lv) {
    const K = [{ id: 'eighth', label: 'Восьмые' }, { id: 'sixteenth', label: 'Шестнадцатые' }, { id: 'triplet', label: 'Триоли' }, { id: 'rolls', label: 'Роллы' }] as const
    const set = K.slice(0, lv === 1 ? 2 : lv === 2 ? 3 : 4)
    const ans = pick(set as unknown as { id: string; label: string }[])
    const bpm = lv === 5 ? rand(120, 160) : 140
    const cache = new Map<string, AudioBuffer>()
    const get = async (id: string) => {
      if (!cache.has(id)) {
        const b = 60 / bpm
        const evs: Ev[] = []
        for (let bar = 0; bar < 2; bar++) {
          evs.push({ t: bar * 4 * b, kind: 'drum', drum: 'kick' }, { t: (bar * 4 + 2) * b, kind: 'drum', drum: 'snare' })
          if (lv >= 4) evs.push({ t: (bar * 4 + 2.75) * b, kind: 'drum', drum: 'kick' })
          evs.push(...hatEvents(bpm, bar * 4 * b, id as 'eighth', 0, bar))
        }
        cache.set(id, await renderEvents(evs, 8 * b + 0.4))
      }
      return cache.get(id)!
    }
    await get(ans.id)
    return {
      kind: 'choice', prompt: 'Какие хэты?', hint: `${bpm} BPM`, options: set.map(k => ({ id: k.id, label: k.label })), answer: ans.id,
      play: async () => play(await get(ans.id)), playOption: async id => play(await get(id)), explain: ans.label, cols: 2,
    }
  },
}

const key808: Exercise = {
  id: '808-key', section: 'prod', title: '808 в тональности?', short: 'Попадает ли 808 в тональность бита',
  levels: ['Мимо на полтона', 'Мимо на полтона в одной ноте', 'Мимо на четверть тона', 'Расстроено на 30 центов', 'Расстроено на 15 центов'],
  async make(lv) {
    const inKey = Math.random() < 0.5
    const root = rand(52, 59)
    const bpm = 140
    const b = 60 / bpm
    const off = [100, 100, 50, 30, 15][lv - 1]
    const render = async (good: boolean) => {
      const evs: Ev[] = [...drumEvents(bpm, 2, { hats: 'eighth' })]
      const chord = [root + 12, root + 15, root + 19]
      for (let bar = 0; bar < 2; bar++) chord.forEach(m => evs.push({ t: bar * 4 * b, kind: 'note', midi: m, dur: 4 * b - 0.05, inst: 'piano', vel: 0.4 }))
      const bass = [0, 0, 7, 0, 3, 0]
      const times = [0, 2.75, 3.5, 4, 6.75, 7.5]
      times.forEach((t, i) => {
        const wrong = !good && (lv === 2 ? i === 2 || i === 5 : true)
        const ev: Ev = { t: t * b, kind: 'note', midi: root - 12 + bass[i], dur: (times[i + 1] ?? 8) * b - t * b, inst: '808', vel: 0.85, cents: wrong ? off : 0 }
        evs.push(ev)
      })
      return renderEvents(evs, 8 * b + 0.8)
    }
    const good = await render(true)
    const bad = await render(false)
    return {
      kind: 'choice', prompt: '808 в тональности?', hint: `Аккорд ${pcName(root)}m · 808 играет тонику и квинту`,
      options: [{ id: 'yes', label: 'Да, в тональности' }, { id: 'no', label: 'Нет, мимо' }], answer: inKey ? 'yes' : 'no',
      play: () => play(inKey ? good : bad), playOption: id => play(id === 'yes' ? good : bad),
      explain: inKey ? '808 строит с аккордом' : `808 ушла на ${off} центов`, cols: 1,
    }
  },
}

const kick808: Exercise = {
  id: '808-kick', section: 'prod', title: '808 и кик', short: 'Совпадает ли 808 с киком по времени', headphones: true,
  levels: ['Сдвиг на 1/16', 'Сдвиг на 1/32', 'Сдвиг 40 мс', 'Сдвиг 25 мс', 'Сдвиг 15 мс'],
  async make(lv) {
    const match = Math.random() < 0.5
    const bpm = 140
    const b = 60 / bpm
    const shift = [b / 4, b / 8, 0.04, 0.025, 0.015][lv - 1]
    const root = rand(40, 47)
    const kicks = [0, 1.5, 2.75, 3.5]
    const render = async (ok: boolean) => {
      const evs: Ev[] = []
      for (let bar = 0; bar < 2; bar++) {
        kicks.forEach((k, i) => {
          const t = (bar * 4 + k) * b
          evs.push({ t, kind: 'drum', drum: 'kick' })
          const sh = ok ? 0 : (i % 2 ? shift : lv <= 2 ? shift : 0)
          evs.push({ t: t + sh, kind: '808', midi: root + (i === 2 ? 7 : 0), dur: 0.35, vel: 0.75 })
        })
        evs.push({ t: (bar * 4 + 2) * b, kind: 'drum', drum: 'snare' })
        evs.push(...hatEvents(bpm, bar * 4 * b, 'eighth', 0))
      }
      return renderEvents(evs, 8 * b + 0.6)
    }
    const good = await render(true)
    const bad = await render(false)
    return {
      kind: 'choice', prompt: '808 совпадает с киком?', hint: 'Слушай «флэм» — двойной удар',
      options: [{ id: 'yes', label: 'Совпадает' }, { id: 'no', label: 'Не совпадает' }], answer: match ? 'yes' : 'no',
      play: () => play(match ? good : bad), playOption: id => play(id === 'yes' ? good : bad),
      explain: match ? 'Кик и 808 бьют вместе' : `808 опаздывает на ${Math.round(shift * 1000)} мс`, cols: 1,
    }
  },
}

export const PROD: Exercise[] = [eq, filter, delay, reverb, comp, sat, pan, loud, width, bpmEx, swing, hats, key808, kick808]
export { shuffle }
