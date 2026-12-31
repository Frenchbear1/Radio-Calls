/** Finds the best recording of a line and transmits it. Never uses the browser's own speech voice. */
import { assemble, type Piece, type Tone } from './assemble.ts'
import { BANK_VOICES, boothKey, castKey, clipId, hash, isBlocked, parts, rateFor, spokenCallsign, spokenLine, type Line } from './ids.ts'
import { booth } from './booth.ts'
import { AUTO_VOICE, isAutomated, machineGaps, splitReport } from './auto.ts'
import { shorterBroadcasts } from './broadcast.ts'
import { join, level, stretch } from './dsp.ts'
import { context, running, setSession, transmit, type Playing } from './radio.ts'

interface Manifest { rev: number; cast: Record<string, string>; packs: Record<string, string>; human: Record<string, string>; clips: Record<string, number> }
type Index = Record<string, [number, number, number, number]>
interface Pack { bytes: ArrayBuffer; index: Index }

const base = () => `${(import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}voice/`

/** Clips re-recorded under the same name. Players keep clips for good, so these need a new address. */
const REDONE = new Set(['0ffjx1sthwy', '0pgklrlmstt', '0qkwkvch4e6', '1px1o1sm22n', '1v4yacrqhbv'])
const address = (path: string) => REDONE.has(path.replace(/^l\/|\.mp3$/g, '')) ? `${path}?v=2` : path

async function get(path: string, ms = 9000): Promise<Response> {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), ms)
  try {
    const r = await fetch(base() + address(path), { signal: stop.signal })
    // A dev server or navigation fallback answers a missing file with the app's own page.
    if (!r.ok || /text\/html/.test(r.headers.get('content-type') ?? '')) throw new Error(`voice ${path}: ${r.status}`)
    return r
  } finally { clearTimeout(t) }
}

let man: Promise<Manifest> | undefined
/** The list changes when clips are added; vite.config.ts always asks the network for it first. Offline, the last copy will do. */
const manifest = () => man ??= (async () => {
  const path = 'manifest.json'
  try { return await (await get(path)).json() as Manifest } catch (e) {
    const old = typeof caches === 'undefined' ? undefined : await caches.match(base() + 'manifest.json', { ignoreSearch: true }).catch(() => undefined)
    if (old) return old.json() as Promise<Manifest>
    man = undefined; throw e
  }
})()

const packs = new Map<string, Promise<Pack | undefined>>()
function pack(name: string, m: Manifest) {
  let p = packs.get(name)
  if (!p) {
    const tag = m.packs[name]
    p = tag ? Promise.all([get(`bank/${name}-${tag}.bin`, 60000).then(r => r.arrayBuffer()), get(`bank/${name}-${tag}.json`).then(r => r.json() as Promise<Index>)])
      .then(([bytes, index]) => ({ bytes, index }), () => { packs.delete(name); return undefined }) : Promise.resolve(undefined)
    packs.set(name, p)
  }
  return p
}

/* ---------- decoded audio, most recent kept ---------- */
const decoded = new Map<string, Promise<Float32Array>>()
function decode(key: string, load: () => Promise<ArrayBuffer>): Promise<Float32Array> {
  let p = decoded.get(key)
  if (p) { decoded.delete(key); decoded.set(key, p); return p }
  p = load().then(b => context().decodeAudioData(b)).then(a => {
    const x = new Float32Array(a.getChannelData(0))
    for (let ch = 1; ch < a.numberOfChannels; ch++) { const d = a.getChannelData(ch); for (let i = 0; i < x.length; i++) x[i] = (x[i] * ch + d[i]) / (ch + 1) }
    return x
  })
  p.catch(() => decoded.delete(key))
  decoded.set(key, p)
  if (decoded.size > 160) decoded.delete(decoded.keys().next().value!)
  return p
}
const clip = (id: string) => decode(id, () => get(`l/${id}.mp3`).then(r => r.arrayBuffer()))

/** Say anything the word bank covers, in one voice. */
async function fromBank(voice: string, names: string[], text: string, last: Tone, m: Manifest, space = (ps: Piece[]) => ps) {
  const have: { name: string; p: Pack }[] = []
  for (const n of names) {
    const p = await pack(`${voice}-${n}`, m)
    if (!p) continue
    have.push({ name: `${voice}-${n}`, p })
    const a = assemble(text, w => { for (const h of have) { const s = Object.hasOwn(h.p.index, w) ? h.p.index[w] : undefined; if (s) return { mid: s[1] > 0, end: s[3] > 0 } } return undefined }, last)
    if (!a.ok) continue
    return Promise.all(space(a.pieces).map(async q => {
      const h = have.find(x => Object.hasOwn(x.p.index, q.phrase))!, s = h.p.index[q.phrase], [at, len] = q.tone === 'mid' ? [s[0], s[1]] : [s[2], s[3]]
      return { data: await decode(`${h.name}|${at}`, async () => h.p.bytes.slice(at, at + len)), gap: q.gap }
    }))
  }
  return undefined
}

/** A station nobody was cast for keeps one bank voice for the visit, and the next one you meet gets another. */
const visiting = new Map<string, string>()
function bankVoice(l: Line, cast: string | undefined, m: Manifest): string {
  const free = BANK_VOICES.filter(v => m.packs[`${v}-core`] || m.packs[`${v}-cs`])
  if (cast && m.packs[`${cast}-core`]) return cast
  let v = visiting.get(l.station)
  if (!v || !free.includes(v)) {
    const last = [...visiting.values()].at(-1)
    v = free[last ? (free.indexOf(last) + 1) % free.length : parseInt(hash(l.station).slice(-1), 36) % free.length] ?? BANK_VOICES[0]
    visiting.set(l.station, v)
  }
  return v
}

/** Samples for a line, or undefined when there's no recording that covers it. */
async function find(l: Line): Promise<Float32Array | undefined> {
  const rate = context().sampleRate
  // 1. A person recorded this line on this device.
  const mine = await booth.get(l)
  if (mine) try { return level(join([{ data: await context().decodeAudioData(mine.slice(0)).then(b => new Float32Array(b.getChannelData(0))), gap: 0 }], rate)) } catch { /* unreadable here: use ours */ }
  const m = await manifest()
  if (isAutomated(l)) {
    const { name, report } = splitReport(l.say || l.text)
    const [field, bits] = await Promise.all([
      name ? decode(`auto/${hash(name)}`, () => get(`auto/${hash(name)}.mp3`).then(r => r.arrayBuffer())).catch(() => undefined) : undefined,
      fromBank(AUTO_VOICE, ['wx'], spokenLine({ ...l, text: report, say: undefined }), 'end', m, machineGaps),
    ])
    if (bits) return join([...(field ? [{ data: field, gap: 260 }] : []), ...bits], rate)
  }
  // 2. A person recorded it for everybody.
  const human = m.human[boothKey(l)]
  if (human) try { return await decode(human, () => get(`human/${human}.mp3`).then(r => r.arrayBuffer())) } catch { /* keep looking */ }
  // 3. The whole line, exactly as written.
  const voice = m.cast[castKey(l.role, l.station)], pace = voice ? rateFor(l.role, l.station, voice) : 1
  const whole = voice && clipId(voice, pace, spokenLine(l))
  if (whole && Object.hasOwn(m.clips, whole)) return clip(whole)
  // 4. The line with this callsign set into it.
  if (voice && l.cs) {
    const ps = parts(l), ids = ps.map(p => 'say' in p ? clipId(voice, pace, p.say) : '')
    if (ids.some(Boolean) && ids.every(i => !i || Object.hasOwn(m.clips, i))) {
      const done = await Promise.all(ps.map(async (p, i) => {
        const text = 'say' in p ? p.say : '', gap = i === ps.length - 1 ? 0 : 'say' in p ? (/[.?!]$/.test(text) ? 230 : /,$/.test(text) ? 90 : 25) : 95
        if (ids[i]) return [{ data: await clip(ids[i]), gap }]
        const bits = 'cs' in p ? await fromBank(voice, ['cs'], spokenCallsign(l.cs!, p.cs), i === ps.length - 1 ? 'end' : 'mid', m) : undefined
        if (bits?.length) bits[bits.length - 1].gap = gap
        return bits
      }))
      if (done.every(Boolean)) return join(done.flatMap(d => d!), rate)
    }
  }
  // 5. Built from the word bank.
  const teller = bankVoice(l, voice, m), packsFor = ['cs', 'core', 'wx', 'names']
  let bits = await fromBank(teller, packsFor, spokenLine(l), 'end', m)
  // The weather is what matters in a broadcast. Leave out a field name nobody recorded, not the whole report.
  if (!bits && l.role === 'atis') for (const text of shorterBroadcasts(l.text)) if ((bits = await fromBank(teller, packsFor, spokenLine({ ...l, text, say: undefined }), 'end', m))) break
  // Phrases said on their own come out unhurried. Close the gap to how fast this job really talks.
  return bits && stretch(join(bits, rate), rate, l.station === 'Reference' ? 1 : Math.min(1.16, Math.max(1, rateFor(l.role, l.station, '') - 0.1)))
}

let turn = 0, now: Playing | undefined

export function stopSpeaking(): void { turn++; now?.stop(); now = undefined }

/**
 * Plays one transmission and resolves when it's over. voiced=false means there's no recording (or no way to
 * play it) and the caption has to do the work. If something else starts first it resolves early.
 */
export async function speak(l: Line, opts: { onLevel?: (v: number) => void; rate?: number; /** Sound is about to come out. The first line in a new voice may have to download first. */ onStart?: () => void } = {}): Promise<{ voiced: boolean }> {
  stopSpeaking()
  const mine = turn
  try {
    setSession('playback')
    if (!await running()) return { voiced: false }
    const rate = context().sampleRate
    let data = isBlocked(l) ? await decode('fx/blocked', () => get('fx/blocked.mp3').then(r => r.arrayBuffer())) : await find(l)
    if (!data) return { voiced: false }
    if (mine !== turn) return { voiced: true }
    if (opts.rate && opts.rate !== 1) data = stretch(data, rate, Math.min(1.6, Math.max(0.5, opts.rate)))
    opts.onStart?.()
    now = transmit(data, rate, isAutomated(l) ? 'auto' : l.role, v => { if (mine === turn || v === 0) opts.onLevel?.(v) })
    await now.done
    return { voiced: true }
  } catch { return { voiced: false } }
}

/** Fetch and decode ahead of time. Quietly does nothing if it can't. */
export async function preload(ls: Line[]): Promise<void> {
  for (const l of ls) try { if (!isBlocked(l)) await find(l) } catch { return }
}

/** Is there a recording? For lists that show which lines are voiced. */
export async function isVoiced(l: Line): Promise<boolean> { try { return isBlocked(l) || !!await find(l) } catch { return false } }
