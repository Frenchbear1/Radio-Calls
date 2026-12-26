/**
 * Voice booth: a real person records any line, on this device, and speak() plays that instead.
 * Recordings live in IndexedDB. Export makes one file that can be moved to another device, or
 * added to the app for everybody with scripts/voice/human.py.
 */
import { boothKey, spokenLine, type Line } from './ids.ts'
import { setSession } from './radio.ts'

export interface BoothClip { key: string; station: string; role: Line['role']; spoken: string; who?: string; mime: string; at: number; bytes: number }
interface Row extends BoothClip { data: ArrayBuffer }

const DB = 'radio-calls-booth', STORE = 'clips', FORMAT = 'radio-calls-voices', MAX = 4_000_000
let db: Promise<IDBDatabase> | undefined
const open = () => db ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' })
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = undefined }; ok(r.result) }
  r.onerror = () => { db = undefined; no(r.error) }
})
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open()
  return new Promise((ok, no) => {
    const t = d.transaction(STORE, mode), r = f(t.objectStore(STORE))
    t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error ?? r.error)
  })
}
/** Known keys, so speak() needn't touch the database for lines nobody recorded. */
let keys: Promise<Set<string>> | undefined
const known = () => keys ??= run('readonly', s => s.getAllKeys()).then(k => new Set(k as string[]), () => new Set<string>())
const listeners = new Set<() => void>()
const changed = () => { keys = undefined; listeners.forEach(f => f()) }
const describe = ({ data: _, ...clip }: Row): BoothClip => clip

const b64 = (b: ArrayBuffer) => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
const unb64 = (s: string) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer }

export const booth = {
  key: boothKey,
  async save(line: Line, audio: Blob, who?: string): Promise<BoothClip> {
    if (!audio.size || audio.size > MAX) throw new Error(audio.size ? 'That recording is too long.' : 'Nothing was recorded.')
    const data = await audio.arrayBuffer()
    const row: Row = { key: boothKey(line), station: line.station, role: line.role, spoken: spokenLine(line), ...(who ? { who } : {}), mime: audio.type || 'audio/mp4', at: Date.now(), bytes: data.byteLength, data }
    await run('readwrite', s => s.put(row)); changed()
    navigator.storage?.persist?.().catch(() => {})
    return describe(row)
  },
  list: async (): Promise<BoothClip[]> => (await run('readonly', s => s.getAll()) as Row[]).map(describe).sort((a, b) => b.at - a.at),
  async has(line: Line) { return (await known()).has(boothKey(line)) },
  async get(line: Line): Promise<ArrayBuffer | undefined> {
    try { const k = boothKey(line); return (await known()).has(k) ? (await run('readonly', s => s.get(k)) as Row | undefined)?.data : undefined } catch { return undefined }
  },
  async remove(key: string) { await run('readwrite', s => s.delete(key)); changed() },
  async clear() { await run('readwrite', s => s.clear()); changed() },
  async export(): Promise<Blob> {
    const rows = await run('readonly', s => s.getAll()) as Row[]
    return new Blob([JSON.stringify({ format: FORMAT, version: 1, clips: rows.map(({ data, ...r }) => ({ ...r, audio: b64(data) })) })], { type: 'application/json' })
  },
  /** Returns how many were added. Anything malformed is skipped. */
  async import(file: Blob): Promise<number> {
    let j: { format?: string; clips?: unknown[] }
    try { j = JSON.parse(await file.text()) } catch { throw new Error("That file isn't a voice export.") }
    if (j?.format !== FORMAT || !Array.isArray(j.clips)) throw new Error("That file isn't a voice export.")
    let n = 0
    for (const c of j.clips as (Partial<BoothClip> & { audio?: string })[]) {
      if (typeof c?.key !== 'string' || !/^[0-9a-z]{10,16}$/.test(c.key) || typeof c.audio !== 'string' || typeof c.spoken !== 'string' || typeof c.station !== 'string' || !/^audio\//.test(c.mime ?? '')) continue
      let data: ArrayBuffer
      try { data = unb64(c.audio) } catch { continue }
      if (!data.byteLength || data.byteLength > MAX) continue
      const row: Row = { key: c.key, station: c.station, role: c.role ?? 'traffic', spoken: c.spoken, ...(typeof c.who === 'string' ? { who: c.who } : {}), mime: c.mime!, at: Number(c.at) || Date.now(), bytes: data.byteLength, data }
      await run('readwrite', s => s.put(row)); n++
    }
    changed(); return n
  },
  onChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } },
  /** Record a take. Call from a tap; stop() gives the blob to pass to save(). */
  async record(onLevel?: (v: number) => void): Promise<{ stop(): Promise<Blob>; cancel(): void }> {
    const { openMic, startRecorder } = await import('./mic.ts')
    const mic = await openMic(onLevel)
    let rec: ReturnType<typeof startRecorder>
    try { rec = startRecorder(mic.stream) } catch (e) { mic.close(); setSession('playback'); throw e }
    const end = () => { mic.close(); setSession('playback') }
    return { async stop() { const b = await rec.stop(); end(); return b }, cancel() { void rec.stop(); end() } }
  },
}
