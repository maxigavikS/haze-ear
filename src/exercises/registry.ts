import { EAR } from './ear'
import { PROD } from './prod'
import { KEYS, MELODY } from './keys'
import { VOICE } from './voice'
import { RHYTHM } from './rhythm'
import type { Exercise } from './types'
import { statsFor, type Attempt } from '../lib/store'

export const EXERCISES: Exercise[] = [...EAR.slice(0, 6), MELODY, ...EAR.slice(6), ...PROD, ...KEYS, ...VOICE, ...RHYTHM]
export const byId = (id: string) => EXERCISES.find(e => e.id === id)

/** Тренировка дня: ~10 минут из того, где ты слабее (и чего давно не делал). */
export function dailyPlan(attempts: Attempt[]): string[] {
  const scored = EXERCISES.filter(e => e.id !== 'range').map(e => {
    const s = statsFor(attempts, e.id)
    const last = [...attempts].reverse().find(a => a.e === e.id)?.t ?? 0
    const daysAgo = (Date.now() - last) / 86400000
    // слабые места весят больше; новые — средне; давние — чуть больше
    const weakness = s.n ? 1 - s.recentAcc : 0.45
    return { id: e.id, score: weakness + Math.min(daysAgo, 14) * 0.02 + Math.random() * 0.15, mic: !!e.mic }
  })
  scored.sort((a, b) => b.score - a.score)
  const pickN: string[] = []
  let mic = 0
  for (const s of scored) {
    if (s.mic && mic >= 1) continue
    if (s.mic) mic++
    pickN.push(s.id)
    if (pickN.length >= 5) break
  }
  // распевка в начале, если в плане есть голос
  return pickN
}
