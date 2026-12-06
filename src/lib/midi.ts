// Web MIDI: MIDI-клавиатура (Chrome на компьютере и Android).
type Listener = (midi: number, on: boolean, vel: number) => void
const listeners = new Set<Listener>()
let started = false
let devices: string[] = []
const devListeners = new Set<(d: string[]) => void>()

export const midiSupported = () => typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator

export async function startMidi(): Promise<string[]> {
  if (!midiSupported()) return []
  if (started) return devices
  started = true
  try {
    const access = await navigator.requestMIDIAccess()
    const bind = () => {
      devices = []
      access.inputs.forEach(inp => {
        devices.push(inp.name || 'MIDI')
        inp.onmidimessage = e => {
          const d = e.data
          if (!d || d.length < 3) return
          const cmd = d[0] & 0xf0
          if (cmd === 0x90 && d[2] > 0) listeners.forEach(l => l(d[1], true, d[2] / 127))
          else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) listeners.forEach(l => l(d[1], false, 0))
        }
      })
      devListeners.forEach(l => l(devices))
    }
    bind()
    access.onstatechange = bind
  } catch { started = false }
  return devices
}

export function onMidi(l: Listener) { listeners.add(l); return () => { listeners.delete(l) } }
export function onMidiDevices(l: (d: string[]) => void) { devListeners.add(l); l(devices); return () => { devListeners.delete(l) } }
