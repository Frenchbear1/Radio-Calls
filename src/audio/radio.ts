/** The sound of a VHF AM receiver, in Web Audio. */
import type { Role } from '../core/types.ts'

type Session = { type: string }
const session = () => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { audioSession?: Session }).audioSession)
/** iOS 16.4+: 'playback' is heard with the ring switch on silent; 'play-and-record' keeps us alive while the mic is open. */
export function setSession(type: 'playback' | 'play-and-record' | 'auto') { const s = session(); if (s) try { s.type = type } catch { /* not ours to insist */ } }

let ctx: AudioContext | undefined
let noise: AudioBuffer | undefined
let keepAlive: HTMLAudioElement | undefined
let amount = 0.75, volume = 1

export function context(): AudioContext {
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!C) throw new Error('No Web Audio')
    ctx = new C({ latencyHint: 'interactive' })
    // Calls, Siri, unplugged headsets and backgrounding all suspend or "interrupt" the context.
    const wake = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && document.visibilityState === 'visible') ctx.resume().catch(() => {}) }
    ctx.addEventListener('statechange', () => setTimeout(wake, 150))
    document.addEventListener('visibilitychange', wake)
    navigator.mediaDevices?.addEventListener?.('devicechange', wake)
    window.addEventListener('pageshow', wake)
    // If iOS insists on a gesture, the next touch anywhere brings the sound back.
    for (const e of ['pointerup', 'touchend', 'keydown']) window.addEventListener(e, wake, { passive: true })
  }
  return ctx
}

/** 0.05 s of silence, looped, for iOS versions with no audioSession: puts the page in the category that ignores the ring switch. */
const silentWav = () => {
  const n = 400, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i) }
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true)
  return new Blob([b], { type: 'audio/wav' })
}

/** Call straight from a tap. Safe to call as often as you like. */
export async function unlock(): Promise<void> {
  try {
    setSession('playback')
    const c = context()
    const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start()
    if (!session() && 'ontouchend' in document && !keepAlive && /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent)) {
      keepAlive = new Audio(URL.createObjectURL(silentWav())); keepAlive.loop = true
      keepAlive.setAttribute('playsinline', ''); keepAlive.play().catch(() => { keepAlive = undefined })
    }
    await running()
  } catch { /* no audio on this device: captions still work */ }
}

/** True once sound can really come out. Never hangs. */
export async function running(): Promise<boolean> {
  const c = context()
  if (c.state === 'running') return true
  await Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 700))])
  return (c.state as string) === 'running'
}

/** 0 = clean studio voice, 1 = scratchy. */
export const setRadioAmount = (a: number) => { amount = Math.min(1, Math.max(0, a)) }
export const getRadioAmount = () => amount
export const setVolume = (v: number) => { volume = Math.min(1.5, Math.max(0, v)) }

interface Tone { lo: number; hi: number; drive: number; hiss: number; clicks: boolean; wobble?: number }
const BASE: Tone = { lo: 320, hi: 3300, drive: 1, hiss: 1, clicks: true }
const TONES: Partial<Record<Role | 'auto', Partial<Tone>>> = {
  /** A transmitter that never stops, fed by a computer: thin, level, no push-to-talk clicks. */
  auto: { lo: 480, hi: 2700, drive: 0.5, hiss: 0.9, clicks: false },
  atis: { drive: 0.7, hiss: 0.8 }, ground: { lo: 360, hiss: 0.7 }, tower: { hiss: 0.6, hi: 3500 }, clearance: { hiss: 0.7 },
  approach: { hiss: 0.9 }, departure: { hiss: 0.9 }, center: { hiss: 1.7, hi: 3000, wobble: 0.14 }, fss: { hiss: 1.9, hi: 2900, wobble: 0.18 },
  unicom: { hiss: 1.3, lo: 400 }, traffic: { drive: 1.5, hiss: 1.4, lo: 420, hi: 3100, wobble: 0.1 }, guard: { hiss: 1.7, drive: 1.3 },
  oceanic: { hiss: 2.4, hi: 2700, lo: 420, wobble: 0.3 }, ramp: { lo: 380 }, company: { hiss: 1.1 },
  crew: { lo: 180, hi: 5200, drive: 0.5, hiss: 0, clicks: false }, pilot: { drive: 1.2, hiss: 0.8 },
}

const curves = new Map<number, Float32Array<ArrayBuffer>>()
function curve(drive: number) {
  const k = Math.round(drive * 20)
  let c = curves.get(k)
  if (!c) {
    const d = 1 + k / 20 * 4
    c = new Float32Array(1025)
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * d + 0.06) / Math.tanh(d) - 0.06 / d }
    curves.set(k, c)
  }
  return c
}
function hiss(c: AudioContext) {
  if (noise?.sampleRate === c.sampleRate) return noise
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.5
  return noise
}

export interface Playing { done: Promise<void>; stop(): void }

/** Play finished samples as a transmission. Resolves when the squelch closes. */
export function transmit(data: Float32Array, rate: number, role: Role | 'auto', onLevel?: (v: number) => void): Playing {
  const c = context(), t: Tone = { ...BASE, ...TONES[role] }, a = amount
  const buf = c.createBuffer(1, Math.max(1, data.length), rate)
  buf.getChannelData(0).set(data)
  const nodes: AudioNode[] = []
  const add = <T extends AudioNode>(n: T) => { nodes.push(n); return n }
  const eq = (type: BiquadFilterType, f: number, q = 0.707, g = 0) => { const b = add(c.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b }
  const chain = (...n: AudioNode[]) => { n.reduce((x, y) => (x.connect(y), y)); return n[n.length - 1] }

  // The band widens as amount falls, so turning it down is a smooth change.
  const mix = Math.pow(a, 0.6), lo = 80 + (t.lo - 80) * mix, hi = 7600 - (7600 - t.hi) * mix
  const src = add(c.createBufferSource()); src.buffer = buf
  const pre = add(c.createGain()); pre.gain.value = 1.3
  const shape = add(c.createWaveShaper()); shape.curve = curve(t.drive * a)
  const comp = add(c.createDynamicsCompressor())
  comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 1.5 + 4 * a; comp.attack.value = 0.004; comp.release.value = 0.12
  const voice = add(c.createGain()); voice.gain.value = 0.8 / (1 + t.drive * a * 0.9)
  chain(src, pre, eq('highpass', lo), eq('highpass', lo * 0.9), eq('peaking', 1900, 0.9, 5 * a), shape, eq('lowpass', hi), eq('lowpass', hi * 1.05), comp, voice)

  const out = add(c.createGain()); out.gain.value = volume
  const safety = add(c.createDynamicsCompressor()); safety.threshold.value = -4; safety.ratio.value = 16; safety.attack.value = 0.001
  chain(voice, out, safety, c.destination)

  const lead = t.clicks ? 0.07 + 0.05 * a : 0, tail = t.clicks ? 0.06 + 0.1 * a : 0
  const t0 = c.currentTime + 0.03, t1 = t0 + lead, t2 = t1 + buf.duration, t3 = t2 + tail
  if (t.hiss && a > 0.01) {
    const n = add(c.createBufferSource()); n.buffer = hiss(c); n.loop = true
    const g = add(c.createGain()), bed = 0.028 * t.hiss * a
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(bed * 1.6, t0 + 0.006); g.gain.setTargetAtTime(bed, t1, 0.05)
    // Carrier drops, receiver hisses for a moment, squelch shuts.
    g.gain.setValueAtTime(bed, t2 + 0.02); g.gain.linearRampToValueAtTime(0.16 * a, t2 + 0.03); g.gain.setValueAtTime(0.16 * a, t3 - 0.008); g.gain.linearRampToValueAtTime(0, t3)
    chain(n, eq('bandpass', 1500, 0.5), g, out); n.start(t0, Math.random()); n.stop(t3 + 0.02)
    if (t.wobble) { // distance: slow, slight fading
      const l = add(c.createOscillator()), lg = add(c.createGain()); l.frequency.value = 0.6 + Math.random() * 0.8; lg.gain.value = voice.gain.value * t.wobble * a
      chain(l, lg); lg.connect(voice.gain); l.start(t0); l.stop(t3)
    }
  }
  src.start(t1)

  let raf = 0, finished = false, finish = () => {}
  const an = onLevel ? add(c.createAnalyser()) : undefined
  if (an && onLevel) {
    an.fftSize = 1024; voice.connect(an)
    const d = new Float32Array(1024); let v = 0
    const tick = () => {
      if (finished) return
      an.getFloatTimeDomainData(d)
      let s = 0; for (const x of d) s += x * x
      const now = Math.min(1, Math.sqrt(s / 1024) * 3.2); v = now > v ? now : v * 0.86 + now * 0.14
      onLevel(v); raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }
  const done = new Promise<void>(res => {
    finish = () => {
      if (finished) return
      finished = true; cancelAnimationFrame(raf); clearTimeout(guard); onLevel?.(0)
      setTimeout(() => nodes.forEach(n => { try { n.disconnect() } catch { /* gone */ } }), 60)
      res()
    }
  })
  src.onended = () => setTimeout(finish, tail * 1000 + 20)
  // onended never comes if the system interrupts us, so a clock backs it up.
  const guard = setTimeout(finish, (t3 - c.currentTime) * 1000 + 1500)
  return {
    done,
    stop() { if (finished) return; out.gain.setTargetAtTime(0, c.currentTime, 0.01); try { src.stop(c.currentTime + 0.05) } catch { /* already stopped */ } finish() },
  }
}
