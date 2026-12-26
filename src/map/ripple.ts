/** The one ambient motion: voices crossing the chart. Plain 2D canvas over the map, drawn only while someone talks. */
import type { LatLon } from '../core/types'
import { alpha, PALETTE, type Theme } from './style'

type XY = { x: number; y: number }
interface RingPulse { born: number; level: number; who: 'you' | 'them'; from: LatLon; inward: boolean }

const LIFE = 2100, EVERY = 330, TAU = Math.PI * 2

export class Ripple {
  private rings: RingPulse[] = []
  private lastRing = 0
  private level = 0
  private glow = 0
  private lastFrame = 0
  private clean = true
  private lastWho: 'you' | 'them' = 'you'
  private lastStation: LatLon | undefined
  private g: CanvasRenderingContext2D | null
  private w = 0
  private h = 0
  private dpr = 1
  talker: { who: 'you' | 'them'; at?: LatLon; level: number | (() => number) } | null = null
  theme: Theme = 'light'
  still = false
  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')
  }

  resize(w: number, h: number) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.w = w; this.h = h
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
    this.clean = true
  }

  reset() { this.rings = []; this.glow = 0; this.lastStation = undefined }

  get active() { return this.talker !== null || this.rings.length > 0 || this.glow > 0.01 || !this.clean }

  draw(now: number, plane: LatLon | null, project: (p: LatLon) => XY) {
    const g = this.g
    if (!g || !plane || !this.w) return
    const t = this.talker, dt = Math.min(100, now - this.lastFrame)
    this.lastFrame = now
    const input = t ? Math.max(0, Math.min(1, typeof t.level === 'function' ? t.level() : t.level)) : 0
    // Quick to rise, slower to fall: follows syllables without flicker.
    this.level += (input - this.level) * (1 - Math.exp(-dt / (input > this.level ? 35 : 140)))
    this.glow += ((t ? 1 : 0) - this.glow) * (1 - Math.exp(-dt / 110))
    if (t) {
      this.lastWho = t.who
      if (t.at) this.lastStation = t.at
      if (!this.still && this.level > 0.05 && now - this.lastRing > EVERY) {
        const from = t.who === 'you' ? plane : t.at ?? plane
        this.rings.push({ born: now, level: this.level, who: t.who, from, inward: t.who === 'them' && !t.at })
        this.lastRing = now
      }
    }
    this.rings = this.rings.filter(r => now - r.born < LIFE)
    if (!t && !this.rings.length && this.glow <= 0.01) {
      if (!this.clean) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height); this.clean = true }
      this.glow = 0
      return
    }
    this.clean = false
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, this.w, this.h)
    const c = PALETTE[this.theme], ink = this.lastWho === 'you' ? c.you : c.them, p = project(plane)
    const station = this.lastStation && project(this.lastStation)

    if (station && this.glow > 0.01) this.beam(g, now, this.lastWho === 'you' ? p : station, this.lastWho === 'you' ? station : p, ink, c.panel)
    if (station && this.lastWho === 'them') {
      g.globalAlpha = this.glow
      g.beginPath(); g.arc(station.x, station.y, 7, 0, TAU); g.fillStyle = c.panel; g.fill()
      g.beginPath(); g.arc(station.x, station.y, 4.5, 0, TAU); g.fillStyle = ink; g.fill()
    }

    for (const r of this.rings) {
      const age = (now - r.born) / LIFE, from = r.who === 'you' ? p : r.inward ? p : project(r.from)
      const reach = 70 + 190 * r.level, k = r.inward ? 1 - age : age
      const radius = 24 + reach * (1 - (1 - k) ** 1.6)
      if (from.x + radius < 0 || from.y + radius < 0 || from.x - radius > this.w || from.y - radius > this.h) continue
      const fade = (r.inward ? Math.sin(Math.PI * age) : (1 - age) ** 1.4) * (0.45 + 0.55 * r.level)
      this.ring(g, from, radius, 1 + 2.6 * (1 - age) * (0.4 + r.level), fade, r.who === 'you' ? c.you : c.them, c.panel)
    }

    // The ring that breathes with the voice right now: this is what feels live.
    const source = this.lastWho === 'you' ? p : station ?? p
    if (this.glow > 0.01) {
      const radius = this.still ? 30 : 25 + 17 * this.level
      this.ring(g, source, radius, 1.6 + 4 * this.level, this.glow * (0.5 + 0.5 * this.level), ink, c.panel)
    }
    g.globalAlpha = 1
  }

  private ring(g: CanvasRenderingContext2D, at: XY, r: number, width: number, a: number, ink: string, casing: string) {
    g.beginPath(); g.arc(at.x, at.y, r, 0, TAU)
    g.globalAlpha = a * 0.6; g.lineWidth = width + 2.4; g.strokeStyle = casing; g.stroke()
    g.globalAlpha = a; g.lineWidth = width; g.strokeStyle = ink; g.stroke()
  }

  /** A quiet line between the two, with light travelling from whoever is talking. */
  private beam(g: CanvasRenderingContext2D, now: number, a: XY, b: XY, ink: string, casing: string) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy)
    if (d < 60) return
    const ux = dx / d, uy = dy / d, trim = 28
    const x0 = a.x + ux * trim, y0 = a.y + uy * trim, x1 = b.x - ux * trim, y1 = b.y - uy * trim
    g.lineCap = 'round'
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1)
    g.globalAlpha = this.glow * 0.5; g.lineWidth = 3.6; g.strokeStyle = casing; g.stroke()
    g.globalAlpha = this.glow * 0.45; g.lineWidth = 1.3; g.strokeStyle = ink; g.stroke()
    if (this.still || this.level < 0.03) return
    // Keep the light moving at a steady pace through the visible part, however far away the station is.
    const seen = Math.min(d, Math.hypot(this.w, this.h)), start = this.lastWho === 'you' ? 0 : d - seen
    const head = start + ((now / 900) % 1) * (seen + 120), tail = Math.max(trim, head - 120), tip = Math.min(d - trim, head)
    if (tip <= tail) return
    const g0 = { x: a.x + ux * tail, y: a.y + uy * tail }, g1 = { x: a.x + ux * tip, y: a.y + uy * tip }
    const light = g.createLinearGradient(g0.x, g0.y, g1.x, g1.y)
    light.addColorStop(0, alpha(ink, 0)); light.addColorStop(1, ink)
    g.beginPath(); g.moveTo(g0.x, g0.y); g.lineTo(g1.x, g1.y)
    g.globalAlpha = this.glow * (0.35 + 0.65 * this.level); g.lineWidth = 2.6; g.strokeStyle = light; g.stroke()
  }
}
