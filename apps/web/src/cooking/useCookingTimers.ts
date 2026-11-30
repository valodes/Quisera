import { readonly, ref } from 'vue'

export type CookingTimer = {
  id: number
  recipeKey: string | null
  label: string
  totalSeconds: number
  remainingSeconds: number
  endsAtMs: number | null
  running: boolean
  done: boolean
}

const TIMERS_STORAGE_KEY = 'quisera:cooking-timers-v1'

let sharedAudioCtx: AudioContext | null = null
let sharedChimeAudio: HTMLAudioElement | null = null
let chimeAudioUnlocked = false
let cachedChimeWavUri: string | null = null
let alarmRepeatTimers: number[] = []

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0)
  }
  return window.btoa(binary)
}

/**
 * Synthesize a warm 3-note chime (A5 -> C6 -> E6) as an inline 16-bit PCM WAV data URI.
 * Using HTMLAudioElement with a real media stream bypasses iPadOS/iOS Safari's
 * Web Audio ringer-switch mute and stays playable after long timers once unlocked.
 */
export function buildChimeWavDataUri(): string {
  if (cachedChimeWavUri) return cachedChimeWavUri
  const sampleRate = 22050
  const durationSec = 0.85
  const totalSamples = Math.floor(sampleRate * durationSec)
  const buffer = new ArrayBuffer(44 + totalSamples * 2)
  const view = new DataView(buffer)

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i))
    }
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + totalSamples * 2, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeAscii(36, 'data')
  view.setUint32(40, totalSamples * 2, true)

  const notes = [
    { start: 0.0, len: 0.28, freq: 880 },
    { start: 0.2, len: 0.28, freq: 1046.5 },
    { start: 0.4, len: 0.42, freq: 1318.5 },
  ]

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate
    let sample = 0
    for (const note of notes) {
      const local = t - note.start
      if (local < 0 || local > note.len) continue
      const attack = Math.min(1, local / 0.012)
      const decay = Math.exp((-local / note.len) * 4.2)
      const env = attack * decay
      const wave =
        Math.sin(2 * Math.PI * note.freq * local) * 0.72 +
        Math.sin(2 * Math.PI * note.freq * 2 * local) * 0.2
      sample += wave * env * 0.55
    }
    const clamped = Math.max(-1, Math.min(1, sample))
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true)
  }

  cachedChimeWavUri = `data:audio/wav;base64,${encodeBase64(new Uint8Array(buffer))}`
  return cachedChimeWavUri
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') return sharedAudioCtx
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return null
  try {
    sharedAudioCtx = new AudioCtx()
    return sharedAudioCtx
  } catch {
    return null
  }
}

/**
 * Must be called synchronously inside a user gesture (click / tap) so iPadOS/iOS Safari
 * unlocks both the HTMLAudioElement and the shared AudioContext for later timer playback.
 */
function unlockTimerAudio() {
  if (typeof window === 'undefined') return
  try {
    const ctx = getAudioContext()
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {})
      }
      const silent = ctx.createBuffer(1, 1, 22050)
      const source = ctx.createBufferSource()
      source.buffer = silent
      source.connect(ctx.destination)
      source.start(0)
    }
  } catch {
    // Ignore audio context restrictions.
  }

  if (typeof Audio === 'undefined') return
  try {
    if (!sharedChimeAudio) {
      sharedChimeAudio = new Audio(buildChimeWavDataUri())
      sharedChimeAudio.preload = 'auto'
      sharedChimeAudio.setAttribute('playsinline', '')
    }
    if (!chimeAudioUnlocked) {
      const audio = sharedChimeAudio
      audio.muted = true
      const playPromise = audio.play()
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            audio.pause()
            audio.currentTime = 0
            audio.muted = false
            chimeAudioUnlocked = true
          })
          .catch(() => {
            audio.muted = false
          })
      } else {
        audio.pause()
        audio.currentTime = 0
        audio.muted = false
        chimeAudioUnlocked = true
      }
    }
  } catch {
    // Ignore media element restrictions.
  }
}

function playWebAudioFallback() {
  try {
    const ctx = getAudioContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
    const now = ctx.currentTime
    for (const [offset, freq] of [
      [0, 880],
      [0.2, 1046.5],
      [0.4, 1318.5],
    ] as const) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + offset)
      gain.gain.setValueAtTime(0.32, now + offset)
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.3)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + offset)
      osc.stop(now + offset + 0.32)
    }
  } catch {
    // Ignore audio context restrictions if blocked by browser autoplay policy.
  }
}

function playSingleChime() {
  if (typeof window === 'undefined') return
  try {
    navigator.vibrate?.([220, 120, 220, 120, 320])
  } catch {
    // Vibration API unavailable.
  }

  if (typeof Audio !== 'undefined') {
    try {
      if (!sharedChimeAudio) {
        sharedChimeAudio = new Audio(buildChimeWavDataUri())
        sharedChimeAudio.preload = 'auto'
        sharedChimeAudio.setAttribute('playsinline', '')
      }
      sharedChimeAudio.muted = false
      sharedChimeAudio.volume = 1
      sharedChimeAudio.currentTime = 0
      const playPromise = sharedChimeAudio.play()
      if (playPromise && typeof playPromise.catch === 'function') {
        void playPromise.catch(() => {
          playWebAudioFallback()
        })
        return
      }
      return
    } catch {
      // Fall through to Web Audio.
    }
  }
  playWebAudioFallback()
}

function stopAlarmRepeats() {
  if (typeof window === 'undefined') return
  for (const id of alarmRepeatTimers) {
    window.clearTimeout(id)
  }
  alarmRepeatTimers = []
  if (sharedChimeAudio) {
    try {
      sharedChimeAudio.pause()
      sharedChimeAudio.currentTime = 0
    } catch {
      // Ignore pause errors.
    }
  }
}

function playCompletionChime() {
  stopAlarmRepeats()
  playSingleChime()
  if (typeof window === 'undefined') return
  for (const delayMs of [1600, 3200]) {
    const id = window.setTimeout(() => {
      if (globalTimers.value.some((t) => t.done)) {
        playSingleChime()
      }
    }, delayMs)
    alarmRepeatTimers.push(id)
  }
}

export function formatCountdown(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function loadStoredTimers(): { list: CookingTimer[]; maxId: number } {
  if (typeof window === 'undefined') return { list: [], maxId: 0 }
  try {
    const raw = window.localStorage.getItem(TIMERS_STORAGE_KEY)
    if (!raw) return { list: [], maxId: 0 }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return { list: [], maxId: 0 }
    const now = Date.now()
    let maxId = 0
    const list: CookingTimer[] = []

    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue
      const r = entry as Record<string, unknown>
      const id = typeof r['id'] === 'number' ? r['id'] : 0
      const label = typeof r['label'] === 'string' ? r['label'] : 'Minuteur'
      const totalSeconds = typeof r['totalSeconds'] === 'number' ? r['totalSeconds'] : 60
      let remainingSeconds =
        typeof r['remainingSeconds'] === 'number' ? r['remainingSeconds'] : totalSeconds
      let running = Boolean(r['running'])
      let done = Boolean(r['done'])
      const endsAtMs = typeof r['endsAtMs'] === 'number' ? r['endsAtMs'] : null
      const recipeKey = typeof r['recipeKey'] === 'string' ? r['recipeKey'] : null

      if (id <= 0) continue
      if (id > maxId) maxId = id

      if (running && endsAtMs !== null) {
        const left = Math.max(0, Math.ceil((endsAtMs - now) / 1000))
        remainingSeconds = left
        if (left <= 0) {
          running = false
          done = true
        }
      }

      list.push({
        id,
        recipeKey,
        label,
        totalSeconds,
        remainingSeconds,
        endsAtMs: running ? endsAtMs : null,
        running,
        done,
      })
    }

    return { list, maxId }
  } catch {
    return { list: [], maxId: 0 }
  }
}

const initialTimers = loadStoredTimers()
const globalTimers = ref<CookingTimer[]>(initialTimers.list)
let nextTimerId = initialTimers.maxId + 1
let globalTicker: number | null = null

function persistTimers() {
  if (typeof window === 'undefined') return
  try {
    if (globalTimers.value.length === 0) {
      window.localStorage.removeItem(TIMERS_STORAGE_KEY)
    } else {
      window.localStorage.setItem(TIMERS_STORAGE_KEY, JSON.stringify(globalTimers.value))
    }
  } catch {
    // Ignore storage quota errors
  }
}

function tickGlobalTimers() {
  const now = Date.now()
  let anyRunning = false
  let anyFinishedNow = false

  globalTimers.value = globalTimers.value.map((timer) => {
    if (!timer.running || timer.done) return timer
    const remaining =
      timer.endsAtMs !== null
        ? Math.max(0, Math.ceil((timer.endsAtMs - now) / 1000))
        : Math.max(0, timer.remainingSeconds - 1)
    if (remaining <= 0) {
      anyFinishedNow = true
      return { ...timer, remainingSeconds: 0, endsAtMs: null, running: false, done: true }
    }
    anyRunning = true
    return { ...timer, remainingSeconds: remaining }
  })

  if (anyFinishedNow) {
    persistTimers()
    playCompletionChime()
  }
  if (!anyRunning && globalTicker !== null && typeof window !== 'undefined') {
    window.clearInterval(globalTicker)
    globalTicker = null
  }
}

function ensureGlobalTicker() {
  if (typeof window === 'undefined' || globalTicker !== null) return
  if (!globalTimers.value.some((t) => t.running && !t.done)) return
  globalTicker = window.setInterval(tickGlobalTimers, 1000)
}

if (typeof window !== 'undefined') {
  ensureGlobalTicker()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && globalTimers.value.some((t) => t.running)) {
      tickGlobalTimers()
    }
  })
  window.addEventListener('storage', (event) => {
    if (event.key !== TIMERS_STORAGE_KEY) return
    const loaded = loadStoredTimers()
    globalTimers.value = loaded.list
    if (loaded.maxId >= nextTimerId) nextTimerId = loaded.maxId + 1
    if (loaded.list.some((t) => t.running && !t.done)) ensureGlobalTicker()
  })
}

export function useCookingTimers() {
  function uniqueTimerLabel(rawLabel: string): string {
    const base = rawLabel.trim() || 'Minuteur'
    const existing = new Set(globalTimers.value.map((t) => t.label))
    if (!existing.has(base)) return base
    let suffix = 2
    while (existing.has(`${base} #${suffix}`)) {
      suffix += 1
    }
    return `${base} #${suffix}`
  }

  function startTimer(label: string, minutes: number, recipeKey: string | null = null) {
    unlockTimerAudio()
    const cleanLabel = uniqueTimerLabel(label)
    const totalSeconds = Math.max(1, Math.round(minutes * 60))
    const id = nextTimerId
    nextTimerId += 1
    globalTimers.value = [
      ...globalTimers.value,
      {
        id,
        recipeKey,
        label: cleanLabel,
        totalSeconds,
        remainingSeconds: totalSeconds,
        endsAtMs: Date.now() + totalSeconds * 1000,
        running: true,
        done: false,
      },
    ]
    persistTimers()
    ensureGlobalTicker()
    return id
  }

  function togglePause(id: number) {
    unlockTimerAudio()
    const now = Date.now()
    globalTimers.value = globalTimers.value.map((timer) => {
      if (timer.id !== id || timer.done) return timer
      if (timer.running) {
        const remaining =
          timer.endsAtMs !== null
            ? Math.max(1, Math.ceil((timer.endsAtMs - now) / 1000))
            : timer.remainingSeconds
        return { ...timer, remainingSeconds: remaining, endsAtMs: null, running: false }
      }
      return {
        ...timer,
        endsAtMs: now + timer.remainingSeconds * 1000,
        running: true,
      }
    })
    persistTimers()
    if (globalTimers.value.some((t) => t.running)) ensureGlobalTicker()
    else if (globalTicker !== null && typeof window !== 'undefined') {
      window.clearInterval(globalTicker)
      globalTicker = null
    }
  }

  function addMinute(id: number) {
    unlockTimerAudio()
    const now = Date.now()
    globalTimers.value = globalTimers.value.map((timer) => {
      if (timer.id !== id) return timer
      const nextRemaining = timer.remainingSeconds + 60
      return {
        ...timer,
        totalSeconds: timer.totalSeconds + 60,
        remainingSeconds: nextRemaining,
        endsAtMs: now + nextRemaining * 1000,
        done: false,
        running: true,
      }
    })
    if (!globalTimers.value.some((t) => t.done)) stopAlarmRepeats()
    persistTimers()
    ensureGlobalTicker()
  }

  function dismissTimer(id: number) {
    globalTimers.value = globalTimers.value.filter((timer) => timer.id !== id)
    if (!globalTimers.value.some((t) => t.done)) stopAlarmRepeats()
    persistTimers()
    if (
      !globalTimers.value.some((t) => t.running) &&
      globalTicker !== null &&
      typeof window !== 'undefined'
    ) {
      window.clearInterval(globalTicker)
      globalTicker = null
    }
  }

  function clearTimersForRecipe(recipeKey: string) {
    globalTimers.value = globalTimers.value.filter(
      (timer) => timer.recipeKey !== null && timer.recipeKey !== recipeKey,
    )
    if (!globalTimers.value.some((t) => t.done)) stopAlarmRepeats()
    persistTimers()
    if (
      !globalTimers.value.some((t) => t.running) &&
      globalTicker !== null &&
      typeof window !== 'undefined'
    ) {
      window.clearInterval(globalTicker)
      globalTicker = null
    }
  }

  return {
    timers: readonly(globalTimers),
    startTimer,
    togglePause,
    addMinute,
    dismissTimer,
    clearTimersForRecipe,
  }
}
