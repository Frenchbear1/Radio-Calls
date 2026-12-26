/** The one ambient motion: voices crossing the chart. Plain 2D canvas over the map, drawn only while someone talks. */
import type { LatLon } from '../core/types'
import { alpha, PALETTE, type Theme } from './style'

type XY = { x: number; y: number }
interface RingPulse { born: number; level: number; who: 'you' | 'them'; from: LatLon }

const LIFE = 2000, EVERY = 850, TAU = Math.PI * 2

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
  /** What covers the edges: the radio panel, the buttons */
  view = { top: 0, right: 0, bottom: 0, left: 0 }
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
      if (t.at || t.who === 'them') this.lastStation = t.at
      if (!this.still && this.level > 0.05 && now - this.lastRing > EVERY) {
        // rings only ever start at whoever is talking; with no known place there are none
        const from = t.who === 'you' ? plane : t.at
        if (from) { this.rings.push({ born: now, level: this.level, who: t.who, from }); this.lastRing = now }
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
    const station = this.lastStation && this.inView(project(this.lastStation), p)

    if (station && this.glow > 0.01) this.beam(g, now, this.lastWho === 'you' ? p : station, this.lastWho === 'you' ? station : p, ink, c.panel)
    if (station && this.lastWho === 'them') {
      g.globalAlpha = this.glow
      g.beginPath(); g.arc(station.x, station.y, 7, 0, TAU); g.fillStyle = c.panel; g.fill()
      g.beginPath(); g.arc(station.x, station.y, 4.5, 0, TAU); g.fillStyle = ink; g.fill()
    }

    for (const r of this.rings) {
      const age = (now - r.born) / LIFE, from = r.who === 'you' ? p : this.inView(project(r.from), p)
      const radius = 12 + (26 + 34 * r.level) * (1 - (1 - age) ** 1.6)
      if (from.x + radius < 0 || from.y + radius < 0 || from.x - radius > this.w || from.y - radius > this.h) continue
      const fade = (1 - age) ** 1.4 * (0.25 + 0.3 * r.level)
      this.ring(g, from, radius, 1.4, fade, r.who === 'you' ? c.you : c.them, c.panel)
    }

    // One small ring that breathes with the voice: enough to find who's talking, quiet enough to ignore.
    const source = this.lastWho === 'you' ? p : station
    if (source && this.glow > 0.01) {
      const base = this.lastWho === 'you' ? 22 : 11, radius = this.still ? base + 2 : base + 6 * this.level
      this.ring(g, source, radius, 1.5, this.glow * (0.35 + 0.35 * this.level), ink, c.panel)
    }
    g.globalAlpha = 1
  }

  /** Somewhere off the chart? Put it at the edge, in the right direction. */
  private inView(s: XY, p: XY): XY {
    const v = this.view, x0 = v.left + 26, y0 = v.top + 26, x1 = this.w - v.right - 26, y1 = this.h - v.bottom - 26
    if ((s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1) || x1 <= x0 || y1 <= y0) return s
    const dx = s.x - p.x, dy = s.y - p.y
    const k = Math.min(dx > 0 ? (x1 - p.x) / dx : dx < 0 ? (x0 - p.x) / dx : 1, dy > 0 ? (y1 - p.y) / dy : dy < 0 ? (y0 - p.y) / dy : 1)
    return k > 0 && k < 1 ? { x: p.x + dx * k, y: p.y + dy * k } : s
  }

  private ring(g: CanvasRenderingContext2D, at: XY, r: number, width: number, a: number, ink: string, casing: string) {
    g.beginPath(); g.arc(at.x, at.y, r, 0, TAU)
    g.globalAlpha = a * 0.4; g.lineWidth = width + 1.6; g.strokeStyle = casing; g.stroke()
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
    g.globalAlpha = this.glow * 0.25; g.lineWidth = 3; g.strokeStyle = casing; g.stroke()
    g.globalAlpha = this.glow * 0.3; g.lineWidth = 1.1; g.strokeStyle = ink; g.stroke()
    if (this.still || this.level < 0.03) return
    // Keep the light moving at a steady pace through the visible part, however far away the station is.
    const seen = Math.min(d, Math.hypot(this.w, this.h)), start = this.lastWho === 'you' ? 0 : d - seen
    const head = start + ((now / 1500) % 1) * (seen + 120), tail = Math.max(trim, head - 120), tip = Math.min(d - trim, head)
    if (tip <= tail) return
    const g0 = { x: a.x + ux * tail, y: a.y + uy * tail }, g1 = { x: a.x + ux * tip, y: a.y + uy * tip }
    const light = g.createLinearGradient(g0.x, g0.y, g1.x, g1.y)
    light.addColorStop(0, alpha(ink, 0)); light.addColorStop(1, ink)
    g.beginPath(); g.moveTo(g0.x, g0.y); g.lineTo(g1.x, g1.y)
    g.globalAlpha = this.glow * (0.2 + 0.25 * this.level); g.lineWidth = 1.8; g.strokeStyle = light; g.stroke()
  }
}
