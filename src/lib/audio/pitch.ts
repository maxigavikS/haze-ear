// Распознавание высоты голоса (алгоритм YIN) с микрофона.
import { ac } from './engine'

export function yin(buf: Float32Array, sr: number, minF = 60, maxF = 1100, threshold = 0.15): { freq: number; clarity: number } | null {
  const maxTau = Math.min(Math.floor(sr / minF), Math.floor(buf.length / 2))
  const minTau = Math.max(2, Math.floor(sr / maxF))
  const W = buf.length - maxTau
  const d = new Float32Array(maxTau + 1)
  for (let tau = 1; tau <= maxTau; tau++) {
    let s = 0
    for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; s += x * x }
    d[tau] = s
  }
  // нормированная разность
  const cmnd = new Float32Array(maxTau + 1)
  cmnd[0] = 1
  let run = 0
  for (let tau = 1; tau <= maxTau; tau++) { run += d[tau]; cmnd[tau] = run ? (d[tau] * tau) / run : 1 }
  let tau = -1
  for (let t = minTau; t <= maxTau; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= maxTau && cmnd[t + 1] < cmnd[t]) t++
      tau = t
      break
    }
  }
  if (tau < 0) return null
  // параболическая интерполяция
  const x0 = tau > 1 ? cmnd[tau - 1] : cmnd[tau]
  const x2 = tau < maxTau ? cmnd[tau + 1] : cmnd[tau]
  const denom = x0 + x2 - 2 * cmnd[tau]
  const better = denom !== 0 ? tau + (x0 - x2) / (2 * denom) : tau
  return { freq: sr / better, clarity: 1 - cmnd[tau] }
}

export interface Mic {
  read(): { freq: number | null; rms: number }
  stop(): void
}

export async function startMic(): Promise<Mic> {
  const c = ac()
  if (c.state !== 'running') await c.resume()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  })
  const src = c.createMediaStreamSource(stream)
  const an = c.createAnalyser()
  an.fftSize = 2048
  src.connect(an)
  const buf = new Float32Array(an.fftSize)
  return {
    read() {
      an.getFloatTimeDomainData(buf)
      let s = 0
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]
      const r = Math.sqrt(s / buf.length)
      if (r < 0.008) return { freq: null, rms: r }
      const res = yin(buf, c.sampleRate)
      return { freq: res && res.clarity > 0.75 ? res.freq : null, rms: r }
    },
    stop() {
      src.disconnect()
      stream.getTracks().forEach(t => t.stop())
    },
  }
}
