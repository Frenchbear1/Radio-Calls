/**
 * Flyable tracks. A track is a list of poses with the time, in real seconds, at which the aircraft reaches each one.
 * Everything traffic does (join, circuit, land, roll out, turn off, depart, hold) is built here as one of these.
 */
import type { AircraftState, LatLon, TrafficAircraft } from '../core/types'
import { distanceNm, localFrame, NM_M, norm360, turn } from '../map/geo'
import { onGround, turningPath } from '../map/path'
import { turnRadius, type Perf } from './perf'
import { along, glideFt, pointAt, trueHdg, type Strip } from './runway'

export interface TPose extends LatLon { altFt: number; hdg: number /* true */; kt: number; ground: boolean }
export interface Track { p: TPose[]; t: number[] }
type Side = 1 | -1
const sideOf = (d: Pick<TrafficAircraft, 'turns'>): Side => (d.turns === 'right' ? 1 : -1)

const RAD = Math.PI / 180
const vec = (deg: number): [number, number] => [Math.sin(deg * RAD), Math.cos(deg * RAD)]
export const duration = (k: Track) => k.t[k.t.length - 1]

export function poseFrom(s: AircraftState, perf: Perf): TPose {
  const ground = onGround(s)
  const kt = s.ktas ?? (ground ? 0 : s.phase === 'final' ? perf.final : s.phase === 'pattern' ? perf.downwind : s.phase === 'climb' ? perf.climb : perf.cruise)
  return { lat: s.lat, lon: s.lon, altFt: s.altFt, hdg: trueHdg(s), kt, ground }
}

export function trackOf(p: TPose[]): Track {
  const t = [0]
  for (let i = 1; i < p.length; i++) {
    const v = Math.max(3, (p[i - 1].kt + p[i].kt) / 2)
    t.push(t[i - 1] + Math.max(0.01, (distanceNm(p[i - 1], p[i]) / v) * 3600))
  }
  return { p, t }
}
export function sample(k: Track, at: number): TPose {
  const n = k.p.length - 1
  if (at <= 0 || n === 0) return k.p[0]
  if (at >= k.t[n]) return k.p[n]
  let lo = 0, hi = n
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k.t[m] <= at) lo = m; else hi = m }
  const a = k.p[lo], b = k.p[hi], f = (at - k.t[lo]) / (k.t[hi] - k.t[lo]), mix = (x: number, y: number) => x + (y - x) * f
  return { lat: mix(a.lat, b.lat), lon: a.lon + turn(0, b.lon - a.lon) * f, altFt: mix(a.altFt, b.altFt), hdg: norm360(a.hdg + turn(a.hdg, b.hdg) * f), kt: mix(a.kt, b.kt), ground: a.ground && b.ground }
}
/** What is left of one track, then the next */
export function thenOn(a: Track, from: number, b: Track): Track {
  const p = [sample(a, from)], t = [0]
  a.t.forEach((x, i) => { if (x > from) { p.push(a.p[i]); t.push(x - from) } })
  const end = t[t.length - 1]
  b.t.forEach((x, i) => { if (i) { p.push(b.p[i]); t.push(end + x) } })
  return { p, t }
}
const still = (p: TPose): Track => ({ p: [{ ...p, kt: 0 }], t: [0] })

/** Curve from one pose to another at a radius the aircraft can turn in. */
export function curve(a: TPose, b: TPose, radiusM: number): TPose[] {
  const f = localFrame(a), end = f.to(b), d = Math.hypot(...end)
  if (d < 1) return [a, b]
  let line: [number, number, number][] | null = null
  for (const r of [radiusM, radiusM * 0.6]) {
    const c = turningPath([0, 0], a.hdg, end, b.hdg, r)
    if (c && c.length < d * 1.9 + r) { line = c.pts; break }
  }
  if (!line) {
    // No room for a clean turn: an easy S between the two instead of a full circle.
    const k = d * 0.8, u = vec(a.hdg), v = vec(b.hdg)
    const pts = Array.from({ length: 41 }, (_, i): [number, number] => {
      const s = i / 40, h1 = (s ** 3 - 2 * s ** 2 + s) * k, h2 = 3 * s ** 2 - 2 * s ** 3, h3 = (s ** 3 - s ** 2) * k
      return [h1 * u[0] + h2 * end[0] + h3 * v[0], h1 * u[1] + h2 * end[1] + h3 * v[1]]
    })
    line = pts.map(([x, y], i) => { const m = pts[Math.max(0, i - 1)], n = pts[Math.min(40, i + 1)]; return [x, y, norm360(Math.atan2(n[0] - m[0], n[1] - m[1]) / RAD)] })
  }
  const pts = line
  let run = 0
  const at = pts.map((q, i) => (run += i ? Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0))
  return pts.map(([x, y, h], i) => {
    const s = at[i] / (run || 1)
    return { ...f.from(x, y), hdg: norm360(h), altFt: a.altFt + (b.altFt - a.altFt) * s, kt: a.kt + (b.kt - a.kt) * s, ground: a.ground && b.ground }
  })
}
const straight = (a: TPose, b: TPose, n = 12): TPose[] => Array.from({ length: n + 1 }, (_, i) => {
  const s = i / n
  return { lat: a.lat + (b.lat - a.lat) * s, lon: a.lon + (b.lon - a.lon) * s, altFt: a.altFt + (b.altFt - a.altFt) * s, hdg: norm360(a.hdg + turn(a.hdg, b.hdg) * Math.min(1, s * 4)), kt: a.kt + (b.kt - a.kt) * s, ground: a.ground && b.ground }
})
const join = (...parts: TPose[][]) => parts.reduce<TPose[]>((all, p) => [...all, ...(all.length ? p.slice(1) : p)], [])

/* ---------- the circuit ---------- */

/** One lap: threshold, touch, upwind, crosswind, downwind, base, final. `side` +1 right traffic, -1 left. */
export function circuit(s: Strip, perf: Perf, side: Side, wide = perf.wide): TPose[] {
  const r = Math.min(turnRadius(perf.base, true) / NM_M, wide * 0.48), top = perf.patternAgl
  const lift = Math.min(s.lengthNm * 0.8, 0.16 + perf.takeoffRoll)
  // Crosswind once past the departure end and within 300 ft of pattern height (AC 90-66C 11.6, 11.7)
  const cross = Math.max(s.lengthNm + 0.2, Math.min(s.lengthNm + 1.6, lift + (top - 300) / perf.climbFtNm)), base = -wide
  // a = along the runway, c = towards the pattern side, h = heading relative to the runway, 0 to 360 round the round
  const line: { a: number; c: number; h: number }[] = [{ a: 0, c: 0, h: 0 }]
  const dir = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  ;[[cross, 0], [cross, wide], [base, wide], [base, 0]].forEach(([a, c], i) => {
    const u = dir[i], v = dir[(i + 1) % 4], ca = a - u[0] * r + v[0] * r, cc = c - u[1] * r + v[1] * r
    for (let deg = 0; deg <= 90; deg += 10) { const h = 90 * i + deg; line.push({ a: ca + r * Math.sin(h * RAD), c: cc - r * Math.cos(h * RAD), h }) }
  })
  line.push({ a: 0, c: 0, h: 360 })
  const round: typeof line = []
  line.forEach((q, i) => {
    const p = line[i - 1]
    if (p) { const n = Math.floor(Math.hypot(q.a - p.a, q.c - p.c) / 0.08); for (let k = 1; k < n; k++) round.push({ a: p.a + ((q.a - p.a) * k) / n, c: p.c + ((q.c - p.c) * k) / n, h: p.h }) }
    round.push(q)
  })
  const go: number[] = round.map(() => 0)
  for (let i = round.length - 2; i >= 0; i--) go[i] = go[i + 1] + Math.hypot(round[i + 1].a - round[i].a, round[i + 1].c - round[i].c)
  const abeam = go[round.findIndex(q => q.h >= 179 && q.a <= 0)], finalLen = wide - r
  return round.map((q, i) => {
    let agl: number, kt = perf.climb
    if (q.h < 90 && q.a < lift) agl = Math.max(0, glideFt(-q.a))
    else agl = Math.min(top, Math.max(1, ((q.h < 90 ? q.a : cross + q.c) - lift) * perf.climbFtNm))
    if (q.h >= 179) {
      kt = q.h > 269 ? perf.final : q.h > 181 ? perf.base : perf.downwind
      if (go[i] < abeam) agl = go[i] <= finalLen ? glideFt(go[i]) : glideFt(finalLen) + (top - glideFt(finalLen)) * Math.min(1, (go[i] - finalLen) / (abeam - finalLen))
    }
    const ground = agl <= 0
    return { ...pointAt(s, q.a, q.c * side), altFt: s.elevFt + agl, hdg: norm360(s.hdgTrue + q.h * side), kt: ground ? Math.max(40, perf.final * 0.8) : kt, ground }
  })
}

export const lap = (d: Pick<TrafficAircraft, 'turns'>, s: Strip, perf: Perf): Track => trackOf(circuit(s, perf, sideOf(d)))

/** Where on the lap an aircraft is, or -1 when it isn't on it. */
function onLap(lap: TPose[], p: TPose, within = 0.55): number {
  let best = -1, score = Infinity
  lap.forEach((q, i) => {
    const h = Math.abs(turn(q.hdg, p.hdg)), d = distanceNm(q, p), dz = Math.abs(p.altFt - q.altFt)
    if (h > 50 || d > within || dz > 900) return
    const v = d + h / 200 + dz / 4000
    if (v < score) { score = v; best = i }
  })
  return best
}
/** Follows the lap from i to j, starting and ending exactly where the aircraft is and easing onto the line in between. */
function followLap(lap: TPose[], i: number, j: number, a: TPose, b?: TPose): TPose[] {
  const n = lap.length - 1, count = j > i ? j - i : j - i + n
  const pts = Array.from({ length: count + 1 }, (_, k) => lap[i + k > n ? i + k - n : i + k])
  const off = (p: TPose, q: TPose) => [p.lat - q.lat, p.lon - q.lon, p.altFt - q.altFt, turn(q.hdg, p.hdg)]
  const oa = off(a, pts[0]), ob = b ? off(b, pts[count]) : [0, 0, 0, 0], ease = (x: number) => x * x * (3 - 2 * x), span = Math.max(1, Math.min(count, 14))
  return pts.map((q, k) => {
    const wa = ease(Math.max(0, 1 - k / span)), wb = ease(Math.max(0, 1 - (count - k) / span))
    return { ...q, lat: q.lat + oa[0] * wa + ob[0] * wb, lon: q.lon + oa[1] * wa + ob[1] * wb, altFt: q.altFt + oa[2] * wa + ob[2] * wb, hdg: norm360(q.hdg + oa[3] * wa + ob[3] * wb) }
  })
}

const isFinal = (s: Strip, p: TPose) => { const q = along(s, p); return !p.ground && q.along < 0.1 && Math.abs(q.right) < Math.max(0.15, -q.along * 0.18) && Math.abs(turn(s.hdgTrue, p.hdg)) < 35 }
const overThreshold = (s: Strip, perf: Perf): TPose => ({ ...s.threshold, altFt: s.elevFt + 50, hdg: s.hdgTrue, kt: perf.final, ground: false })

/** From anywhere to the landing threshold: straight in on final, round the pattern, or by way of the 45. */
function toThreshold(a: TPose, s: Strip, perf: Perf, side: Side): TPose[] {
  const thr = overThreshold(s, perf), at = along(s, a)
  if (isFinal(s, a)) {
    const far = -at.along
    if (far < 0.05) return [a, thr]
    // Level until the 3 degree path comes down to meet it
    const meet = Math.min(far * 0.95, Math.max(0, (a.altFt - s.elevFt - 50) / 318))
    if (meet < 0.05) return straight(a, thr)
    const top: TPose = { ...pointAt(s, -meet, 0), altFt: s.elevFt + glideFt(meet), hdg: s.hdgTrue, kt: a.kt, ground: false }
    return join(straight(a, top), straight(top, thr))
  }
  const out = at.right * side, lap = circuit(s, perf, side, out > 0.3 && out < perf.wide * 1.8 ? out : perf.wide), i = onLap(lap, a)
  if (i >= 0) return followLap(lap, i, lap.length - 1, a)
  // Straight in when already well out on the approach side, otherwise the 45 to midfield downwind (AIM 4-3-3)
  if (at.along < -2.5 && Math.abs(turn(s.hdgTrue, a.hdg)) < 100) {
    const g = Math.max(-3, at.along * 0.6)
    const gate: TPose = { ...pointAt(s, g, 0), altFt: s.elevFt + Math.min(perf.patternAgl, glideFt(-g)), hdg: s.hdgTrue, kt: perf.base, ground: false }
    return join(curve(a, gate, turnRadius(perf.base, true)), straight(gate, thr))
  }
  const mid = lap.findIndex(q => Math.abs(turn(q.hdg, s.hdgTrue + 180)) < 1 && along(s, q).along < s.lengthNm / 2)
  const m = lap[mid], h = norm360(m.hdg + 45 * side), [ex, ey] = vec(h)
  const entry: TPose = { ...localFrame(m).from(-ex * 1800, -ey * 1800), altFt: m.altFt, hdg: h, kt: perf.downwind, ground: false }
  return join(curve(a, entry, turnRadius(perf.downwind, true)), curve(entry, m, turnRadius(perf.downwind, true)), followLap(lap, mid, lap.length - 1, m))
}

function rollout(s: Strip, perf: Perf, stopAt?: number): TPose[] {
  const end = stopAt ?? Math.min(s.lengthNm * 0.92, 0.157 + perf.landRoll), down = Math.min(0.157, end * 0.6)
  return Array.from({ length: 17 }, (_, i) => {
    const a = (end * i) / 16, ground = a >= down
    return { ...pointAt(s, a, 0), altFt: s.elevFt + (ground ? 0 : 50 * (1 - a / down)), hdg: s.hdgTrue, kt: ground ? Math.max(14, perf.final * Math.sqrt(Math.max(0, 1 - (a - down) / Math.max(0.01, end - down)))) : perf.final, ground }
  })
}
/** Off the side the terminal is on, past the hold line, and stop. */
function turnOff(a: TPose, s: Strip | null, side: Side): TPose[] {
  const to = s ? Math.sign(along(s, s.airport).right) || side : side, h = norm360((s?.hdgTrue ?? a.hdg) + 90 * to), f = localFrame(a)
  const [fx, fy] = vec(h - 90 * to), [sx, sy] = vec(h)
  const at = (fwd: number, out: number, hdg: number, kt: number): TPose => ({ ...f.from(fx * fwd + sx * out, fy * fwd + sy * out), altFt: a.altFt, hdg: norm360(hdg), kt, ground: true })
  return [{ ...a, kt: 14 }, at(18, 5, h - 60 * to, 13), at(30, 18, h - 25 * to, 12), at(35, 40, h, 12), at(35, 120, h, 6)]
}
function takeoff(a: TPose, s: Strip | null, perf: Perf): TPose[] {
  const h = s?.hdgTrue ?? a.hdg, f = localFrame(a), [x, y] = vec(h), roll = perf.takeoffRoll * NM_M, pts: TPose[] = []
  for (let i = 0; i <= 10; i++) { const d = (roll * i) / 10; pts.push({ ...f.from(x * d, y * d), altFt: a.altFt, hdg: i ? h : a.hdg, kt: Math.max(8, perf.climb * 0.85 * Math.sqrt(i / 10)), ground: i < 10 }) }
  for (let i = 1; i <= 50; i++) { const d = roll + i * 0.3 * NM_M; pts.push({ ...f.from(x * d, y * d), altFt: a.altFt + Math.min(9000, i * 0.3 * perf.climbFtNm), hdg: h, kt: perf.climb, ground: false }) }
  return pts
}
function landing(a: TPose, s: Strip, perf: Perf, side: Side): TPose[] {
  const q = along(s, a), low = q.along > 0 && Math.abs(q.right) < 0.06 && Math.abs(turn(s.hdgTrue, a.hdg)) < 30
  const roll = rollout(s, perf), rest = low ? [a, ...roll.filter(p => along(s, p).along > q.along + 0.02)] : join(toThreshold(a, s, perf, side), roll)
  return join(rest, turnOff(rest[rest.length - 1], s, side))
}

/* ---------- between anchors, and after the last one ---------- */

export function connect(a: TPose, b: TPose, d: Pick<TrafficAircraft, 'turns'>, perf: Perf, s: Strip | null): Track {
  if (distanceNm(a, b) < 0.004 && Math.abs(a.altFt - b.altFt) < 50) return trackOf([a, b])
  const side = sideOf(d)
  if (a.ground && b.ground) {
    const pts = distanceNm(a, b) > 0.03 ? curve(a, b, 22) : straight(a, b, 6)
    return trackOf(pts.map((q, i) => (i && i < pts.length - 1 ? { ...q, kt: Math.max(14, (a.kt + b.kt) / 2) } : q)))
  }
  if (b.ground && s) {
    const q = along(s, b), on = Math.abs(q.right) < 0.03 && q.along > 0, from = along(s, a)
    const low = from.along > 0 && from.along < q.along && Math.abs(from.right) < 0.06 && Math.abs(turn(s.hdgTrue, a.hdg)) < 30
    const roll = rollout(s, perf, on ? q.along : Math.min(s.lengthNm * 0.95, Math.max(0.2, q.along)))
    const down = low ? [a, ...roll.filter(p => along(s, p).along > from.along + 0.02)] : join(toThreshold(a, s, perf, side), roll)
    return trackOf(on ? [...down.slice(0, -1), b] : join(down, curve(down[down.length - 1], b, 25)))
  }
  if (a.ground) {
    // Straight ahead and not far: roll, lift off, climb to it
    const far = distanceNm(a, b), f = localFrame(a).to(b), off = Math.abs(turn(a.hdg, Math.atan2(f[0], f[1]) / RAD))
    if (off < 8 && far < perf.takeoffRoll + 1.5) {
      const lift = Math.min(0.75, perf.takeoffRoll / far), n = 24
      return trackOf(straight(a, b, n).map((q, i) => { const x = i / n; return i === n ? b : { ...q, altFt: x < lift ? a.altFt : a.altFt + ((b.altFt - a.altFt) * (x - lift)) / (1 - lift), kt: Math.max(8, b.kt * Math.min(1, Math.sqrt(x / lift))), ground: x < lift } }))
    }
    const up = takeoff(a, s, perf), reach = distanceNm(a, b) - 0.6
    const cut = Math.max(11, up.findIndex((q, i) => i > 10 && distanceNm(a, q) >= reach))
    const last = up[cut]
    return trackOf(join(up.slice(0, cut + 1), curve({ ...last, altFt: Math.min(last.altFt, Math.max(b.altFt, a.altFt + 50)) }, b, turnRadius(perf.climb, true))))
  }
  if (s && !(isFinal(s, a) && isFinal(s, b))) {
    const w = along(s, isFinal(s, a) ? b : a).right * side, lap = circuit(s, perf, side, w > 0.35 && w < perf.wide * 1.7 ? w : perf.wide)
    const i = onLap(lap, a), j = onLap(lap, b), n = lap.length - 1
    if (i >= 0 && j >= 0 && (j - i + n) % n > 3) return trackOf(followLap(lap, i, j, a, b))
  }
  if (s && isFinal(s, a) && isFinal(s, b)) return trackOf(straight(a, b))
  return trackOf(curve(a, b, turnRadius((a.kt + b.kt) / 2, s !== null)))
}

export function onward(a: TPose, d: Pick<TrafficAircraft, 'turns' | 'then'>, perf: Perf, s: Strip | null, phase: AircraftState['phase']): Track {
  const side = sideOf(d), f = localFrame(a)
  const ahead = (nm: number, climb = 0): Track => {
    const [x, y] = vec(a.hdg)
    return trackOf(Array.from({ length: 21 }, (_, i) => ({ ...a, ...f.from((x * nm * NM_M * i) / 20, (y * nm * NM_M * i) / 20), altFt: a.altFt + (climb * i) / 20 })))
  }
  switch (d.then) {
    case 'hold-short': return still(a)
    case 'taxi-clear':
    case 'land':
      if (a.ground) return phase === 'runway' ? trackOf(turnOff(a, s, side)) : still(a)
      return s ? trackOf(landing(a, s, perf, side)) : ahead(2)
    case 'pattern': {
      if (!s) return a.ground ? still(a) : ahead(5)
      if (!a.ground) return trackOf(toThreshold(a, s, perf, side))
      const up = takeoff(a, s, perf).slice(0, 13), lap = circuit(s, perf, side), i = onLap(lap, up[12], 2)
      return trackOf(join(up, followLap(lap, Math.max(0, i), lap.length - 1, up[12])))
    }
    case 'depart': return a.ground ? trackOf(takeoff(a, s, perf)) : ahead(20, Math.min(8000, 20 * perf.climbFtNm))
    case 'orbit': {
      const r = turnRadius(a.kt, false), leg = phase === 'hold' ? (a.kt / 60) * NM_M : 0, pts: TPose[] = []
      let x = 0, y = 0
      for (const half of [0, 180]) {
        const c = vec(a.hdg + side * half + 90 * side), cx = x + c[0] * r, cy = y + c[1] * r
        for (let deg = 0; deg <= 180; deg += 6) {
          const h = a.hdg + side * (half + deg), v = vec(h + 90 * side)
          x = cx - v[0] * r; y = cy - v[1] * r
          pts.push({ ...a, ...f.from(x, y), hdg: norm360(h) })
        }
        if (leg) { const h = norm360(a.hdg + side * (half + 180)), v = vec(h), [x0, y0] = [x, y]; for (let k = 1; k <= 8; k++) { x = x0 + (v[0] * leg * k) / 8; y = y0 + (v[1] * leg * k) / 8; pts.push({ ...a, ...f.from(x, y), hdg: h }) } }
      }
      return trackOf(pts)
    }
    default: {
      if (a.ground) return still(a)
      return ahead(40, phase === 'climb' ? Math.min(6000, 20 * perf.climbFtNm) : phase === 'descent' ? -Math.min(3000, Math.max(0, a.altFt - (s?.elevFt ?? 0) - 1500)) : 0)
    }
  }
}
