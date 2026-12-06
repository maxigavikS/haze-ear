import { useEffect, useRef, useState } from 'react'
import { exportJSON, importJSON, resetAll, setSettings, useSettings, type Instrument } from '../lib/store'
import { loadPiano, playNotes, setVolume, unlock } from '../lib/audio/engine'
import { setUserLoop, hasUserLoop } from '../lib/audio/render'
import { midiSupported, onMidiDevices, startMidi } from '../lib/midi'
import { noteName } from '../lib/music'
import { LatencyCalibrator } from './Tap'
import { startSession } from './Session'

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return <div className="seg">{options.map(o => <button key={String(o.v)} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)}>{o.l}</button>)}</div>
}

export function Settings() {
  const s = useSettings()
  const [msg, setMsg] = useState<string | null>(null)
  const [devs, setDevs] = useState<string[]>([])
  const [loopName, setLoopName] = useState<string | null>(hasUserLoop() ? 'загружен' : null)
  const fileIn = useRef<HTMLInputElement>(null)
  const loopIn = useRef<HTMLInputElement>(null)
  useEffect(() => onMidiDevices(setDevs), [])

  const preview = async (inst: Instrument) => {
    await unlock()
    if (inst === 'piano') await loadPiano()
    playNotes([57, 60, 64, 67].map((m, i) => ({ midi: m, t: i * 0.18, dur: 1.2 - i * 0.18, inst })))
  }
  const download = () => {
    const blob = new Blob([exportJSON()], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `haze-ear-progress-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  return (
    <div className="settings fade-in">
      <h1 className="u page-title">Настройки</h1>

      <div className="card set">
        <h3 className="u">Вид</h3>
        <div className="set-row"><span>Тема</span><Seg value={s.theme} options={[{ v: 'dark', l: 'Тёмная' }, { v: 'light', l: 'Светлая' }]} onChange={v => setSettings({ theme: v })} /></div>
        <div className="set-row"><span>Названия нот</span><Seg value={s.noteNames} options={[{ v: 'en', l: 'C D E' }, { v: 'ru', l: 'До Ре Ми' }]} onChange={v => setSettings({ noteNames: v })} /></div>
        <div className="set-row"><span>Октавы<small>{s.octaveStyle === 'fl' ? 'C5 = средняя до (как в FL Studio)' : 'C4 = средняя до (научная)'}</small></span><Seg value={s.octaveStyle} options={[{ v: 'fl', l: 'Как в FL' }, { v: 'sci', l: 'Научная' }]} onChange={v => setSettings({ octaveStyle: v })} /></div>
      </div>

      <div className="card set">
        <h3 className="u">Звук</h3>
        <div className="set-row col"><span>Инструмент для слуховых упражнений</span>
          <Seg value={s.instrument} options={[{ v: 'piano', l: 'Пианино' }, { v: 'guitar', l: 'Гитара' }, { v: '808', l: '808' }, { v: 'sine', l: 'Синус' }]} onChange={v => { setSettings({ instrument: v }); preview(v) }} />
        </div>
        <div className="set-row"><span>Эталонное A<small>Ля первой октавы</small></span>
          <div className="stepper">
            <button onClick={() => setSettings({ a4: Math.max(415, s.a4 - 1) })}>−</button>
            <b>{s.a4} Гц</b>
            <button onClick={() => setSettings({ a4: Math.min(466, s.a4 + 1) })}>+</button>
            {s.a4 !== 440 && <button className="pill" onClick={() => setSettings({ a4: 440 })}>440</button>}
          </div>
        </div>
        <div className="set-row"><span>Громкость</span><input type="range" min={0} max={1} step={0.01} value={s.volume} onChange={e => { const v = Number(e.target.value); setSettings({ volume: v }); setVolume(v) }} /></div>
        <div className="set-row"><span>Звуки отклика<small>Мягкий сигнал на верный/неверный ответ</small></span><Seg value={s.feedbackSounds ? 1 : 0} options={[{ v: 1, l: 'Вкл' }, { v: 0, l: 'Выкл' }]} onChange={v => setSettings({ feedbackSounds: !!v })} /></div>
        <div className="set-row col"><span>Свой луп для упражнений на сведение<small>Бит или акапелла (mp3/wav) — будет попадаться в EQ, компрессии, сатурации и др. Хранится до перезагрузки страницы.</small></span>
          <div className="row-btns"><button className="pill" onClick={() => loopIn.current?.click()}>{loopName ? `Загружен: ${loopName}` : 'Загрузить файл'}</button></div>
          <input ref={loopIn} type="file" accept="audio/*" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) { await unlock(); try { setLoopName(await setUserLoop(f)) } catch { setLoopName(null); setMsg('Не удалось прочитать аудиофайл') } } }} />
        </div>
      </div>

      <div className="card set">
        <h3 className="u">Тренировки</h3>
        <div className="set-row"><span>Автоматически поднимать уровень<small>После 5 верных ответов подряд</small></span><Seg value={s.autoLevel ? 1 : 0} options={[{ v: 1, l: 'Да' }, { v: 0, l: 'Нет' }]} onChange={v => setSettings({ autoLevel: !!v })} /></div>
        <div className="set-row col"><span>Диапазон голоса<small>{s.voiceLow !== null ? `${noteName(s.voiceLow)} – ${noteName(s.voiceHigh!)}` : 'Не измерен — упражнения берут средний диапазон'}</small></span>
          <div className="row-btns"><button className="pill" onClick={() => startSession({ kind: 'free', ids: ['range'], mode: 'count', amount: 1, title: 'Тест диапазона' })}>Пройти тест</button></div>
        </div>
        <div className="set-row col"><span>Задержка для ритма: {s.latencyMs} мс<small>Bluetooth-наушники добавляют 100–250 мс. Для ритма лучше проводные. Постучи в щелчки — приложение учтёт задержку.</small></span>
          <LatencyCalibrator onDone={ms => setSettings({ latencyMs: ms })} />
        </div>
      </div>

      <div className="card set">
        <h3 className="u">MIDI-клавиатура</h3>
        {midiSupported() ? (
          <div className="set-row col"><span>{devs.length ? `Подключено: ${devs.join(', ')}` : 'Подключи клавиатуру по USB (на телефоне — через OTG-переходник) и нажми кнопку'}</span>
            <div className="row-btns"><button className="pill" onClick={async () => { const d = await startMidi(); setDevs(d); setMsg(d.length ? `Нашёл: ${d.join(', ')}` : 'Клавиатур не найдено') }}>Найти MIDI-клавиатуру</button></div>
          </div>
        ) : <p className="mute">Этот браузер не поддерживает Web MIDI. Открой приложение в Brave, Chrome или Edge.</p>}
      </div>

      <div className="card set">
        <h3 className="u">Прогресс</h3>
        <p className="mute small">Хранится только на этом устройстве. Чтобы перенести с телефона на комп — сохрани файл и открой его на другом устройстве.</p>
        <div className="row-btns">
          <button className="pill" onClick={download}>Сохранить в файл</button>
          <button className="pill" onClick={() => fileIn.current?.click()}>Загрузить из файла</button>
          <button className="pill danger" onClick={() => { if (confirm('Стереть всю статистику и уровни? Это нельзя отменить.')) resetAll() }}>Сбросить</button>
        </div>
        <input ref={fileIn} type="file" accept="application/json,.json" hidden onChange={async e => { const f = e.target.files?.[0]; if (f) setMsg(importJSON(await f.text()).message); e.target.value = '' }} />
      </div>

      {msg && <div className="toast" onClick={() => setMsg(null)}>{msg}</div>}
      <p className="footnote">haze.ear · пианино — Salamander Grand Piano (Alexander Holm, CC-BY 3.0) · остальное — синтез в браузере</p>
    </div>
  )
}
