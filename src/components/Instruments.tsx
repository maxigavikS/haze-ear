// Экранная клавиатура, пиано-ролл как в FL Studio и гитарный гриф.
import { useEffect, useRef } from 'react'
import { isBlack, noteName, pc, pcName } from '../lib/music'
import { useSettings } from '../lib/store'

export type KeyState = 'target' | 'sel' | 'ok' | 'bad' | 'given' | 'hint'

const KEYMAP = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';']

export function Piano({ lo, hi, states, onPress, labels = 'c', kbd = true }: {
  lo: number; hi: number; states?: Record<number, KeyState>; onPress?: (m: number) => void; labels?: 'none' | 'c' | 'all'; kbd?: boolean
}) {
  useSettings()
  const wrap = useRef<HTMLDivElement>(null)
  // начинаем с белой клавиши
  let start = lo
  while (isBlack(start)) start--
  let end = hi
  while (isBlack(end)) end++
  const whites: number[] = []
  for (let m = start; m <= end; m++) if (!isBlack(m)) whites.push(m)
  const kbBase = 12 * Math.ceil(start / 12) // первая «До» в диапазоне

  useEffect(() => {
    if (!kbd || !onPress) return
    const h = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      const i = KEYMAP.indexOf(e.key.toLowerCase())
      if (i >= 0) {
        const m = kbBase + i
        if (m >= start && m <= end) { e.preventDefault(); onPress(m) }
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [kbd, onPress, kbBase, start, end])

  // прокрутить к подсвеченной клавише
  useEffect(() => {
    const el = wrap.current?.querySelector('.k-target, .k-given') as HTMLElement | null
    if (el && wrap.current) wrap.current.scrollLeft = el.offsetLeft - wrap.current.clientWidth / 2 + 20
  }, [lo, hi, states])

  const label = (m: number) => (labels === 'all' || (labels === 'c' && pc(m) === 0) ? (pc(m) === 0 ? noteName(m) : pcName(m)) : '')
  const press = (m: number) => (e: React.PointerEvent) => { e.preventDefault(); onPress?.(m) }

  return (
    <div className="piano-wrap" ref={wrap}>
      <div className="piano" style={{ minWidth: whites.length * 38 }}>
        {whites.map(w => {
          const b = w + 1
          const hasBlack = isBlack(b) && b <= end
          return (
            <div key={w} className={`wk k-${states?.[w] ?? ''}`} onPointerDown={press(w)} role="button" aria-label={noteName(w)}>
              <span className="klabel">{label(w)}</span>
              {hasBlack && (
                <div className={`bk k-${states?.[b] ?? ''}`} onPointerDown={e => { e.stopPropagation(); press(b)(e) }} role="button" aria-label={noteName(b)}>
                  <span className="klabel">{labels === 'all' ? pcName(b) : ''}</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Вертикальная клавиатура как в пиано-ролле FL Studio: низ — низкие ноты, сетка справа. */
export function Roll({ lo, hi, highlight, onPress, states }: { lo: number; hi: number; highlight?: number; onPress?: (m: number) => void; states?: Record<number, KeyState> }) {
  useSettings()
  const rows: number[] = []
  for (let m = hi; m >= lo; m--) rows.push(m)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current?.querySelector('.r-hl') as HTMLElement | null
    if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.clientHeight / 2
  }, [highlight, lo, hi])
  return (
    <div className="roll" ref={ref}>
      {rows.map(m => (
        <div key={m} className={`rrow ${isBlack(m) ? 'rb' : 'rw'} ${pc(m) === 0 ? 'rc' : ''} ${m === highlight ? 'r-hl' : ''} k-${states?.[m] ?? ''}`} onPointerDown={() => onPress?.(m)}>
          <div className="rkey"><span>{pc(m) === 0 ? noteName(m) : ''}</span></div>
          <div className="rgrid">{m === highlight && <div className="rnote" />}</div>
        </div>
      ))}
    </div>
  )
}

export function Fretboard({ string, fret, frets }: { string: number; fret: number; frets: number }) {
  const W = 640, H = 180, padL = 38, top = 20
  const fw = (W - padL - 10) / (frets + 0.5)
  const sy = (s: number) => top + s * ((H - top * 2) / 5)
  const fx = (f: number) => padL + f * fw
  const dots = [3, 5, 7, 9, 15].filter(f => f <= frets)
  return (
    <svg className="fret" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${string + 1}-я струна, ${fret} лад`}>
      <rect x={padL} y={top - 6} width={W - padL - 10} height={H - top * 2 + 12} rx="6" fill="var(--fret-wood)" />
      {dots.map(f => <circle key={f} cx={fx(f) - fw / 2} cy={H / 2} r="5" fill="var(--fret-dot)" />)}
      {frets >= 12 && <><circle cx={fx(12) - fw / 2} cy={sy(1) + 14} r="5" fill="var(--fret-dot)" /><circle cx={fx(12) - fw / 2} cy={sy(4) - 14} r="5" fill="var(--fret-dot)" /></>}
      {Array.from({ length: frets + 1 }, (_, f) => <line key={f} x1={fx(f)} x2={fx(f)} y1={top - 6} y2={H - top + 6} stroke={f === 0 ? 'var(--ink)' : 'var(--fret-wire)'} strokeWidth={f === 0 ? 5 : 2} />)}
      {Array.from({ length: frets }, (_, f) => <text key={f} x={fx(f + 1) - fw / 2} y={H - 2} textAnchor="middle" fontSize="13" fill="var(--mute)">{f + 1}</text>)}
      {[0, 1, 2, 3, 4, 5].map(s => <line key={s} x1={padL - 8} x2={W - 10} y1={sy(s)} y2={sy(s)} stroke="var(--fret-string)" strokeWidth={1 + s * 0.45} />)}
      {['e', 'B', 'G', 'D', 'A', 'E'].map((n, s) => <text key={n + s} x={14} y={sy(s) + 5} fontSize="15" textAnchor="middle" fontWeight="600" fill="var(--mute)">{n}</text>)}
      <circle cx={fret === 0 ? padL - 14 : fx(fret) - fw / 2} cy={sy(string)} r="11" fill="var(--rose)" className="fret-dot-hl" />
    </svg>
  )
}
