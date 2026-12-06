// Офлайн-рендер лупов и обработка эффектами (EQ, фильтр, дилей, ревер, компрессор, сатурация, панорама, ширина).
import { drum, play808, tone, ac, type Drum } from './engine'
import type { Instrument } from '../store'
import { diatonicTriad, SCALES, voiceNear } from '../music'

export type Ev =
  | { t: number; kind: 'drum'; drum: Drum; vel?: number; pan?: number }
  | { t: number; kind: 'note'; midi: number; dur: number; inst: Instrument; vel?: number; pan?: number; cents?: number }
  | { t: number; kind: '808'; midi: number; dur: number; vel?: number }
  | { t: number; kind: 'vox'; midi: number; dur: number; vowel: number; vel?: number }

const SR = 44100

function voxNote(c: BaseAudioContext, dest: AudioNode, midi: number, when: number, dur: number, vowel: number, vel = 0.7) {
  // «Вокал»: пила с вибрато через формантные фильтры (а/о/э)
  const VOWELS = [[800, 1150, 2900], [450, 800, 2830], [400, 1700, 2600], [350, 600, 2700]]
  const f = 440 * Math.pow(2, (midi - 69) / 12)
  const osc = c.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.value = f
  const lfo = c.createOscillator()
  lfo.frequency.value = 5.2
  const lg = c.createGain()
  lg.gain.setValueAtTime(0, when)
  lg.gain.linearRampToValueAtTime(f * 0.012, when + Math.min(0.4, dur))
  lfo.connect(lg).connect(osc.frequency)
  const env = c.createGain()
  env.gain.setValueAtTime(0, when)
  env.gain.linearRampToValueAtTime(vel, when + 0.06)
  env.gain.setValueAtTime(vel, when + dur - 0.08)
  env.gain.linearRampToValueAtTime(0, when + dur)
  const sum = c.createGain()
  sum.gain.value = 0.5
  VOWELS[vowel % VOWELS.length].forEach((ff, i) => {
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = ff
    bp.Q.value = 8 + i * 2
    const g = c.createGain()
    g.gain.value = [1, 0.5, 0.25][i] * 3
    osc.connect(bp).connect(g).connect(sum)
  })
  sum.connect(env).connect(dest)
  osc.start(when); lfo.start(when)
  osc.stop(when + dur + 0.05); lfo.stop(when + dur + 0.05)
}

export function scheduleEvents(c: BaseAudioContext, dest: AudioNode, evs: Ev[], t0: number) {
  for (const e of evs) {
    let d: AudioNode = dest
    if ('pan' in e && e.pan) { const p = c.createStereoPanner(); p.pan.value = e.pan; p.connect(dest); d = p }
    if (e.kind === 'drum') drum(c, d, e.drum, t0 + e.t, e.vel ?? 1)
    else if (e.kind === 'note') tone(c, d, e.midi, t0 + e.t, e.dur, { inst: e.inst, vel: e.vel, cents: e.cents })
    else if (e.kind === '808') play808(c, d, 440 * Math.pow(2, (e.midi - 69) / 12), t0 + e.t, e.dur, e.vel ?? 0.85)
    else voxNote(c, d, e.midi, t0 + e.t, e.dur, e.vowel, e.vel)
  }
}

export async function renderEvents(evs: Ev[], duration: number, fx?: FxSpec[]): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(SR * duration), SR)
  const input = c.createGain()
  const outNode = buildFx(c, input, fx ?? [])
  outNode.connect(c.destination)
  scheduleEvents(c, input, evs, 0.01)
  return c.startRendering()
}

// ---------------- Эффекты ----------------
export type FxSpec =
  | { type: 'eq'; freq: number; gain: number; q: number }
  | { type: 'hp' | 'lp'; freq: number }
  | { type: 'delay'; time: number; fb: number; mix: number }
  | { type: 'reverb'; size: 0 | 1 | 2; tail: number; mix: number }
  | { type: 'comp'; amount: 0 | 1 | 2 }
  | { type: 'sat'; drive: number }
  | { type: 'pan'; pan: number }
  | { type: 'gain'; db: number }
  | { type: 'width'; w: number }

function makeIR(c: BaseAudioContext, size: 0 | 1 | 2, tail: number): AudioBuffer {
  const pre = [0.004, 0.018, 0.04][size]
  const len = Math.ceil(c.sampleRate * (tail + pre + 0.05))
  const ir = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch)
    const start = Math.floor(pre * c.sampleRate)
    // ранние отражения: чем больше комната, тем реже
    const er = [6, 8, 10][size]
    for (let k = 0; k < er; k++) {
      const pos = start + Math.floor(c.sampleRate * (k + 1) * [0.0025, 0.007, 0.014][size] * (0.7 + Math.random() * 0.6))
      if (pos < len) d[pos] += (Math.random() < 0.5 ? -1 : 1) * 0.5 * Math.pow(0.85, k)
    }
    let lp = 0
    for (let i = start; i < len; i++) {
      const t = (i - start) / c.sampleRate
      const damp = 0.25 + 0.7 * Math.min(1, t / tail) // хвост темнеет
      lp = lp * damp + (Math.random() * 2 - 1) * (1 - damp)
      d[i] += lp * Math.exp((-6.9 * t) / tail) * 0.6
    }
  }
  return ir
}

function curve(k: number) {
  const n = 4096
  const cu = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; cu[i] = Math.tanh(k * x) / Math.tanh(k) }
  return cu
}

export function buildFx(c: BaseAudioContext, input: AudioNode, chain: FxSpec[]): AudioNode {
  let node: AudioNode = input
  for (const f of chain) {
    if (f.type === 'eq') {
      const b = c.createBiquadFilter(); b.type = 'peaking'; b.frequency.value = f.freq; b.gain.value = f.gain; b.Q.value = f.q
      node.connect(b); node = b
    } else if (f.type === 'hp' || f.type === 'lp') {
      // 24 дБ/окт — два каскада
      for (let i = 0; i < 2; i++) {
        const b = c.createBiquadFilter(); b.type = f.type === 'hp' ? 'highpass' : 'lowpass'; b.frequency.value = f.freq; b.Q.value = 0.6
        node.connect(b); node = b
      }
    } else if (f.type === 'delay') {
      const sum = c.createGain()
      const d = c.createDelay(4); d.delayTime.value = f.time
      const fb = c.createGain(); fb.gain.value = f.fb
      const wet = c.createGain(); wet.gain.value = f.mix
      const tone = c.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 5000
      node.connect(sum)
      node.connect(d); d.connect(tone).connect(fb).connect(d); tone.connect(wet).connect(sum)
      node = sum
    } else if (f.type === 'reverb') {
      const sum = c.createGain()
      const conv = c.createConvolver(); conv.buffer = makeIR(c, f.size, f.tail)
      const wet = c.createGain(); wet.gain.value = f.mix
      const dry = c.createGain(); dry.gain.value = 1 - f.mix * 0.4
      node.connect(dry).connect(sum)
      node.connect(conv).connect(wet).connect(sum)
      node = sum
    } else if (f.type === 'comp') {
      if (f.amount === 0) continue
      const cp = c.createDynamicsCompressor()
      if (f.amount === 1) { cp.threshold.value = -20; cp.ratio.value = 3; cp.attack.value = 0.012; cp.release.value = 0.15; cp.knee.value = 8 }
      else { cp.threshold.value = -38; cp.ratio.value = 14; cp.attack.value = 0.001; cp.release.value = 0.06; cp.knee.value = 2 }
      node.connect(cp); node = cp
    } else if (f.type === 'sat') {
      if (f.drive <= 1) continue
      const pre = c.createGain(); pre.gain.value = 1.4
      const ws = c.createWaveShaper(); ws.curve = curve(f.drive); ws.oversample = '4x'
      node.connect(pre).connect(ws); node = ws
    } else if (f.type === 'pan') {
      // моно-сумма → панорама
      const m = c.createGain(); m.channelCount = 1; m.channelCountMode = 'explicit'; m.channelInterpretation = 'speakers'
      const p = c.createStereoPanner(); p.pan.value = f.pan
      node.connect(m).connect(p); node = p
    } else if (f.type === 'gain') {
      const g = c.createGain(); g.gain.value = Math.pow(10, f.db / 20)
      node.connect(g); node = g
    } else if (f.type === 'width') {
      // M/S: L' = M + w·S, R' = M − w·S
      const sp = c.createChannelSplitter(2)
      const mg = c.createChannelMerger(2)
      const lL = c.createGain(), lR = c.createGain(), rL = c.createGain(), rR = c.createGain()
      const a = (1 + f.w) / 2, b = (1 - f.w) / 2
      lL.gain.value = a; rL.gain.value = b; lR.gain.value = b; rR.gain.value = a
      node.connect(sp)
      sp.connect(lL, 0); sp.connect(rL, 1); lL.connect(mg, 0, 0); rL.connect(mg, 0, 0)
      sp.connect(lR, 0); sp.connect(rR, 1); lR.connect(mg, 0, 1); rR.connect(mg, 0, 1)
      node = mg
    }
  }
  return node
}

export function rms(buf: AudioBuffer): number {
  let s = 0, n = 0
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < d.length; i += 2) { s += d[i] * d[i]; n++ }
  }
  return Math.sqrt(s / Math.max(1, n))
}

export function scaleBuffer(buf: AudioBuffer, k: number): AudioBuffer {
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < d.length; i++) d[i] *= k
  }
  return buf
}

/** Обработать готовый буфер цепочкой эффектов. matchTo — подогнать громкость (RMS) под эталон. */
export async function processBuffer(src: AudioBuffer, chain: FxSpec[], extra = 0, matchTo?: AudioBuffer): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(src.sampleRate * (src.duration + extra)), src.sampleRate)
  const s = c.createBufferSource()
  s.buffer = src
  const g = c.createGain()
  s.connect(g)
  buildFx(c, g, chain).connect(c.destination)
  s.start(0)
  const out = await c.startRendering()
  if (matchTo) {
    const a = rms(matchTo), b = rms(out)
    if (b > 0) scaleBuffer(out, a / b)
  }
  return out
}

// ---------------- Лупы ----------------
export type LoopKind = 'drums' | 'beat' | 'guitar' | 'vox' | 'keys' | 'pink' | 'user'

const beatSec = (bpm: number) => 60 / bpm

/** Трэп-барабаны: кик, снейр на 3-ю долю (half-time), хэты. */
export function drumEvents(bpm: number, bars: number, opts: { hats?: 'eighth' | 'sixteenth' | 'triplet' | 'rolls'; swing?: number; kicks?: number[] } = {}): Ev[] {
  const b = beatSec(bpm)
  const evs: Ev[] = []
  const kicks = opts.kicks ?? [0, 2.75, 3.5]
  for (let bar = 0; bar < bars; bar++) {
    const off = bar * 4 * b
    kicks.forEach(k => evs.push({ t: off + k * b, kind: 'drum', drum: 'kick' }))
    evs.push({ t: off + 2 * b, kind: 'drum', drum: 'snare' })
    evs.push({ t: off + 2 * b, kind: 'drum', drum: 'clap', vel: 0.6 })
    evs.push(...hatEvents(bpm, off, opts.hats ?? 'eighth', opts.swing ?? 0, bar))
  }
  return evs
}

export function hatEvents(bpm: number, off: number, kind: 'eighth' | 'sixteenth' | 'triplet' | 'rolls', swing: number, bar = 0): Ev[] {
  const b = beatSec(bpm)
  const evs: Ev[] = []
  const pan = 0.25
  if (kind === 'eighth') for (let i = 0; i < 8; i++) evs.push({ t: off + i * b / 2 + (i % 2 ? swing * b / 4 : 0), kind: 'drum', drum: 'hat', vel: i % 2 ? 0.6 : 0.9, pan })
  if (kind === 'sixteenth') for (let i = 0; i < 16; i++) evs.push({ t: off + i * b / 4 + (i % 2 ? (swing * b) / 8 : 0), kind: 'drum', drum: 'hat', vel: i % 2 ? 0.55 : 0.85, pan })
  if (kind === 'triplet') for (let i = 0; i < 12; i++) evs.push({ t: off + i * b / 3, kind: 'drum', drum: 'hat', vel: i % 3 ? 0.55 : 0.9, pan })
  if (kind === 'rolls') {
    for (let i = 0; i < 16; i++) {
      const t = off + i * b / 4
      const roll = (bar % 2 === 0 && (i === 6 || i === 14)) || (bar % 2 === 1 && (i === 7 || i === 11 || i === 15))
      if (roll) {
        const n = i === 11 ? 3 : 2 // 1/32 или триоль 1/16
        for (let k = 0; k < n; k++) evs.push({ t: t + k * (b / 4) / n, kind: 'drum', drum: 'hat', vel: 0.5 + 0.1 * k, pan })
      } else evs.push({ t, kind: 'drum', drum: 'hat', vel: i % 2 ? 0.55 : 0.85, pan })
    }
  }
  return evs
}

/** Аккорды эмо-прогрессии (минор) для гитары/клавиш. */
export function chordEvents(bpm: number, bars: number, root: number, inst: Instrument, style: 'arp' | 'block'): Ev[] {
  const b = beatSec(bpm)
  const minor = SCALES[1].st
  const prog = [0, 5, 2, 6]
  const evs: Ev[] = []
  for (let bar = 0; bar < bars; bar++) {
    const chord = voiceNear(diatonicTriad(root, minor, prog[bar % 4], true), root + 7)
    const off = bar * 4 * b
    if (style === 'block') chord.forEach(m => evs.push({ t: off, kind: 'note', midi: m, dur: 4 * b - 0.05, inst, vel: 0.45 }))
    else {
      const order = [0, 1, 2, 3, 2, 1, 2, 3]
      order.forEach((ix, i) => evs.push({ t: off + i * b / 2, kind: 'note', midi: chord[ix % chord.length] + 12, dur: b * 0.9, inst, vel: 0.55, pan: i % 2 ? 0.3 : -0.3 }))
    }
  }
  return evs
}

export function voxEvents(bpm: number, bars: number, root: number): Ev[] {
  const b = beatSec(bpm)
  const mel = [[0, 1, 7], [1.5, 0.5, 5], [2, 1.5, 3], [4, 1, 3], [5, 1, 2], [6, 2, 0], [8.5, 1, 7], [9.5, 0.5, 8], [10, 1.5, 7], [12, 1, 5], [13, 0.5, 3], [13.5, 2, 2]]
  const minor = [0, 2, 3, 5, 7, 8, 10]
  const evs: Ev[] = []
  for (let rep = 0; rep < Math.ceil(bars / 4); rep++) {
    mel.forEach(([t, d, deg], i) => {
      const st = minor.includes(deg % 12) ? deg : deg
      const tt = rep * 16 * b + t * b
      if (tt < bars * 4 * b) evs.push({ t: tt, kind: 'vox', midi: root + 12 + st, dur: d * b, vowel: i, vel: 0.65 })
    })
  }
  return evs
}

export function bassEvents(bpm: number, bars: number, root: number, kicks = [0, 2.75, 3.5]): Ev[] {
  const b = beatSec(bpm)
  const minor = SCALES[1].st
  const prog = [0, 5, 2, 6]
  const evs: Ev[] = []
  for (let bar = 0; bar < bars; bar++) {
    const r = root - 24 + minor[prog[bar % 4]]
    kicks.forEach((k, i) => evs.push({ t: (bar * 4 + k) * b, kind: '808', midi: r, dur: (i < kicks.length - 1 ? kicks[i + 1] - k : 4 - k) * b, vel: 0.8 }))
  }
  return evs
}

const loopCache = new Map<string, AudioBuffer>()
let userLoop: AudioBuffer | null = null

export async function setUserLoop(file: File): Promise<string> {
  const arr = await file.arrayBuffer()
  const buf = await ac().decodeAudioData(arr)
  // берём до 8 секунд из середины-начала
  const len = Math.min(buf.length, buf.sampleRate * 8)
  const c = new OfflineAudioContext(2, len, buf.sampleRate)
  const s = c.createBufferSource(); s.buffer = buf; s.connect(c.destination); s.start(0)
  userLoop = await c.startRendering()
  return `${file.name} (${(len / buf.sampleRate).toFixed(1)} с)`
}
export const hasUserLoop = () => !!userLoop

export async function getLoop(kind: LoopKind, root = 57): Promise<AudioBuffer> {
  if (kind === 'user' && userLoop) return userLoop
  const key = `${kind}|${root}`
  const hit = loopCache.get(key)
  if (hit) return hit
  const bpm = 140
  const bars = 2
  const dur = bars * 4 * beatSec(bpm)
  let evs: Ev[] = []
  if (kind === 'drums') evs = drumEvents(bpm, bars, { hats: 'sixteenth' })
  else if (kind === 'guitar') evs = chordEvents(bpm, bars, root, 'guitar', 'arp')
  else if (kind === 'keys') evs = chordEvents(bpm, bars, root, 'piano', 'block')
  else if (kind === 'vox') evs = voxEvents(bpm, 4, root - 12).filter(e => e.t < dur)
  else if (kind === 'beat' || kind === 'user') evs = [...drumEvents(bpm, bars, { hats: 'sixteenth' }), ...bassEvents(bpm, bars, root), ...chordEvents(bpm, bars, root, 'guitar', 'arp'), ...chordEvents(bpm, bars, root, 'piano', 'block')]
  let buf: AudioBuffer
  if (kind === 'pink') {
    buf = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(SR * 3), sampleRate: SR })
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.06
        b6 = w * 0.115926
      }
    }
  } else buf = await renderEvents(evs, dur + 0.3)
  // нормализация к комфортной громкости
  const r = rms(buf)
  if (r > 0) scaleBuffer(buf, 0.12 / r)
  loopCache.set(key, buf)
  return buf
}

export const LOOP_NAMES: Record<LoopKind, string> = {
  drums: 'барабаны', beat: 'полный бит', guitar: 'гитара', vox: 'вокал', keys: 'клавиши', pink: 'розовый шум', user: 'твой луп',
}
