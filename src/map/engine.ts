/** Owns the MapLibre map, the aeroplane's motion, the follow camera and the overlay. No React in here. */
import { addProtocol, Map as GlMap, setWorkerUrl, type GeoJSONSource, type RasterTileSource, type StyleSpecification } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { AircraftState, LatLon } from '../core/types'
import { airportsNear, loadAirports, type Airport } from './data'
import { airspaceContaining, loadAirspace, loadChartTile, loadSurface, tileUrl, type Airspace, type AirportSurface, type ChartKind } from './faa'
import { alongGreatCircle, distanceNm, localFrame, ringArea, turn, type Ring } from './geo'
import { airportDiagram, collection, shape, type Collection, type Shape } from './ground'
import { buildPath, onGround, poseOf, routeBetween, sampleAt, type FlightPath, type Pose } from './path'
import { NO_PADDING, type Padding, type Talker, type TrafficFeed } from './props'
import { Ripple } from './ripple'
import { taxiRoute } from './taxi'
import { trafficFor, TrafficSim, type Shown } from '../traffic'
import type { TrafficAircraft } from '../core/types'
import { buildStyle, chartTiles, hatchImage, layers, PALETTE, RASTERS, visibleRasters, type Theme } from './style'

setWorkerUrl(new URL(workerUrl, location.href).href)
addProtocol('faachart', async (req, abort) => {
  const [chart, z, y, x] = req.url.replace('faachart://', '').split('/')
  const kind = chart as (typeof RASTERS)[number]
  return { data: await loadChartTile(tileUrl(kind, z, y, x), abort.signal, kind === 'sectional' || kind === 'tac') }
})

interface Placed extends LatLon { el: HTMLElement }
export interface EngineOptions {
  container: HTMLElement
  overlay: HTMLCanvasElement
  plane: HTMLElement
  theme: Theme
  zoom: number
  center: LatLon
  padding: Padding
  onAway: (away: boolean) => void
  onMoving: (moving: boolean) => void
  onTraffic: (list: readonly TrafficAircraft[]) => void
}

/** How long a called aircraft stays unmarked while you look for it */
const LOOK_MS = 9000, NOTE_MS = 2200

const settle = (dt: number, tau: number) => 1 - Math.exp(-dt / tau)

export class ChartEngine {
  private map: GlMap
  private o: EngineOptions
  private ripple: Ripple
  private watch: ResizeObserver
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private raf = 0
  private last = 0
  private ready = false
  private dead = false

  private state: AircraftState | null = null
  private pose: Pose | null = null
  private path: FlightPath | null = null
  private pathStart = 0
  private history: [number, number][] = []
  private lastTrail = 0

  private follow = true
  private away = false
  private cam: { lat: number; lon: number; zoom: number; pad: Padding }
  private zoom: number
  private padding: Padding

  private route: LatLon[] = []
  private chart: ChartKind = 'none'
  private theme: Theme
  private placed: Placed[] = []

  private feed: TrafficFeed | null = null
  private sim: TrafficSim | null = null
  private simFor: TrafficFeed['scenario'] | null = null
  private others = new Map<string, HTMLElement>()
  private lastTraffic = 0
  private nap = 0
  private called: { id: string; asked: boolean } | null = null
  private lookTimer = 0
  private talker: Talker | null = null
  private fitted = Infinity
  private airportsTried = false

  private airports: Airport[] = []
  private groundKey = ''
  private surfaces = new Map<string, AirportSurface>()
  private wantAirspace = false
  private airspace: Airspace[] = []
  private airspaceKey = ''
  private hereKey = ''
  private lastScan = 0
  private timers = new Set<number>()

  constructor(o: EngineOptions) {
    this.o = o
    this.theme = o.theme
    this.zoom = o.zoom
    this.padding = o.padding
    this.cam = { ...o.center, zoom: o.zoom, pad: { ...o.padding } }
    const dpr = window.devicePixelRatio || 1
    this.map = new GlMap({
      container: o.container, style: buildStyle(o.theme, dpr > 1.25) as StyleSpecification,
      center: [o.center.lon, o.center.lat], zoom: o.zoom, minZoom: 2.5, maxZoom: 17.5,
      attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0,
      trackResize: false, locale: { 'Map.Title': 'Chart' }, pixelRatio: Math.min(dpr, 2), fadeDuration: 150, maxCanvasSize: [8192, 8192],
    })
    this.map.touchZoomRotate.disableRotation()
    this.map.keyboard.disableRotation()
    this.ripple = new Ripple(o.overlay)
    this.ripple.theme = o.theme
    this.ripple.still = this.motion.matches
    this.ripple.resize(o.container.clientWidth, o.container.clientHeight)

    // Without a listener MapLibre prints every missing tile. They are expected offline and retried by the loader.
    this.map.on('error', () => {})
    this.map.on('style.load', this.onReady)
    this.map.on('render', this.place)
    for (const ev of ['dragstart', 'zoomstart'] as const) this.map.on(ev, e => { if (e.originalEvent) this.setAway(true) })
    this.map.on('movestart', e => { if (e.originalEvent) this.setAway(true) })
    this.map.on('moveend', this.scan)
    this.watch = new ResizeObserver(this.resize)
    this.watch.observe(o.container)
    this.motion.addEventListener('change', this.onMotionPref)
    window.addEventListener('online', this.onOnline)
    this.applyCamera()
    const got = (list: Airport[]) => { if (!this.dead) { this.airports = list; this.airportsTried = true; this.drawAirports(); this.scan(); this.simFor = null; this.syncTraffic() } }
    loadAirports().then(got, () => {
      this.airportsTried = true
      this.syncTraffic()
      this.later(() => loadAirports().then(got, () => {}), 5000)
    })
  }

  destroy() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    clearTimeout(this.nap)
    clearTimeout(this.lookTimer)
    this.timers.forEach(clearTimeout)
    this.watch.disconnect()
    this.motion.removeEventListener('change', this.onMotionPref)
    window.removeEventListener('online', this.onOnline)
    this.map.remove()
  }

  /* ---------- inputs ---------- */

  setState(next: AircraftState | null) {
    const prev = this.state
    this.state = next
    if (!next) return
    if (prev && prev.lat === next.lat && prev.lon === next.lon && prev.hdg === next.hdg && prev.altFt === next.altFt && prev.phase === next.phase) return
    const target = poseOf(next), from = this.pose
    this.o.plane.style.setProperty('--size', onGround(next) ? '0.78' : '1')
    const far = from ? distanceNm(from, target) : Infinity
    const jump = !from || !prev || far > 2500 || (far > 5 && onGround(next)) || (prev.phase === 'ramp' && next.phase === 'ramp') // parked somewhere else, not driven there
    if (jump || this.motion.matches) {
      this.path = null
      this.pose = target
      this.history = jump ? [] : [...this.history, [from!.lon, from!.lat], [target.lon, target.lat]]
      this.o.onMoving(false)
      if (jump) { this.ripple.reset(); this.setAway(false) }
      this.drawTrail(true)
      if (!this.away && this.follow) this.snapCamera()
      this.scan()
    } else {
      const rolling = onGround(prev) && onGround(next) && far > 0.004
      const way = rolling ? this.groundWay(from, next) : this.route
      if (!way) { this.setDown(target); return }
      const path = buildPath(from, next, way, onGround(prev))
      if (path.ms === 0) this.pose = target
      else {
        if (this.path) this.bankTrail()
        this.path = path
        this.pathStart = performance.now()
        this.o.onMoving(true)
      }
    }
    this.wake()
    this.place()
  }

  /** On the ground: along the drawn route, along the runway, or along the taxiways if the FAA has surveyed them. Null when only grass would do. */
  private groundWay(from: Pose, to: AircraftState): LatLon[] | null {
    if (routeBetween(from, to, this.route, 0.05)) return this.route
    const field = airportsNear(this.airports, to, 4)[0]?.airport
    if (!field) return null
    for (const r of field.runways) {
      const f = localFrame(r.ends[0]), axis = f.to(r.ends[1]), len = Math.hypot(...axis)
      const off = (p: LatLon) => { const q = f.to(p); return Math.abs(q[0] * axis[1] - q[1] * axis[0]) / len }
      if (off(from) < 25 && off(to) < 25 && Math.abs(turn(from.hdg, poseOf(to).hdg)) < 20) return []
    }
    const surface = this.surfaces.get(field.local)
    return surface ? taxiRoute(from, to, surface) : null
  }
  /** No pavement to follow: fade out here and in again there, rather than slide across the grass. */
  private setDown(target: Pose) {
    const el = this.o.plane
    this.path = null
    this.history = []
    this.drawTrail(true)
    this.o.onMoving(false)
    el.style.opacity = '0'
    const next = this.state
    this.later(() => {
      if (this.state === next) {
        this.pose = target
        if (!this.away && this.follow) this.wake()
        this.place(); this.scan()
      }
      el.style.opacity = '1'
    }, 190)
  }

  setRoute(route: LatLon[] = []) {
    this.route = route
    const line: [number, number][] = []
    route.forEach((p, i) => {
      const from = route[i - 1]
      if (from) {
        const steps = Math.min(60, Math.ceil(distanceNm(from, p) / 25))
        for (let k = 1; k < steps; k++) { const q = alongGreatCircle(from, p, k / steps); line.push([q.lon, q.lat]) }
      }
      line.push([p.lon, p.lat])
    })
    this.data('route', collection(line.length > 1 ? [shape('LineString', unwrap(line))] : []))
  }

  setChart(chart: ChartKind) {
    this.chart = chart
    if (!this.ready) return
    const on = visibleRasters(chart)
    for (const r of RASTERS) this.map.setLayoutProperty(`chart-${r}`, 'visibility', on.includes(r) ? 'visible' : 'none')
  }

  setTheme(theme: Theme) {
    if (theme === this.theme) return
    this.theme = theme
    this.ripple.theme = theme
    if (this.ready) {
      for (const layer of layers(theme)) for (const [k, v] of Object.entries(layer.paint ?? {})) {
        if (JSON.stringify(this.map.getPaintProperty(layer.id, k as never)) !== JSON.stringify(v)) this.map.setPaintProperty(layer.id, k as never, v as never)
      }
    }
    this.wake()
  }

  setZoom(zoom: number) { if (zoom !== this.zoom) { this.zoom = zoom; this.fit(); this.wake() } }
  setPadding(p: Padding) { this.padding = p; this.fit(); this.wake() }
  setFollow(on: boolean) { this.follow = on; if (on) this.wake() }
  setTalker(t: Talker | null) { this.talker = t; this.voice(); this.wake() }
  setPlaced(list: Placed[]) { this.placed = list; this.place() }
  setAirspace(on: boolean) {
    if (this.wantAirspace === on) return
    this.wantAirspace = on
    this.airspaceKey = ''
    if (on) this.scan(); else { this.airspace = []; this.drawAirspace() }
  }

  /* ---------- other traffic ---------- */

  setTraffic(feed: TrafficFeed | null) { this.feed = feed; this.syncTraffic(); this.voice() }
  setTrafficEls(els: Map<string, HTMLElement>) { this.others = els; this.place() }

  private syncTraffic() {
    const feed = this.feed
    if (!feed) {
      if (this.sim) { this.sim = null; this.simFor = null; this.o.onTraffic([]); this.fit(); this.wake() }
      return
    }
    if (!this.airportsTried) return
    if (this.simFor !== feed.scenario) {
      this.simFor = feed.scenario
      this.sim = new TrafficSim(feed.scenario.steps, trafficFor(feed.scenario, this.airports), this.airports)
      this.called = null
      this.o.onTraffic(this.sim.list)
    }
    const sim = this.sim!, path = this.path, now = performance.now()
    sim.still = this.motion.matches
    if (!sim.enter(feed.step, now, path ? { ms: path.ms, at: f => sampleAt(path, f).pose } : undefined)) return
    this.lastTraffic = now
    this.fit()
    // Point a called aircraft out only once you've had your own look
    const type = feed.scenario.steps.find(s => s.id === feed.step)?.type, next = sim.called(feed.step)
    clearTimeout(this.lookTimer)
    if (next) this.called = { id: next.id, asked: false }
    else if (this.called?.asked) this.note()
    else if (this.called && type !== 'hear') { this.called.asked = true; this.lookTimer = window.setTimeout(() => this.note(), LOOK_MS) }
    this.wake()
  }
  private note() {
    const el = this.called && this.others.get(this.called.id)
    this.called = null
    if (!el || this.dead) return
    el.dataset.noted = ''
    this.later(() => { delete el.dataset.noted }, NOTE_MS)
  }
  /** Another pilot's voice comes from where he is, and moves with him. */
  private voice() {
    const t = this.talker, who = t?.who === 'them' && this.feed ? this.sim?.speaker(this.feed.speaking ?? this.feed.step) : undefined
    const at = who && this.sim!.poseOf(who.id)
    this.ripple.view = this.padding
    this.ripple.talker = t && at ? { ...t, at } : t
  }
  /** Far enough out to see whoever this step puts near you, but no more than that. */
  private fit() {
    this.fitted = Infinity
    const me = this.state, near = me ? this.sim?.near(12) ?? [] : [], el = this.o.container
    if (!me || !near.length) return
    const p = this.padding, w = (el.clientWidth - p.left - p.right) / 2 - 34, h = (el.clientHeight - p.top - p.bottom) / 2 - 34
    if (w < 30 || h < 30) return
    const px = (512 * 2 ** this.zoom) / 360, k = Math.cos((me.lat * Math.PI) / 180)
    let z = 0
    for (const q of near) z = Math.min(z, Math.log2(Math.min(w / (Math.abs(turn(0, q.lon - me.lon)) * px + 0.01), h / ((Math.abs(q.lat - me.lat) / k) * px + 0.01))))
    this.fitted = this.zoom + Math.max(onGround(me) ? -2 : -2.6, z)
  }
  private get wantZoom() { return Math.min(this.zoom, this.fitted) }

  recenter() {
    this.setAway(false)
    const c = this.map.getCenter()
    this.cam = { lat: c.lat, lon: c.lng, zoom: this.map.getZoom(), pad: { ...NO_PADDING, ...this.map.getPadding() } as Padding }
    if (this.motion.matches) this.snapCamera(); else this.wake()
  }

  /* ---------- frame loop: runs only while something moves ---------- */

  private wake() {
    if (this.raf || this.dead) return
    clearTimeout(this.nap)
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    this.raf = 0
    if (this.dead) return
    const dt = Math.min(64, Math.max(0, now - this.last))
    this.last = now
    if (this.path) {
      const t = Math.min(1, Math.max(0, now - this.pathStart) / this.path.ms)
      const { pose, index } = sampleAt(this.path, t)
      this.pose = pose
      if (t >= 1) { this.bankTrail(); this.path = null; this.o.onMoving(false); this.drawTrail(true); this.scan() }
      else if (now - this.lastTrail > 80) { this.lastTrail = now; this.drawTrail(false, index) }
      if (now - this.lastScan > 400) this.scan()
    }
    const flying = this.sim?.update(now, now - this.lastTraffic) ?? false
    this.lastTraffic = now
    if (flying) this.voice()
    const camera = this.follow && !this.away && this.pose ? this.stepCamera(dt) : false
    if (camera) this.applyCamera()
    if (camera) this.map.redraw() // paints now, so chart, aeroplane and rings land in the same frame
    else this.place()
    if (this.path || camera || this.ripple.active || this.sim?.moving) this.raf = requestAnimationFrame(this.tick)
    // Drifting traffic covers a pixel or two a second: 20 frames a second is smooth and spares the battery
    else if (flying) this.nap = window.setTimeout(() => { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this.tick) }, 50)
  }

  private stepCamera(dt: number): boolean {
    const c = this.cam, p = this.pose!, k = settle(dt, this.path ? 160 : 190), kz = settle(dt, 260)
    const dLon = turn(0, p.lon - c.lon), dLat = p.lat - c.lat, dz = this.wantZoom - c.zoom
    const px = (512 * 2 ** c.zoom) / 360
    const sides = ['top', 'right', 'bottom', 'left'] as const
    const dPad = Math.max(...sides.map(s => Math.abs(this.padding[s] - c.pad[s])))
    if (Math.hypot(dLon, dLat) * px < 0.05 && Math.abs(dz) < 0.0005 && dPad < 0.3) {
      if (!dLon && !dLat && !dz && !dPad) return false
      this.cam = { lat: p.lat, lon: p.lon, zoom: this.wantZoom, pad: { ...this.padding } }
      return true
    }
    // A long way off: slide most of it at once rather than crossing the country.
    const catchUp = Math.hypot(dLon, dLat) * px > 4000 ? 1 : k
    c.lat += dLat * catchUp; c.lon += dLon * catchUp; c.zoom += dz * kz
    for (const s of sides) c.pad[s] += (this.padding[s] - c.pad[s]) * k
    return true
  }

  private snapCamera() {
    if (!this.pose) return
    this.cam = { lat: this.pose.lat, lon: this.pose.lon, zoom: this.wantZoom, pad: { ...this.padding } }
    this.applyCamera()
  }

  private applyCamera() {
    const { lat, lon, zoom, pad } = this.cam, el = this.o.container
    // Padding wider than the map itself (split screen, first layout) would push the centre off the world.
    const fit = (a: number, b: number, size: number) => Math.min(1, Math.max(0, size - 80) / Math.max(1, a + b))
    const h = fit(pad.left, pad.right, el.clientWidth), v = fit(pad.top, pad.bottom, el.clientHeight)
    this.map.jumpTo({ center: [lon, lat], zoom, padding: { left: pad.left * h, right: pad.right * h, top: pad.top * v, bottom: pad.bottom * v } })
  }

  /** Positions everything that floats over the chart. Runs right after each map paint. */
  private place = () => {
    if (this.dead) return
    const project = (p: LatLon) => {
      const c = this.map.getCenter().lng
      return this.map.project([c + turn(0, p.lon - c), p.lat])
    }
    const el = this.o.plane
    if (this.pose) {
      const { x, y } = project(this.pose)
      el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${this.pose.hdg.toFixed(2)}deg)`
      el.style.visibility = 'visible'
    } else el.style.visibility = 'hidden'
    const w = this.o.container.clientWidth, h = this.o.container.clientHeight
    for (const m of this.placed) {
      const { x, y } = project(m), off = x < -80 || y < -40 || x > w + 80 || y > h + 40
      m.el.style.visibility = off ? 'hidden' : 'visible'
      m.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`
    }
    this.placeTraffic(project, w, h)
    this.ripple.draw(performance.now(), this.pose, project)
  }

  private placeTraffic(project: (p: LatLon) => { x: number; y: number }, w: number, h: number) {
    const shown = new Map(this.sim?.shown().map(s => [s.d.id, s]))
    for (const [id, el] of this.others) {
      const s = shown.get(id), q = s && project(s.pose)
      if (!s || !q || q.x < -60 || q.y < -60 || q.x > w + 60 || q.y > h + 60) { el.style.visibility = 'hidden'; continue }
      el.style.visibility = 'visible'
      el.style.opacity = s.alpha.toFixed(2)
      el.style.transform = `translate3d(${q.x.toFixed(2)}px,${q.y.toFixed(2)}px,0)`
      el.style.setProperty('--turn', `${s.pose.hdg.toFixed(1)}deg`)
      el.style.setProperty('--size', s.pose.ground ? '0.8' : '1')
      if (!('open' in el.dataset) || !this.pose) continue
      el.dataset.side = q.x > w - this.padding.right - 190 ? 'left' : 'right'
      const line = el.querySelector('[data-rel]'), text = relative(s, this.pose)
      if (line && line.textContent !== text) line.textContent = text
    }
  }

  private resize = () => {
    if (this.dead) return
    const { clientWidth: w, clientHeight: h } = this.o.container
    if (!w || !h) return
    this.map.resize()
    this.ripple.resize(w, h)
    this.fit()
    if (this.follow && !this.away) this.applyCamera()
    if (this.ready) this.map.redraw()
    this.place()
  }

  private setAway(away: boolean) {
    if (!this.follow && away) return
    if (this.away !== away) { this.away = away; this.o.onAway(away) }
  }

  /* ---------- drawing data ---------- */

  private data(id: string, d: Collection) {
    if (this.ready) (this.map.getSource(id) as GeoJSONSource | undefined)?.setData(d as never)
  }

  private onReady = () => {
    this.ready = true
    for (const theme of ['light', 'night'] as const) for (const ink of ['blue', 'magenta'] as const) {
      const id = `hatch-${ink}${theme === 'night' ? '-night' : ''}`
      if (!this.map.hasImage(id)) this.map.addImage(id, hatchImage(ink === 'blue' ? PALETTE[theme].vfrB : PALETTE[theme].vfrC), { pixelRatio: 2 })
    }
    this.setChart(this.chart)
    this.setRoute(this.route)
    this.drawAirports()
    this.drawTrail(true)
    this.drawAirspace()
    this.groundKey = ''
    this.scan()
  }

  private bankTrail() {
    if (!this.path) return
    const { index } = sampleAt(this.path, Math.min(1, (performance.now() - this.pathStart) / this.path.ms))
    this.history.push(...this.path.points.slice(0, index + 1).map((p): [number, number] => [p.lon, p.lat]))
    if (this.pose) this.history.push([this.pose.lon, this.pose.lat])
    if (this.history.length > 300) this.history = this.history.slice(-300)
  }

  private drawTrail(done: boolean, index = 0) {
    const live = !done && this.path && this.pose
      ? [...this.path.points.slice(0, index + 1), this.pose].map((p): [number, number] => [p.lon, p.lat]) : []
    const pts = [...this.history, ...live].filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1])
    this.data('trail', collection(pts.length > 1 ? [shape('LineString', unwrap(pts))] : []))
  }

  private drawAirports() {
    if (!this.airports.length) return
    this.data('airports', collection(this.airports.map(a => shape('Point', [a.lon, a.lat], { id: a.local, towered: a.towered, len: a.runways[0]?.lengthFt ?? 0 }))))
    this.data('airports-runways', collection(this.airports.flatMap(a => a.runways.map(r =>
      shape('LineString', r.ends.map(e => [e.lon, e.lat]))))))
  }

  /** Looks at what is on screen and fetches or draws what belongs there. */
  private scan = () => {
    this.lastScan = performance.now()
    if (!this.ready || this.dead) return
    const zoom = this.map.getZoom(), b = this.map.getBounds(), c = this.map.getCenter()
    const centre = { lat: c.lat, lon: turn(0, c.lng) }

    // Airport diagrams
    if (zoom >= 11.3 && this.airports.length) {
      const radius = Math.min(25, distanceNm(centre, { lat: b.getNorth(), lon: b.getEast() }) + 2)
      const near = airportsNear(this.airports, centre, radius).slice(0, 12).map(x => x.airport)
      if (zoom >= 11.8) for (const a of near.slice(0, 3)) {
        if (this.surfaces.has(a.local)) continue
        loadSurface(a.local).then(s => {
          if (this.dead || this.surfaces.has(a.local)) return
          this.surfaces.set(a.local, s)
          if (this.surfaces.size > 16) this.surfaces.delete(this.surfaces.keys().next().value!)
          this.scan()
        }, () => {})
      }
      const key = near.map(a => a.id + (this.surfaces.has(a.local) ? '+' : '')).sort().join()
      if (key !== this.groundKey) {
        this.groundKey = key
        const all = near.map(a => airportDiagram(a, this.surfaces.get(a.local)))
        for (const layer of ['patch', 'pavement', 'runways', 'paint', 'numbers', 'letters'] as const) this.data(layer, collection(all.flatMap(d => d[layer])))
      }
    }

    // Airspace
    if (this.wantAirspace && zoom >= 6.8) {
      const box = [turn(0, b.getWest()), b.getSouth(), turn(0, b.getEast()), b.getNorth()]
      // The whole screen when close in; just the neighbourhood when that would mean a pile of requests.
      const reach = Math.min(1.6, (box[3] - box[1]) / 2), wide = Math.min(1.9, (box[2] - box[0]) / 2)
      const at = [centre.lon - wide, centre.lat - reach, centre.lon + wide, centre.lat + reach]
      const key = at.map(Math.floor).join()
      if (wide > 0 && key !== this.airspaceKey) {
        this.airspaceKey = key
        loadAirspace(at[0], at[1], at[2], at[3]).then(list => {
          if (this.dead || !this.wantAirspace || this.airspaceKey !== key) return
          this.airspace = list
          this.drawAirspace()
        }, () => { if (this.airspaceKey === key) this.airspaceKey = '' })
      }
    }
    this.markHere()
  }

  private markHere() {
    if (!this.ready) return
    let here: string[] = []
    if (this.pose && this.airspace.length) {
      const field = airportsNear(this.airports, this.pose, 40)[0]?.airport.elevFt ?? 0
      here = airspaceContaining(this.airspace, this.pose, this.pose.altFt, field).filter(a => charted(a) !== null && charted(a) !== 'E700').slice(0, 1).map(a => a.id)
    }
    const key = here.join()
    if (key === this.hereKey) return
    this.hereKey = key
    this.map.setFilter('here', ['in', ['get', 'id'], ['literal', here]])
  }

  private drawAirspace() {
    const areas: Shape[] = [], labels: Shape[] = []
    for (const a of this.airspace) {
      const kind = charted(a)
      if (!kind) continue
      const ink = kind === 'B' || kind === 'D' || (kind === 'SUA' && a.kind !== 'MOA') ? 'blue' : 'magenta'
      // Clockwise rings put the inside on the right, where the hatching and vignette are drawn.
      const polygons = a.polygons.map(rings => rings.map((r, i): Ring => ((ringArea(r) > 0) === (i === 0) ? [...r].reverse() : r)))
      areas.push(shape('MultiPolygon', polygons, { id: a.id, kind, ink }))
      // The one-sided edges go in as lines: polygon rings may be rewound on their way into tiles.
      if (kind === 'SUA' || kind === 'E700') areas.push(shape('MultiLineString', polygons.flat(), { id: a.id, kind: `${kind}-edge`, ink }))
      const hundreds = (ft: number) => String(Math.round(ft / 100))
      const top = a.ceiling ? hundreds(a.ceiling.ft) : '', floor = a.floor.ref === 'SFC' ? 'SFC' : hundreds(a.floor.ft)
      const text = kind === 'B' || kind === 'C' ? `${top}\n${floor}` : kind === 'D' ? `[${top}]` : kind === 'SUA' ? a.name.replace(/ MOA$/, '\nMOA') : ''
      if (text) labels.push(shape('Point', a.label, { text, ink }))
    }
    this.data('airspace', collection(areas))
    this.data('airspace-labels', collection(labels))
    this.markHere()
  }

  /* ---------- weather the network ---------- */

  private later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => { this.timers.delete(id); if (!this.dead) fn() }, ms)
    this.timers.add(id)
  }

  private onOnline = () => {
    this.airspaceKey = ''
    // setTiles, not refreshTiles: the latter marks failed tiles as drawable and MapLibre then throws on them.
    if (this.ready) for (const r of visibleRasters(this.chart)) this.map.getSource<RasterTileSource>(`chart-${r}`)?.setTiles([chartTiles(r)])
    this.scan()
  }

  private onMotionPref = () => { this.ripple.still = this.motion.matches; if (this.sim) this.sim.still = this.motion.matches; this.wake() }
}

/** Like a traffic display: hundreds of feet above or below you, and which way it's going. */
function relative(s: Shown, me: Pose): string {
  const nm = distanceNm(me, s.pose), far = nm < 0.1 ? 'close by' : `${nm < 9.95 ? nm.toFixed(1) : Math.round(nm)} miles`
  if (s.pose.ground) return `On the ground, ${far}`
  const d = Math.round((s.pose.altFt - me.altFt) / 100), n = String(Math.abs(d)).padStart(2, '0')
  return `${d === 0 ? '00' : d > 0 ? `+${n}` : `\u2212${n}`}${s.climbing > 0 ? ' climbing' : s.climbing < 0 ? ' descending' : ''}, ${far}`
}

/** How a volume is drawn, or null when the chart would not draw it. */
function charted(a: Airspace): 'B' | 'C' | 'D' | 'E' | 'E700' | 'SUA' | null {
  if (a.kind === 'B' || a.kind === 'C' || a.kind === 'D') return a.kind
  if (a.kind === 'E') return a.floor.ref === 'SFC' ? 'E' : a.floor.ref === 'AGL' && a.floor.ft === 700 ? 'E700' : null
  return a.kind === 'A' || a.kind === 'other' ? null : 'SUA'
}

/** Keep a line continuous across the date line. */
function unwrap(line: [number, number][]): [number, number][] {
  let prev = line[0][0]
  return line.map(([x, y]) => { prev += turn(0, x - prev); return [prev, y] })
}
