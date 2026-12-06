// Звуковой движок на Web Audio API: инструменты, барабаны, воспроизведение, звуки отклика.
import { getSettings, type Instrument } from '../store'

let ctx: AudioContext | null = null
let master: GainNode
let bus: GainNode
let fxBus: GainNode

export function ac(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -3
    limiter.knee.value = 2
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.1
    master = ctx.createGain()
    master.gain.value = getSettings().volume
    master.connect(limiter).connect(ctx.destination)
    bus = ctx.createGain()
    bus.connect(master)
    fxBus = ctx.createGain()
    fxBus.connect(master)
  }
  return ctx
}

export async function unlock() {
  const c = ac()
  if (c.state !== 'running') await c.resume()
}

export function setVolume(v: number) {
  ac()
  master.gain.setTargetAtTime(v, ctx!.currentTime, 0.02)
}

/** Выход текущего воспроизведения (сбрасывается stopAll). */
export function out(): AudioNode { ac(); return bus }

/** Остановить всё, что сейчас звучит (кроме звуков отклика). */
export function stopAll() {
  if (!ctx) return
  const old = bus
  const t = ctx.currentTime
  old.gain.cancelScheduledValues(t)
  old.gain.setValueAtTime(old.gain.value, t)
  old.gain.linearRampToValueAtTime(0, t + 0.04)
  setTimeout(() => old.disconnect(), 120)
  bus = ctx.createGain()
  bus.connect(master)
}

export const now = () => ac().currentTime

// ---------------- Пианино (Salamander Grand Piano, CC-BY 3.0) ----------------
const SAMPLE_NAMES = ['C', 'Ds', 'Fs', 'A']
const SAMPLE_PCS = [0, 3, 6, 9]
const pianoBuffers = new Map<number, AudioBuffer>()
let pianoLoading: Promise<void> | null = null

export function loadPiano(): Promise<void> {
  if (pianoLoading) return pianoLoading
  const c = ac()
  const base = import.meta.env.BASE_URL + 'samples/piano/'
  const jobs: Promise<void>[] = []
  for (let o = 1; o <= 7; o++) {
    SAMPLE_NAMES.forEach((n, i) => {
      const midi = 12 * (o + 1) + SAMPLE_PCS[i]
      jobs.push(
        fetch(`${base}${n}${o}.mp3`)
          .then(r => r.arrayBuffer())
          .then(b => c.decodeAudioData(b))
          .then(buf => { pianoBuffers.set(midi, buf) })
          .catch(() => { /* нет сэмпла — используем соседний */ }),
      )
    })
  }
  pianoLoading = Promise.all(jobs).then(() => undefined)
  return pianoLoading
}
export const pianoReady = () => pianoBuffers.size > 0

function nearestSample(midi: number): [number, AudioBuffer] | null {
  let best: [number, AudioBuffer] | null = null
  for (const [m, b] of pianoBuffers) if (!best || Math.abs(m - midi) < Math.abs(best[0] - midi)) best = [m, b]
  return best
}

const tuneCents = () => 1200 * Math.log2(getSettings().a4 / 440)

// ---------------- Гитара (Karplus–Strong) ----------------
const ksCache = new Map<string, { buf: AudioBuffer; f0: number }>()
function ksBuffer(c: BaseAudioContext, freq: number) {
  const sr = c.sampleRate
  const N = Math.max(2, Math.floor(sr / freq - 0.5))
  const key = `${sr}|${N}`
  const hit = ksCache.get(key)
  if (hit) return hit
  const len = Math.floor(sr * 3)
  const out = new Float32Array(len)
  const line = new Float32Array(N + 1)
  // мягкий щипок: отфильтрованный шум
  let prev = 0
  for (let i = 0; i <= N; i++) { const r = Math.random() * 2 - 1; prev = prev * 0.45 + r * 0.55; line[i] = prev }
  let idx = 0
  const decay = 0.9965
  for (let n = 0; n < len; n++) {
    const a = line[idx]
    const nx = (idx + 1) % (N + 1)
    const b = line[nx]
    const v = 0.5 * (a + b) * decay
    out[n] = a
    line[idx] = v
    idx = nx
  }
  const buf = c.createBuffer(1, len, sr)
  buf.copyToChannel(out, 0)
  const res = { buf, f0: sr / (N + 1.5) }
  ksCache.set(key, res)
  return res
}

export interface ToneOpts { cents?: number; vel?: number; inst?: Instrument }

/** Сыграть ноту выбранным инструментом в любом контексте (живом или офлайн). */
export function tone(c: BaseAudioContext, dest: AudioNode, midi: number, when: number, dur: number, o: ToneOpts = {}) {
  const inst = o.inst ?? getSettings().instrument
  const vel = o.vel ?? 0.8
  const cents = (o.cents ?? 0) + tuneCents()
  const freq = 440 * Math.pow(2, (midi - 69) / 12 + cents / 1200)
  const g = c.createGain()
  g.connect(dest)

  if (inst === 'piano' && pianoBuffers.size) {
    const ns = nearestSample(midi)!
    const src = c.createBufferSource()
    src.buffer = ns[1]
    src.detune.value = (midi - ns[0]) * 100 + cents
    g.gain.setValueAtTime(vel, when)
    g.gain.setValueAtTime(vel, when + dur)
    g.gain.exponentialRampToValueAtTime(0.001, when + dur + 0.35)
    src.connect(g)
    src.start(when)
    src.stop(when + dur + 0.4)
    return
  }
  if (inst === 'guitar') {
    const { buf, f0 } = ksBuffer(c, freq)
    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = freq / f0
    const body = c.createBiquadFilter()
    body.type = 'lowpass'
    body.frequency.value = 3800
    const warm = c.createBiquadFilter()
    warm.type = 'peaking'
    warm.frequency.value = 220
    warm.gain.value = 3
    src.connect(body).connect(warm).connect(g)
    g.gain.setValueAtTime(vel * 1.3, when)
    g.gain.setValueAtTime(vel * 1.3, when + dur)
    g.gain.exponentialRampToValueAtTime(0.001, when + dur + 0.2)
    src.start(when)
    src.stop(when + dur + 0.25)
    return
  }
  if (inst === '808') {
    play808(c, g, freq, when, Math.max(dur, 0.9), vel)
    return
  }
  // синус (или пока пианино не загрузилось) — мягкий тон с обертоном
  const osc = c.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = freq
  const env = vel * 0.9
  g.gain.setValueAtTime(0, when)
  g.gain.linearRampToValueAtTime(env, when + 0.015)
  g.gain.setValueAtTime(env, when + Math.max(0.02, dur - 0.05))
  g.gain.exponentialRampToValueAtTime(0.001, when + dur + 0.15)
  osc.connect(g)
  if (inst !== 'sine') {
    const o2 = c.createOscillator()
    o2.frequency.value = freq * 2
    const g2 = c.createGain()
    g2.gain.value = 0.15
    o2.connect(g2).connect(g)
    o2.start(when); o2.stop(when + dur + 0.2)
  }
  osc.start(when)
  osc.stop(when + dur + 0.2)
}

const satCurve = (k: number) => {
  const n = 2048
  const curve = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k) }
  return curve
}
const sat808 = satCurve(2.2)

export function play808(c: BaseAudioContext, dest: AudioNode, freq: number, when: number, dur: number, vel = 0.9) {
  const osc = c.createOscillator()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq * 2.6, when)
  osc.frequency.exponentialRampToValueAtTime(freq, when + 0.045)
  const shaper = c.createWaveShaper()
  shaper.curve = sat808
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, when)
  g.gain.exponentialRampToValueAtTime(vel, when + 0.006)
  g.gain.setValueAtTime(vel, when + Math.min(0.25, dur * 0.3))
  g.gain.exponentialRampToValueAtTime(0.001, when + dur)
  osc.connect(shaper).connect(g).connect(dest)
  osc.start(when)
  osc.stop(when + dur + 0.05)
}

// ---------------- Барабаны (синтез) ----------------
let noiseBuf: AudioBuffer | null = null
function noise(c: BaseAudioContext) {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf
  const b = c.createBuffer(1, c.sampleRate * 1, c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  noiseBuf = b
  return b
}

export type Drum = 'kick' | 'snare' | 'clap' | 'hat' | 'ohat' | 'rim' | 'click' | 'clickHi'

export function drum(c: BaseAudioContext, dest: AudioNode, type: Drum, when: number, vel = 1) {
  const g = c.createGain()
  g.connect(dest)
  if (type === 'kick') {
    const o = c.createOscillator()
    o.frequency.setValueAtTime(160, when)
    o.frequency.exponentialRampToValueAtTime(48, when + 0.09)
    g.gain.setValueAtTime(vel, when)
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.42)
    o.connect(g); o.start(when); o.stop(when + 0.45)
    const click = c.createBufferSource(); click.buffer = noise(c)
    const cg = c.createGain(); cg.gain.setValueAtTime(vel * 0.25, when); cg.gain.exponentialRampToValueAtTime(0.001, when + 0.012)
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000
    click.connect(hp).connect(cg).connect(dest); click.start(when); click.stop(when + 0.02)
    return
  }
  if (type === 'snare' || type === 'clap') {
    const n = c.createBufferSource(); n.buffer = noise(c)
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = type === 'clap' ? 1400 : 2200; bp.Q.value = 0.8
    const len = type === 'clap' ? 0.22 : 0.18
    if (type === 'clap') {
      // три коротких всплеска
      g.gain.setValueAtTime(0, when)
      for (let i = 0; i < 3; i++) { g.gain.setValueAtTime(vel * 0.9, when + i * 0.011); g.gain.exponentialRampToValueAtTime(0.2 * vel, when + i * 0.011 + 0.009) }
      g.gain.exponentialRampToValueAtTime(0.001, when + len)
    } else {
      g.gain.setValueAtTime(vel * 0.9, when)
      g.gain.exponentialRampToValueAtTime(0.001, when + len)
      const o = c.createOscillator(); o.frequency.setValueAtTime(230, when); o.frequency.exponentialRampToValueAtTime(170, when + 0.05)
      const og = c.createGain(); og.gain.setValueAtTime(vel * 0.5, when); og.gain.exponentialRampToValueAtTime(0.001, when + 0.1)
      o.connect(og).connect(dest); o.start(when); o.stop(when + 0.12)
    }
    n.connect(bp).connect(g); n.start(when); n.stop(when + len + 0.02)
    return
  }
  if (type === 'hat' || type === 'ohat') {
    const n = c.createBufferSource(); n.buffer = noise(c)
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000
    const len = type === 'ohat' ? 0.28 : 0.045
    g.gain.setValueAtTime(vel * 0.45, when)
    g.gain.exponentialRampToValueAtTime(0.001, when + len)
    n.connect(hp).connect(g); n.start(when, Math.random() * 0.5); n.stop(when + len + 0.01)
    return
  }
  if (type === 'rim') {
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 1700
    g.gain.setValueAtTime(vel * 0.6, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.04)
    o.connect(g); o.start(when); o.stop(when + 0.05)
    return
  }
  // метроном
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = type === 'clickHi' ? 1760 : 1180
  g.gain.setValueAtTime(vel * 0.55, when); g.gain.exponentialRampToValueAtTime(0.001, when + 0.05)
  o.connect(g); o.start(when); o.stop(when + 0.06)
}

// ---------------- Воспроизведение ----------------
export interface NoteEv { midi: number; t: number; dur: number; cents?: number; vel?: number; inst?: Instrument }

/** Сыграть последовательность нот (t, dur в секундах). Возвращает длительность. */
export function playNotes(evs: NoteEv[], delay = 0.06): number {
  const c = ac()
  const t0 = c.currentTime + delay
  let end = 0
  for (const e of evs) {
    tone(c, out(), e.midi, t0 + e.t, e.dur, { cents: e.cents, vel: e.vel, inst: e.inst })
    end = Math.max(end, e.t + e.dur)
  }
  return end + 0.4
}

export function playBuffer(buf: AudioBuffer, delay = 0.05, gain = 1): { start: number; duration: number } {
  const c = ac()
  const src = c.createBufferSource()
  src.buffer = buf
  const g = c.createGain()
  g.gain.value = gain
  src.connect(g).connect(out())
  const start = c.currentTime + delay
  src.start(start)
  return { start, duration: buf.duration }
}

// ---------------- Звуки отклика ----------------
export function feedback(ok: boolean) {
  if (!getSettings().feedbackSounds) return
  const c = ac()
  const t = c.currentTime + 0.01
  const notes = ok ? [76, 83] : [52, 51]
  notes.forEach((m, i) => {
    const o = c.createOscillator()
    o.type = ok ? 'sine' : 'triangle'
    o.frequency.value = 440 * Math.pow(2, (m - 69) / 12)
    const g = c.createGain()
    const st = t + i * (ok ? 0.085 : 0.11)
    g.gain.setValueAtTime(0, st)
    g.gain.linearRampToValueAtTime(ok ? 0.16 : 0.1, st + 0.01)
    g.gain.exponentialRampToValueAtTime(0.001, st + (ok ? 0.45 : 0.3))
    o.connect(g).connect(fxBus)
    o.start(st)
    o.stop(st + 0.5)
  })
}

/** Мягкий «тик» при нажатии клавиш/кнопок (для пианино-клавиатуры не нужен). */
export function uiTick() {
  if (!getSettings().feedbackSounds) return
  const c = ac()
  const o = c.createOscillator()
  o.frequency.value = 900
  const g = c.createGain()
  g.gain.setValueAtTime(0.04, c.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.03)
  o.connect(g).connect(fxBus)
  o.start()
  o.stop(c.currentTime + 0.04)
}

/** Отображение времени касания (event.timeStamp) во время аудиоконтекста — с учётом задержки вывода. */
export function eventToAudioTime(evTimeStamp: number): number {
  const c = ac()
  const ts = c.getOutputTimestamp?.()
  if (ts && ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
    return ts.contextTime + (evTimeStamp - ts.performanceTime) / 1000
  }
  return c.currentTime - (c.outputLatency || c.baseLatency || 0) - (performance.now() - evTimeStamp) / 1000
}
