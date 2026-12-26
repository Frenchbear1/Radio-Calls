/** Microphone, speech recognition and hearing yourself. Every failure becomes a MicError with words fit for the screen. */
import { stopSpeaking } from './speak.ts'
import { context, running, setSession } from './radio.ts'

export type MicProblem = 'denied' | 'no-mic' | 'busy' | 'insecure' | 'in-app' | 'unsupported' | 'service' | 'network'
export class MicError extends Error {
  code: MicProblem
  constructor(code: MicProblem, message: string) { super(message); this.name = 'MicError'; this.code = code }
}
const WORDS: Record<MicProblem, string> = {
  denied: 'Microphone access is off for this site. Turn it on in your browser settings, or type your calls.',
  'no-mic': 'No microphone was found. Connect one, or type your calls.',
  busy: 'Another app is using the microphone. Close it and try again, or type your calls.',
  insecure: 'The microphone only works on a secure (https) address. You can type your calls here.',
  'in-app': 'This app’s built-in browser can’t use the microphone. Open the page in Safari or Chrome, or type your calls.',
  unsupported: 'This browser can’t turn speech into text. Use Safari, Chrome or Edge to talk, or type your calls here.',
  service: 'Speech recognition is off on this device. On iPhone or iPad, turn on Dictation in Settings, General, Keyboard. Or type your calls.',
  network: 'Speech recognition needs an internet connection. Type your calls while you’re offline.',
}
const fail = (c: MicProblem) => new MicError(c, WORDS[c])

/* ---------- what this device can do ---------- */

interface Alt { transcript: string; confidence: number }
interface Result { isFinal: boolean; length: number; [i: number]: Alt }
interface Rec extends EventTarget {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number
  start(): void; stop(): void; abort(): void
  onresult: ((e: { results: { length: number; [i: number]: Result } }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null; onstart: (() => void) | null
  onspeechstart: (() => void) | null; onspeechend: (() => void) | null
}
const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent)
const Engine = () => (typeof window === 'undefined' ? undefined : (window as unknown as Record<string, (new () => Rec) | undefined>).SpeechRecognition ?? (window as unknown as Record<string, (new () => Rec) | undefined>).webkitSpeechRecognition)
const isIOS = () => /iP(hone|ad|od)/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1)
const isAndroid = () => /Android/.test(ua())
const isInApp = () => /FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|Snapchat|LinkedInApp|Twitter|GSA\/|; wv\)/.test(ua())
/**
 * iOS and Android hand the microphone to one user at a time: opening it for a level meter silently starves the
 * recogniser. Only desktop Chrome and Edge are known to run both, so everywhere else recognition has it alone.
 */
const canShare = () => !isIOS() && !isAndroid() && /Chrom(e|ium)\//.test(ua())

/** The last hard failure, remembered so the interface can offer typing straight away. Cleared by a call that works. */
let known: MicProblem | undefined

export interface MicSupport { recording: boolean; recognition: 'live' | 'none'; reason?: string; problem?: MicProblem; /** level meter, playback and sidetone can run while recognising */ meter: boolean }
export function micSupport(): MicSupport {
  const secure = typeof window !== 'undefined' && window.isSecureContext, media = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const none = (p: MicProblem, recording = false): MicSupport => ({ recording, recognition: 'none', reason: WORDS[p], problem: p, meter: recording })
  if (!secure) return none('insecure')
  if (known === 'denied' || known === 'no-mic') return none(known)
  const recording = media && typeof MediaRecorder !== 'undefined'
  if (!Engine()) return isInApp() ? none('in-app') : none('unsupported', recording)
  if (known === 'service') return none(isInApp() ? 'in-app' : 'service', recording)
  return { recording: recording && canShare(), recognition: 'live', meter: canShare() }
}
/** Ask again after the person has changed a setting. */
export function resetMic(): void { known = undefined }

/* ---------- raw microphone ---------- */

export async function openMic(onLevel?: (v: number) => void, sidetone = 0): Promise<{ stream: MediaStream; close(): void }> {
  if (!window.isSecureContext) throw fail('insecure')
  if (!navigator.mediaDevices?.getUserMedia) throw fail(isInApp() ? 'in-app' : 'unsupported')
  setSession('play-and-record')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
  } catch (e) {
    setSession('playback')
    const n = (e as DOMException).name
    if (n === 'NotAllowedError' || n === 'SecurityError') { known = 'denied'; throw fail('denied') }
    if (n === 'NotFoundError' || n === 'OverconstrainedError') { known = 'no-mic'; throw fail('no-mic') }
    throw fail('busy')
  }
  const nodes: AudioNode[] = []
  let raf = 0
  if (onLevel || sidetone) try {
    if (await running()) {
      const c = context(), src = c.createMediaStreamSource(stream), an = c.createAnalyser()
      an.fftSize = 512; src.connect(an); nodes.push(src, an)
      if (sidetone) {
        const hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain()
        hp.type = 'highpass'; hp.frequency.value = 300; lp.type = 'lowpass'; lp.frequency.value = 3400; g.gain.value = Math.min(0.5, sidetone)
        src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(c.destination); nodes.push(hp, lp, g)
      }
      if (onLevel) {
        const d = new Float32Array(512); let v = 0
        const tick = () => { an.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; const n = Math.min(1, Math.sqrt(s / 512) * 7); v = n > v ? n : v * 0.85 + n * 0.15; onLevel(v); raf = requestAnimationFrame(tick) }
        tick()
      }
    }
  } catch { /* the meter is decoration */ }
  return { stream, close() { cancelAnimationFrame(raf); nodes.forEach(n => n.disconnect()); stream.getTracks().forEach(t => t.stop()); onLevel?.(0) } }
}

export function startRecorder(stream: MediaStream): { stop(): Promise<Blob> } {
  // mp4 first: Safari can't decode Chrome's webm, and an exported take should play anywhere.
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t))
  const r = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 64000 }), chunks: Blob[] = []
  r.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  const ended = new Promise<Blob>(ok => { r.onstop = r.onerror = () => ok(new Blob(chunks, { type: (r.mimeType || mime || 'audio/mp4').split(';')[0] })) })
  r.start(250)
  return { async stop() { if (r.state !== 'inactive') r.stop(); return Promise.race([ended, new Promise<Blob>(ok => setTimeout(() => ok(new Blob(chunks, { type: r.mimeType.split(';')[0] })), 1500))]) } }
}

/* ---------- a call ---------- */

export interface Heard { transcript: string; alternatives: string[]; durationMs: number; recording?: Blob; /** why the transcript may be empty */ problem?: MicProblem; message?: string }
export interface ListenSession { stop(): Promise<Heard>; cancel(): void }
export interface ListenOptions {
  onLevel: (v: number) => void
  onPartial?: (t: string) => void
  /** keep a recording so the learner can hear themselves, where the device allows it */
  record?: boolean
  /** hear yourself while talking, 0 to 0.5. Headphones only. Off unless asked for. */
  sidetone?: number
}

/** Several takes on the same call: the best one, then the same with one stretch swapped for a runner-up. */
export function combine(segments: string[][], max = 8): string[] {
  const clean = (a: string[]) => a.join(' ').replace(/\s+/g, ' ').trim()
  const top = segments.map(s => s[0] ?? ''), out = [clean(top)]
  for (let rank = 1; rank < 5; rank++) segments.forEach((s, i) => { if (s[rank]) out.push(clean(top.map((t, k) => (k === i ? s[rank] : t)))) })
  return [...new Set(out)].filter(Boolean).slice(0, max)
}

let active: { cancel(): void } | undefined

/** Start listening. Call it from the press itself. Rejects with a MicError if it can't start; stop() never rejects. */
export async function listen(o: ListenOptions): Promise<ListenSession> {
  active?.cancel()
  stopSpeaking()
  known = undefined // pressing again is how people check a setting they've just changed
  const E = Engine(), support = micSupport()
  if (!window.isSecureContext) throw fail('insecure')
  if (!E && !support.recording) throw fail(support.problem ?? 'unsupported')
  const recognise = !!E && support.recognition === 'live'
  const share = !recognise || canShare()
  const began = performance.now()
  let mic: Awaited<ReturnType<typeof openMic>> | undefined, recorder: ReturnType<typeof startRecorder> | undefined
  let over = false, problem: MicProblem | undefined

  if (share) {
    try {
      mic = await openMic(o.onLevel, o.sidetone)
      if (o.record || !recognise) recorder = startRecorder(mic.stream)
    } catch (e) { if (!recognise || (e as MicError).code === 'denied' || (e as MicError).code === 'no-mic') { mic?.close(); throw e } }
  } else setSession('play-and-record')

  /* recognition, restarted for as long as the key is held */
  const settled: string[][] = []
  let current: string[][] = [], rec: Rec | undefined, holding = true, restarts = 0
  let started = () => {}, startFailed = (_: MicError) => {}, ended = () => {}
  const first = new Promise<void>((ok, no) => { started = ok; startFailed = no })
  let pulse = 0, talking = false, lastWords = 0
  const text = () => combine([...settled, ...current], 1)[0] ?? ''

  const begin = () => {
    if (!E) return
    const r = rec = new E()
    r.lang = 'en-US'; r.interimResults = true; r.maxAlternatives = 5
    // Android Chrome repeats itself in continuous mode, so there it's one phrase at a time and straight back in.
    r.continuous = !isAndroid()
    r.onstart = () => started()
    r.onspeechstart = () => { talking = true }
    r.onspeechend = () => { talking = false }
    r.onresult = e => {
      if (rec !== r) return
      started(); restarts = 0; known = undefined; lastWords = performance.now()
      const all: { alts: string[]; done: boolean }[] = []
      for (let i = 0; i < e.results.length; i++) { const x = e.results[i], a: string[] = []; for (let k = 0; k < x.length; k++) a.push(x[k].transcript.trim()); all.push({ alts: a, done: x.isFinal }) }
      current = all.map(x => x.alts)
      o.onPartial?.(text())
      if (!holding && all.length && all.every(x => x.done)) ended()
    }
    r.onerror = e => {
      const p: MicProblem | undefined = ({ 'not-allowed': 'denied', 'service-not-allowed': 'service', 'audio-capture': 'no-mic', network: 'network', 'language-not-supported': 'service' } as Record<string, MicProblem>)[e.error]
      if (!p) return // no-speech and aborted are normal: onend follows
      problem = p; if (p !== 'network') known = p
      startFailed(fail(p))
    }
    r.onend = () => {
      if (rec !== r) return
      settled.push(...current); current = []; talking = false
      // It gives up after a pause. Keep going while the key is down, but don't spin if it keeps failing.
      if (holding && !problem && restarts++ < 25) setTimeout(() => { if (holding && !over) try { begin() } catch { ended() } }, restarts > 3 ? 250 : 40)
      else ended()
    }
    r.start()
  }

  const clean = () => {
    over = true; holding = false; cancelAnimationFrame(pulse)
    mic?.close(); o.onLevel(0)
    if (active === session) active = undefined
    setTimeout(() => { if (!active) { setSession('playback'); running().catch(() => {}) } }, 60)
  }
  const session: ListenSession = {
    async stop() {
      if (over) return { transcript: '', alternatives: [], durationMs: 0 }
      const durationMs = Math.round(performance.now() - began)
      if (recognise && !problem) {
        // People let go on the last syllable. Listen a moment longer, then wait for the last words to settle.
        await new Promise(r => setTimeout(r, 220))
        const last = new Promise<void>(ok => { ended = ok })
        holding = false
        try { rec?.stop() } catch { ended() }
        await Promise.race([last, new Promise(r => setTimeout(r, 2200))])
      }
      const audio = recorder && await recorder.stop()
      const alternatives = combine([...settled, ...current])
      const r = rec; rec = undefined
      try { r?.abort() } catch { /* already finished */ }
      clean()
      const why = problem ?? (recognise ? undefined : 'unsupported')
      return { transcript: alternatives[0] ?? '', alternatives, durationMs, ...(audio?.size ? { recording: audio } : {}), ...(why && !alternatives.length ? { problem: why, message: WORDS[why] } : {}) }
    },
    cancel() { if (over) return; const r = rec; rec = undefined; try { r?.abort() } catch { /* already finished */ } void recorder?.stop(); clean() },
  }
  active = session

  if (recognise) {
    try {
      begin()
      // Some browsers never fire onstart; a refusal always arrives quickly or while the permission prompt is up.
      await Promise.race([first, new Promise(r => setTimeout(r, 1500))])
    } catch (e) {
      session.cancel()
      throw e instanceof MicError ? e : fail('busy')
    }
    if (!share) {
      // No level to read here, so show that we're hearing speech rather than pretending to measure it.
      const beat = () => { const t = performance.now(), on = talking || t - lastWords < 350; o.onLevel(on ? 0.38 + 0.2 * Math.abs(Math.sin(t / 130)) : 0.06); pulse = requestAnimationFrame(beat) }
      beat()
    }
  }
  return session
}
