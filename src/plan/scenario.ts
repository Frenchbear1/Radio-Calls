/**
 * Writes the radio calls for a flight as an ordinary Scenario.
 *
 * Rules it follows: controller lines use 7110.65 phraseology, pilot lines the AIM; a new controller
 * always hears the full call sign and the pilot only shortens it after ATC does; anything the data
 * doesn't tell us (taxiways, gates, real clearances) is kept generic and said so in the text.
 */
import type { AircraftState, Element, Forbidden, HearStep, LatLon, Ref, Role, Scenario, Step, TalkStep, TrafficAircraft } from '../core/types'
import { altAt, compass, courseAt, courseTrue, destination, distNm, norm360, pointAt, turn, type Profile, type Track } from './geo'
import { declination } from './magvar'
import { mhz as fmt, feet, hdg3, round100, rwy, seeded } from './text'
import { addMin, approachSay, approachWords, cap, el, must, nice, NO_ACTIVE, NO_ADVISE, SAY, suaWords, typeWords } from './callkit'
import { REF } from './refs'
import { magWind, visWords } from './wx'
import { pick, stationName, CENTER, type Facility } from './freqs'
import type { Data, Iap } from './data'
import type { Ramp, Taxi } from './ground'
import type { Airport, AirspaceHit, FreqKind, Note, RoutePoint, Rules, Runway, Weather } from './types'

export interface ScenarioInput {
  id: string; title: string; rules: Rules; ff: boolean; cruiseFt: number
  aircraft: Scenario['aircraft']
  dep: Airport; dest: Airport; depRwy: Runway; destRwy: Runway
  points: RoutePoint[]; line: LatLon[]
  track: Track; prof: Profile
  hits: AirspaceHit[]; segs: Facility[]
  wx: { dep?: Weather; dest?: Weather }
  approach?: Iap | 'visual'
  sid?: string
  atisFreq: (phase: 'departure' | 'arrival') => { mhz: string; kind: FreqKind } | undefined
  data: Data
  /** Where it's parked and the way to the runway, where the pavement is surveyed */
  start?: Ramp; out?: Taxi
  /** Where it parks, and the same route read from the ramp out */
  park?: Ramp; back?: Taxi
}
interface TalkOpts { hint: string; refs: Ref[]; tip?: string; alternates?: string[]; forbidden?: Forbidden[]; state?: AircraftState; freq?: string }

export function buildScenario(x: ScenarioInput): { scenario: Scenario; notes: Note[] } {
  const { dep, dest, track, prof, data, hits } = x, ifr = x.rules === 'IFR', D = track.total, cruise = x.cruiseFt, type = x.aircraft.type
  const rnd = seeded(x.id + x.aircraft.callsign), notes: Note[] = [], steps: Step[] = [], traffic: TrafficAircraft[] = []
  const kind = typeWords(type, x.aircraft.callsign)
  let short = false, d = 0, ownName = ''

  /* ---------- where the airplane is ---------- */
  const mag = (p: LatLon, trueDeg: number) => Math.round(norm360(trueDeg - declination(p.lat, p.lon))) || 360
  const round = (p: LatLon) => ({ lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5 })
  const phaseAt = (nm: number): AircraftState['phase'] => { const v = altAt(prof, nm + 0.5) - altAt(prof, nm - 0.5); return v > 20 ? 'climb' : v < -20 ? 'descent' : 'cruise' }
  /** Position along the route. Never goes backwards, so the map always moves forward. */
  const on = (nm: number, altFt?: number): AircraftState => {
    d = Math.max(d, Math.min(nm, D))
    const p = pointAt(track, d)
    return { ...round(p), altFt: altFt ?? round100(altAt(prof, d)), hdg: mag(p, courseAt(track, d)), phase: phaseAt(d) }
  }
  const place = (p: LatLon, altFt: number, hdg: number, phase: AircraftState['phase']): AircraftState => ({ ...round(p), altFt: Math.round(altFt), hdg: Math.round(norm360(hdg)) || 360, phase })
  const ramp = (a: Airport) => {
    const r = a === dep ? x.start : x.park, t = a === dep ? x.out : x.back
    if (r) return place(r, a.elevFt, mag(r, t?.outHdg ?? 360), 'ramp')
    // Nobody has drawn this ramp. Beside the longest runway beats on top of it.
    const w = a.runways.reduce((p, q) => (q.lengthFt > p.lengthFt ? q : p)), off = distNm(w, a), turnTo = turn(w.headingTrue, courseTrue(w, a))
    if (Math.abs(off * Math.sin((turnTo * Math.PI) / 180)) > 0.08) return place(a, a.elevFt, w.headingMag, 'ramp')
    return place(destination(destination(w, w.headingTrue, w.lengthFt / 6076 / 2), w.headingTrue + (turnTo < 0 ? -90 : 90), 0.12), a.elevFt, w.headingMag, 'ramp')
  }
  /** nm out along the final course (negative = down the runway), and nm left of it */
  const rel = (r: Runway, out: number, left = 0): LatLon => { const p = destination(r, r.headingTrue + 180, out); return left ? destination(p, r.headingTrue - 90, left) : p }
  const from = (a: Airport, s: LatLon) => { const nm = Math.max(1, Math.round(distNm(a, s))), dir = compass(mag(a, courseTrue(a, s))); return { nm, dir, text: `${nm} ${nm === 1 ? 'mile' : 'miles'} ${dir}` } }
  const sideEls = (pos: ReturnType<typeof from>, a: Airport): Element[] => [el.num(pos.nm, `${pos.nm} miles`), el.say(cap(pos.dir), [pos.dir, `${pos.dir} of ${a.spoken.toLowerCase()}`, `to the ${pos.dir}`], must)]

  /* ---------- step writers ---------- */
  const id = () => `s${steps.length + 1}`
  function clean<T extends object>(o: T): T { for (const k in o) if (o[k] === undefined) delete o[k]; return o }
  const hear = (role: Role, station: string, text: string, freq?: string, o: { state?: AircraftState; situation?: string } = {}) => {
    if (text.includes('{cs}')) short = true
    steps.push(clean<HearStep>({ id: id(), type: 'hear', role, station, text, freq, ...o }))
  }
  /** Puts another airplane on the chart where the line just heard says it is. */
  const other = (callsign: string, kind: string, state: AircraftState, o: Pick<TrafficAircraft, 'then' | 'runway'> & { speaks?: boolean } = {}) => {
    const step = `s${steps.length}`, known = traffic.find(t => t.callsign === callsign), { speaks, ...rest } = o
    if (known) { known.anchors.push({ step, ...state }); Object.assign(known, rest); return }
    traffic.push({ id: `t${traffic.length + 1}`, callsign, type: kind, icon: 'single', role: 'story', anchors: [{ step, ...state }], ...rest, ...(speaks ? { speaks: [step] } : {}) })
  }
  const own = (s: string) => (short ? s : s.replaceAll('{cs}', '{CS}'))
  const talk = (to: string, situation: string, ideal: string, elements: Element[], o: TalkOpts) =>
    steps.push(clean<TalkStep>({ id: id(), type: 'talk', to, situation, state: o.state, freq: o.freq, ideal: own(ideal), alternates: o.alternates?.map(own), elements, allowShortCallsign: short || undefined, forbidden: o.forbidden, hint: o.hint, tip: o.tip, refs: o.refs }))
  const ack = (to: string, freq: string | undefined, situation = 'Acknowledge.') => talk(to, situation, 'Roger, {cs}', [el.cs(), el.say('An acknowledgment', ['roger', 'wilco', 'thanks', 'copy'], nice)], { hint: 'Your call sign is enough.', refs: [REF.contact], freq })
  const newStation = () => { short = false }
  const f = (a: Airport, kinds: FreqKind[], at?: AircraftState) => { const r = pick(a, kinds, data, at ?? pointAt(track, a === dep ? Math.min(12, D) : Math.max(0, D - 12)), at?.altFt ?? a.elevFt + 1000); return r && fmt(r.mhz) }
  const look = (freq: string | undefined) => (freq ? '' : " This frequency isn't in our data, so check the chart supplement for it.")
  const readbackSquawkVfr = (S: string, freq: string | undefined, situation = 'Acknowledge and set 1200.') => talk(S, situation, 'Squawk VFR, {cs}', [el.say('Squawk VFR', SAY.squawkVfr, must), el.cs()], { hint: 'The code and your call sign.', refs: [REF.jTerminate], freq })

  /* ---------- made-up but legal details ---------- */
  let code = ''
  do code = String(1 + Math.floor(rnd() * 6)) + [0, 0, 0].map(() => Math.floor(rnd() * 8)).join(''); while (/00$|^1[0-2]/.test(code))
  const letters = 'ABCDEFGHKLMPQRSTVWXY'
  const infoDep = letters[Math.floor(rnd() * letters.length)], infoDest = letters[(letters.indexOf(infoDep) + 3 + Math.floor(rnd() * 9)) % letters.length]

  /* ---------- weather ---------- */
  /** How an automated station reads it: one item at a time, and it can't see above 12,000 feet. */
  const machine = (wind: string, vis: string | undefined, falling: string | undefined, clouds: string, t: string | undefined, d: string | undefined, alt: string | undefined) => {
    const seen = clouds.split(/, (?=few|scattered|broken|overcast|ceiling|\d)/).filter(c => { const h = /\d[\d,]*/.exec(c); return h && Number(h[0].replace(/,/g, '')) <= 12000 }).join(', ')
    return [cap(wind), vis && `Visibility ${vis}`, falling && cap(falling), `Sky condition ${seen || 'clear below 12,000'}`,
      t !== undefined && `Temperature ${t} Celsius${d !== undefined ? `, dewpoint ${d} Celsius` : ''}`, alt && `Altimeter ${alt}`].filter(Boolean).join('. ')
  }
  const wxText = (w: Weather | undefined, a: Airport, r: Runway) => {
    if (!w) {
      const wind = `wind ${hdg3(norm360(Math.round(r.headingMag / 10) * 10) || 360)} at 8`
      return { time: '1753', wind, altimeter: '30.02' as string | undefined, body: `${wind}, visibility 10, sky clear, temperature 22, dewpoint 14, altimeter 30.02`, machine: machine(wind, '10', undefined, '', '22', '14', '30.02') }
    }
    const wind = w.windKt === 0 ? 'wind calm' : w.windDir === null ? `wind variable at ${w.windKt}` : `wind ${hdg3(magWind(w.windDir, declination(a.lat, a.lon)))} at ${w.windKt}${w.gustKt ? ` gust ${w.gustKt}` : ''}`
    const deg = (t: number) => (Math.round(t) < 0 ? `minus ${Math.abs(Math.round(t))}` : String(Math.abs(Math.round(t))))
    return { time: /\b\d{2}(\d{4})Z\b/.exec(w.raw)?.[1] ?? '1753', wind, altimeter: w.altimeter, machine: machine(wind, w.visSm && visWords(w.visSm), w.falling, w.clouds, w.tempC === undefined ? undefined : deg(w.tempC), w.dewC === undefined ? undefined : deg(w.dewC), w.altimeter),
      body: [wind, w.visSm && `visibility ${visWords(w.visSm)}`, w.falling, w.clouds, w.tempC !== undefined && `temperature ${deg(w.tempC)}`, w.dewC !== undefined && `dewpoint ${deg(w.dewC)}`, w.altimeter && `altimeter ${w.altimeter}`].filter(Boolean).join(', ') }
  }
  const wDep = wxText(x.wx.dep, dep, x.depRwy), wDest = wxText(x.wx.dest, dest, x.destRwy)
  const fieldName = (a: Airport) => (/\b(airport|field|airpark|base|airfield|jetport)\b/i.test(a.name) ? a.name : `${a.name.split('/')[0].trim()} Airport`)
  const iap = x.approach && x.approach !== 'visual' ? x.approach : null
  const appName = iap ? approachWords(iap[0], x.destRwy) : `visual approach runway ${rwy(x.destRwy.id)}`
  /** Plays the ATIS or AWOS. True when there's a letter to report. */
  const broadcast = (a: Airport, phase: 'departure' | 'arrival', letter: string, state: AircraftState): boolean => {
    const src = x.atisFreq(phase), w = phase === 'departure' ? wDep : wDest, r = phase === 'departure' ? x.depRwy : x.destRwy
    const situation = (phase === 'departure' ? x.wx.dep : x.wx.dest) ? 'Built from the latest report for this airport.' : 'Practice weather. No live report was available.'
    if (!src) return false
    if (a.towered && src.kind === 'ATIS') {
      const inUse = ifr && phase === 'arrival' ? `${cap(appName)} in use. ` : ''
      hear('atis', `${a.spoken} ATIS`, `${fieldName(a)} information ${letter}, ${w.time} Zulu, ${w.body}. ${inUse}Landing and departing runway ${rwy(r.id)}. Advise on initial contact you have information ${letter}.`, src.mhz, { state, situation })
      return true
    }
    hear('atis', `${a.spoken} ${src.kind}`, `${fieldName(a)} automated weather observation, ${w.time} Zulu. ${w.machine}.`, src.mhz, { state, situation })
    return false
  }

  /* ---------- who's working us ---------- */
  const seg0 = x.segs[0] as Facility | undefined
  const role = (s: Facility): Role => (s.kind === 'center' ? 'center' : ownName ? 'departure' : 'approach')
  const starts = (t: string) => hits.find(h => h.type === t && h.enterNm < 0.5), ends = (t: string) => hits.find(h => h.type === t && h.exitNm > D - 0.5)
  const inB0 = starts('B'), inC0 = inB0 ? undefined : starts('C'), destB = ends('B'), destC = destB ? undefined : ends('C')
  const radarDep = dep.towered && !!seg0 && !!(inB0 || inC0)
  const ff = !ifr && x.ff && !!seg0?.mhz && (dep.towered || D > 14)
  if (!ifr && x.ff && !ff) notes.push({ level: 'info', text: seg0?.mhz ? 'This hop is too short for flight following to be worth asking for, so the practice run leaves it out.' : `No approach or Center frequency is listed near ${dep.ident}, so the practice run has no flight following.` })
  const contact = ifr || ff
  if (!ifr && !dep.towered && inB0) notes.push({ level: 'stop', text: `${dep.name} is inside Class B airspace. Get your clearance by radio or phone before you take off; the practice calls start after that.` })
  /** Where the first Class B ahead starts. Every VFR call that leads up to it has to happen before then. */
  const shelf = ifr ? D : hits.find(h => h.type === 'B' && h.enterNm >= 0.5)?.enterNm ?? D
  const goal = compass(mag(dep, courseTrue(dep, pointAt(track, Math.min(15, D)))))
  const to = dest.spoken, R0 = rwy(x.depRwy.id)
  const depCrs = mag(dep, courseAt(track, 0.1)), swing = turn(x.depRwy.headingMag, depCrs), crs10 = norm360(Math.round(depCrs / 10) * 10) || 360
  /** First altitude: a round number well clear of the ground, never above cruise */
  const first = Math.min(cruise, Math.max(3000, Math.ceil((dep.elevFt + 2500) / 1000) * 1000))
  const capB = Math.min(cruise, 2000 + Math.ceil(dep.elevFt / 1000) * 1000)
  const later = cruise > first ? `, expect ${feet(cruise)} 10 minutes after departure` : ''

  const handoff = (r: Role, station: string, next: string, freq: string | undefined, state: AircraftState, cur?: string) => {
    hear(r, station, `{cs}, contact ${next}${freq ? `, ${freq}` : ''}.`, cur, { state })
    talk(station, `Answer before you change frequency.${look(freq)}`, freq ? `${freq}, {cs}` : `Contact ${next}, {cs}`, freq ? [el.freq(freq), el.cs()] : [el.fac(next), el.cs()],
      { hint: 'The number, then who you are.', refs: [REF.contact, REF.jTransfer], freq: cur, alternates: freq ? [`Contact ${next}, ${freq}, {cs}`] : undefined })
    newStation()
  }
  const altCall = (now: number, target: number, falling = false) => {
    if (falling) return { text: `${feet(now)} descending`, els: [el.alt(now, `At ${feet(now)}`, { why: 'ATC uses it to check your Mode C readout.' }), el.say('Descending', ['descending', 'in the descent', 'on the way down'], nice)] }
    if (target - now >= 200) return { text: `${feet(now)} climbing ${feet(target)}`, els: [el.alt(now, `Leaving ${feet(now)}`, { weight: 'standard', why: 'ATC uses it to check your Mode C readout.' }), el.alt(target, `Climbing to ${feet(target)}`)] }
    return { text: `level ${feet(now)}`, els: [el.alt(now, `Level ${feet(now)}`, { why: 'ATC uses it to check your Mode C readout.' })] }
  }
  let served = false
  if (dep.towered) toweredDeparture(); else ctafDeparture()

  /* ================= departure ================= */
  function clearanceEls(limitWords: string[]): Element[] {
    return [el.say('Clearance limit', limitWords), el.say('Route', ['as filed', 'then as filed', 'filed route']), el.alt(first, `Maintain ${feet(first)}`), ...(later ? [el.alt(cruise, `Expect ${feet(cruise)}`, nice)] : [])]
  }
  function toweredDeparture() {
    /** The real way there, one runway crossing at a time. */
    function taxiOut(t: Taxi) {
      const route = t.via.join(', '), R = rwy(x.depRwy.id), many = t.crossings.length, now = many === 1 && rnd() < 0.5
      const first = many ? `, ${now ? 'cross' : 'hold short of'} runway ${t.crossings[0].runway}` : ''
      const crossEls = (c: string, cross: boolean) => [cross ? el.cross() : el.short(), el.rwy(c, { why: 'Which runway matters as much as the instruction.' })]
      const spot = (i: number) => (t.crossings[i] ? place(t.crossings[i].hold, dep.elevFt, mag(dep, t.crossings[i].hdgTrue), 'taxi') : place(t.hold, dep.elevFt, mag(dep, t.holdHdg), 'taxi'))
      hear('ground', G, `${onGround ? '{cs}' : `{CS}, ${G}`}, runway ${R}, taxi via ${route}${first}.`, gnd,
        { situation: `The route follows the FAA's airport map. Ground may send you another way on the day.${t.backTaxi > 150 ? ` No taxiway reaches the end of runway ${R}, so expect to back-taxi on it.` : ''}` })
      talk(G, 'Read the taxi instruction back.', `Runway ${R}, taxi via ${route}${first}, {cs}`,
        [el.rwy(R, { why: 'Ground has to hear the assigned runway from you.' }), ...t.via.map(v => el.twy(v)), ...(many ? crossEls(t.crossings[0].runway, now) : []), el.cs()],
        { hint: `Runway, the taxiways in order, ${many ? (now ? 'the crossing, ' : 'the hold short, ') : ''}your call sign.`, refs: [REF.taxi, REF.jTaxi], freq: gnd, state: ramp(dep), tip: 'You need a separate clearance to cross each runway on the way. If you hear "hold short", it has to be in your readback.' })
      if (now || !many) return
      t.crossings.forEach((c, i) => {
        const next = t.crossings[i + 1], more = next ? `, hold short of runway ${next.runway}` : ''
        hear('ground', G, `{cs}, cross runway ${c.runway}${more}.`, gnd, { state: spot(i), situation: `You're holding short of runway ${c.runway}.` })
        talk(G, 'Read back the crossing.', `Cross runway ${c.runway}${more}, {cs}`, [...crossEls(c.runway, true), ...(next ? crossEls(next.runway, false) : []), el.cs()],
          { hint: `Cross, the runway${next ? ', the next hold short' : ''}, your call sign.`, refs: [REF.taxi, REF.jTaxi], freq: gnd, tip: 'Look both ways before you cross, clearance or not.' })
      })
    }
    const hasAtis = broadcast(dep, 'departure', infoDep, ramp(dep)), info = hasAtis ? `, information ${infoDep}` : '', infoEl = hasAtis ? [el.atis(infoDep)] : []
    const cd = f(dep, ['CD']), gnd = f(dep, ['GND']), twr = f(dep, ['TWR']), G = `${dep.spoken} Ground`, T = `${dep.spoken} Tower`
    const C = cd ? `${dep.spoken} Clearance` : G, cr: Role = cd ? 'clearance' : 'ground', cf = cd ?? gnd
    const depFreq = seg0?.mhz, S0 = seg0 ? stationName(seg0, true) : ''
    let onGround = false // already talking to ground because there's no clearance frequency
    const correct = () => { hear(cr, C, cd ? `{cs}, readback correct. Contact ground${gnd ? `, ${gnd},` : ''} when ready to taxi.` : '{cs}, readback correct. Advise ready to taxi.', cf); if (cd) newStation(); else onGround = true }
    if (ifr) {
      talk(C, `You're parked and ready for your IFR clearance to ${to}.${look(cf)}`, `${C}, {CS}, IFR to ${to}${info}, ready to copy`,
        [el.fac(C), el.cs(), el.say('IFR and where to', [`ifr to ${to.toLowerCase()}`, 'ifr to', 'ifr clearance', 'ifr'], must), ...infoEl, el.say('Ready to copy', ['ready to copy', 'request clearance', 'requesting clearance', 'pick up our clearance', 'clearance'], nice)],
        { hint: 'Who they are, who you are, IFR to where, the ATIS letter.', refs: [REF.pretaxi, REF.contact], freq: cf, tip: 'Have a pen ready. The clearance comes in the same order each time: limit, route, altitude, frequency, squawk.' })
      const route = x.sid ? `${x.sid.replace(/(\d)/, ' $1')} departure, then as filed` : 'as filed'
      hear(cr, C, `{CS}, ${C}, cleared to ${fieldName(dest)}, ${route}, maintain ${feet(first)}${later}${depFreq ? `, departure frequency ${depFreq}` : ''}, squawk ${code}.`, cf, { situation: 'A typical clearance. The real one may change your route or first altitude, so copy what you hear.' })
      talk(C, 'Read the clearance back.', `Cleared to ${fieldName(dest)}, ${route}, maintain ${feet(first)}${later}, ${depFreq ? `departure ${depFreq}, ` : ''}squawk ${code}, {CS}`,
        [...clearanceEls([`cleared to ${to.toLowerCase()}`, to.toLowerCase(), 'cleared to']), ...(depFreq ? [el.freq(depFreq, { weight: 'standard' })] : []), el.sq(code), el.cs()],
        { hint: 'Limit, route, altitude, frequency, transponder, call sign.', refs: [REF.readback, REF.jClearance, REF.r123], freq: cf })
      correct()
    } else if (ff || radarDep) {
      talk(C, `You're parked at ${dep.name}, going VFR to ${to} at ${feet(cruise)}${ff ? ", and you'd like flight following" : ''}.${look(cf)}`, `${C}, {CS}, ${type}, VFR to ${to} at ${feet(cruise)}${info}${ff ? ', request flight following' : ''}`,
        [el.fac(C), el.cs(), el.say('Aircraft type', kind, { why: 'It goes on the strip and sets your spacing.' }), el.say('VFR and where to', [`vfr to ${to.toLowerCase()}`, 'vfr to', to.toLowerCase(), 'vfr'], must), el.alt(cruise, `Cruising at ${feet(cruise)}`, { weight: 'standard' }), ...infoEl, ...(ff ? [el.say('Flight following', SAY.flightFollowing, must)] : [])],
        { hint: "Call sign, type, VFR to where, altitude, ATIS letter, and what you're asking for.", refs: [REF.radarVfr, REF.contact], freq: cf, tip: cd ? 'Some towers want this on ground instead. The ATIS usually says so.' : undefined })
      const limited = (inB0 || inC0) && capB < cruise
      const lim = inB0 ? `cleared out of Bravo airspace, maintain ${feet(capB)} while in Bravo airspace` : limited ? `maintain VFR at or below ${feet(capB)}` : 'maintain VFR'
      hear(cr, C, `{CS}, ${C}, ${lim}${depFreq ? `, departure frequency ${depFreq}` : ''}, squawk ${code}.`, cf, { situation: 'Typical wording. Expect a different altitude or code on the day.' })
      talk(C, 'Read it back.', `${inB0 ? `Cleared out of Bravo airspace, maintain ${feet(capB)}` : cap(lim)}${depFreq ? `, departure ${depFreq}` : ''}, squawk ${code}, {CS}`,
        [inB0 ? el.say('Cleared out of Bravo', ['cleared out of bravo', 'cleared out of the bravo', 'cleared out of class bravo'], must) : el.say('Maintain VFR', ['maintain vfr', 'maintaining vfr', 'vfr'], nice),
          ...(inB0 || limited ? [el.alt(capB, inB0 ? `Maintain ${feet(capB)}` : `At or below ${feet(capB)}`)] : []), ...(depFreq ? [el.freq(depFreq, { weight: 'standard' })] : []), el.sq(code), el.cs()],
        { hint: 'Any altitude limit, the frequency, the squawk, your call sign.', refs: [REF.readback, inB0 ? REF.jClassB : REF.radarVfr], freq: cf })
      correct()
    }

    /* ground */
    const where = ifr ? `IFR to ${to}` : contact || radarDep ? `VFR to ${to}` : `VFR to the ${goal}`
    const at = x.start?.say ?? 'ramp', atEl = el.say('Where you are', ['at the ramp', 'on the ramp', 'ramp', 'parking', 'hangar', 'apron', 'terminal', 'fbo', at.toLowerCase(), ...(at.includes('general aviation') ? ['general aviation', 'ga ramp', 'ga parking'] : [])], { why: 'Ground may not see you, and the taxi route starts from here.' })
    talk(G, `You're at the ${at}, ready to taxi.${look(gnd)}`, onGround ? `${G}, {cs}, at the ${at}, ready to taxi` : `${G}, {CS}, at the ${at}, ${where}${info}, ready to taxi`,
      onGround ? [el.fac(G), el.cs(), atEl, el.say('Ready to taxi', ['ready to taxi', 'request taxi', 'taxi'], must)]
        : [el.fac(G), el.cs(), atEl, el.say(ifr ? 'IFR or where to' : 'VFR and which way', [ifr ? 'ifr' : 'vfr', to.toLowerCase(), goal]), ...infoEl, el.say('Ready to taxi', ['ready to taxi', 'request taxi', 'like to taxi', 'taxi'], must)],
      { hint: 'Who, where you are, what you want, and the ATIS letter.', refs: [REF.taxi], freq: gnd, state: ramp(dep) })
    if (x.out?.via.length) taxiOut(x.out); else {
    hear('ground', G, `${onGround ? '{cs}' : `{CS}, ${G}`}, runway ${R0}, taxi via the parallel taxiway.`, gnd, { situation: "We don't have today's taxi route, so this one is simplified. At the airport, write down every taxiway and hold short." })
    talk(G, 'Read the taxi instruction back.', `Runway ${R0}, taxi via the parallel, {cs}`, [el.rwy(x.depRwy.id, { why: 'Ground has to hear the assigned runway from you.' }), el.say('Taxi route', ['parallel', 'via the parallel', 'taxi via'], nice), el.cs()],
      { hint: 'Runway first, then the route, then your call sign.', refs: [REF.taxi, REF.jTaxi], freq: gnd, state: place(dep, dep.elevFt, x.depRwy.headingMag + 180, 'taxi'), tip: 'You need a separate clearance to cross each runway on the way. If you hear "hold short", it has to be in your readback.' })
    }

    /* tower */
    newStation()
    const hold = x.out ? place(x.out.hold, dep.elevFt, mag(dep, x.out.holdHdg), 'taxi') : place(rel(x.depRwy, 0, 0.05), dep.elevFt, x.depRwy.headingMag + 90, 'taxi')
    talk(T, `Run-up complete, holding short of runway ${R0}.${look(twr)}`, `${T}, {CS}, holding short runway ${R0}, ready for departure${ifr ? ', IFR' : `, ${goal}bound`}`,
      [el.fac(T), el.cs(), el.rwy(x.depRwy.id), el.say('Ready', ['ready for departure', 'ready for takeoff', 'ready to go', 'ready'], must), ...(ifr ? [] : [el.say('Direction', [`${goal}bound`, goal, `to the ${goal}`], nice)])],
      { hint: "Name the runway and say you're ready.", refs: [REF.comms], state: hold, freq: twr })
    if (rnd() < 0.6) {
      hear('tower', T, `{CS}, ${T}, hold short of runway ${R0}, traffic 2 mile final.`, twr)
      other('Cherokee 52B', 'Piper Cherokee', place(rel(x.depRwy, 2), dep.elevFt + 640, x.depRwy.headingMag, 'final'), { runway: x.depRwy.id })
      talk(T, 'Someone is landing first. Answer the tower.', `Hold short runway ${R0}, {CS}`, [el.say('Hold short', ['hold short', 'holding short', 'hold short of'], { weight: 'critical', why: 'Controllers must hear the hold short read back.' }), el.rwy(x.depRwy.id), el.cs()],
        { hint: `Repeat the hold short and the runway. "Roger" isn't enough.`, refs: [REF.taxi, REF.jTaxi], freq: twr })
      hear('tower', T, `Cherokee 52B, turn off when able, contact ground.`, twr)
      other('Cherokee 52B', 'Piper Cherokee', place(rel(x.depRwy, -(x.depRwy.lengthFt / 6076) * 0.6), dep.elevFt, x.depRwy.headingMag, 'runway'), { then: 'taxi-clear', runway: x.depRwy.id })
    }
    const heldFirst = steps[steps.length - 1].type === 'hear'
    const side = x.depRwy.rightTraffic ? 'right' : 'left', a = Math.abs(swing), dirWord = swing < 0 ? 'left' : 'right'
    const go = ifr ? (a <= 40 ? 'fly runway heading' : `turn ${dirWord} heading ${hdg3(crs10)}`) : a <= 25 ? 'straight-out departure approved' : a <= 135 ? `${dirWord} turn ${goal}bound approved` : `${side} downwind departure approved`
    const goEl = ifr ? (a <= 40 ? el.say('Fly runway heading', ['runway heading', 'fly runway heading', 'maintain runway heading'], must) : el.hdg(crs10))
      : el.say('Your departure', a <= 25 ? ['straight out', 'straight out departure', 'straight out approved'] : a <= 135 ? [`${dirWord} turn`, `${dirWord} turnout`, `turn ${dirWord}`] : [`${side} downwind`, 'downwind departure', `${side} downwind departure`])
    hear('tower', T, `${heldFirst ? '{CS}' : `{CS}, ${T}`}, ${go}, runway ${R0}, ${wDep.wind}, cleared for takeoff.`, twr)
    talk(T, 'Read back the takeoff clearance.', `${cap(go)}, runway ${R0}, cleared for takeoff, {CS}`, [goEl, el.rwy(x.depRwy.id), el.say('Cleared for takeoff', SAY.takeoff, must), el.cs()],
      { hint: 'The departure instruction, runway, cleared for takeoff, call sign.', refs: [REF.readback, REF.jTakeoff], freq: twr, state: place(x.depRwy, dep.elevFt, x.depRwy.headingMag, 'runway') })
    const off = Math.min(2, D * 0.12, Math.max(0.5, shelf - 2)), next = Math.min(off + 1, Math.max(off + 0.3, shelf - 1)), low = round100(Math.max(dep.elevFt + 700, altAt(prof, off)))
    if (!contact && !radarDep) {
      const leave = Math.max(0.8, Math.min(starts('D')?.exitNm ?? 5, D * 0.4, ...hits.filter(h => 'BCD'.includes(h.type) && h.enterNm >= 0.5).map(h => h.enterNm - 2)))
      hear('tower', T, '{cs}, frequency change approved.', twr, { state: on(leave), situation: `You're leaving ${dep.spoken}'s airspace to the ${goal}. You could also have asked for this.` })
      ack(T, twr, 'Answer, then change frequency.')
      newStation()
      return
    }
    const tgt = ifr ? first : inB0 || inC0 ? capB : cruise
    handoff('tower', T, S0, depFreq, on(off, Math.min(tgt, low)), twr)
    const now = Math.min(tgt, Math.max(low + 200, round100(altAt(prof, next)))), st = on(next, now), c = altCall(now, tgt)
    talk(S0, `You've switched to departure, passing ${feet(now)}${tgt > now ? ` for ${feet(tgt)}` : ''}.${look(depFreq)}`, `${S0}, {CS}, ${c.text}`, [el.fac(S0), el.cs(), ...c.els],
      { hint: "Who they are, who you are, the altitude you're leaving and the one you're climbing to.", refs: [REF.departure, REF.artcc], freq: depFreq, state: st, tip: 'No need for "with you". The altitudes are the useful part.' })
    served = true
    if (ifr) return climbOut(S0, 'departure', depFreq, 'radar contact')
    const held = tgt < cruise
    hear('departure', S0, `{CS}, ${S0}, radar contact${held ? '' : ', proceed on course, maintain VFR'}.`, depFreq)
    if (held) ack(S0, depFreq)
    else talk(S0, 'Acknowledge.', 'On course, {CS}', [el.say('On course', ['on course', 'own navigation', 'maintain vfr', 'roger', 'wilco'], nice), el.cs()], { hint: 'Short is fine.', refs: [REF.contact], freq: depFreq })
    const zone = inB0 ?? inC0
    if (held) {
      hear('departure', S0, inB0 ? '{cs}, leaving Bravo airspace, resume own navigation, resume appropriate VFR altitudes.' : '{cs}, proceed on course, resume appropriate VFR altitudes.', depFreq, { state: on(Math.min(zone!.exitNm, D * 0.45, Math.max(next, shelf - 2)), tgt) })
      talk(S0, `You can climb to ${feet(cruise)} and go on course.`, `On course, climbing ${feet(cruise)}, {cs}`, [el.say('On course or own navigation', ['on course', 'own navigation', 'resuming own navigation', 'own nav']), el.alt(cruise, `Climbing to ${feet(cruise)}`, nice), el.cs()], { hint: "Say what you're doing now.", refs: [REF.contact], freq: depFreq })
    }
    // With a Class B just ahead they keep you, since the clearance has to come from them
    if (!ff && !(shelf < D && shelf - (zone?.exitNm ?? 0) < 20)) {
      hear('departure', S0, '{cs}, radar service terminated, squawk VFR, frequency change approved.', depFreq, { state: on(Math.min((zone?.exitNm ?? 5) + 2, D * 0.5)) })
      readbackSquawkVfr(S0, depFreq, "You're on your own from here.")
      served = false; newStation()
    }
  }
  function climbOut(S: string, r: Role, freq: string | undefined, lead: string) {
    if (cruise > first) {
      hear(r, S, `{CS}, ${S}, ${lead}, climb and maintain ${feet(cruise)}.`, freq)
      talk(S, 'Read back the climb.', `Climb and maintain ${feet(cruise)}, {CS}`, [el.alt(cruise, `Climb to ${feet(cruise)}`), el.cs()], { hint: 'The new altitude and your call sign.', refs: [REF.readback], freq, alternates: [`Climbing ${feet(cruise)}, {CS}`] })
    } else { hear(r, S, `{CS}, ${S}, ${lead}.`, freq); ack(S, freq) }
    const next = x.points.slice(1, -1).find(p => distNm(dep, p) > 6 && p.kind !== 'coordinate')
    const n = !next ? to : next.kind === 'vor' && next.name ? next.name : next.kind === 'airport' ? data.airport(next.ident)?.spoken ?? next.ident : next.ident
    hear(r, S, `{cs}, proceed direct ${n}.`, freq, { state: on(Math.min(8, D * 0.2)) })
    talk(S, 'Answer and turn on course.', `Direct ${n}, {cs}`, [el.say(`Direct ${n}`, [`direct ${n.toLowerCase()}`, `proceed direct ${n.toLowerCase()}`, 'proceeding direct', 'direct'], must), el.cs()], { hint: "Where you're going direct to, and your call sign.", refs: [REF.readback], freq })
  }

  function ctafDeparture() {
    broadcast(dep, 'departure', infoDep, ramp(dep))
    const ctaf = f(dep, ['CTAF', 'UNIC']), TR = `${dep.spoken} traffic`, S = seg0 ? stationName(seg0) : '', sf = seg0?.mhz
    if (ifr && seg0) {
      const cd = f(dep, ['CD']), C = cd ? `${dep.approachName || CENTER[dep.artcc] || seg0.name} Clearance` : S, cf = cd ?? sf, r: Role = cd ? 'clearance' : role(seg0)
      const rel0 = addMin(wDep.time, 25), voidAt = addMin(wDep.time, 35), call = addMin(wDep.time, 65), tell = cd && sf ? sf : undefined, here = dep.spoken.toLowerCase()
      talk(C, `There's no tower at ${dep.name}. You're ready for your clearance to ${to} and plan to use runway ${R0}. If they can't hear you on the ground, phone for it.${look(cf)}`, `${C}, {CS}, on the ground at ${dep.spoken}, IFR to ${to}, departing runway ${R0}, ready to copy`,
        [el.fac(C), el.cs(), el.say('Where you are', [`on the ground at ${here}`, `at ${here}`, 'on the ground', here], must), el.say('IFR to where', [`ifr to ${to.toLowerCase()}`, 'ifr to', 'ifr clearance', to.toLowerCase()], must), el.rwy(x.depRwy.id, { weight: 'standard' })],
        { hint: "Where you are, IFR to where, and the runway you'll use.", refs: [REF.uncontrolled], freq: cf })
      hear(r, C, `{CS}, ${C}, cleared to ${fieldName(dest)}, as filed. Entering controlled airspace, fly heading ${hdg3(crs10)}, maintain ${feet(first)}${later}, ${tell ? `departure frequency ${tell}, ` : ''}squawk ${code}. Released for departure at ${rel0}. Clearance void if not off by ${voidAt}. If not off by ${voidAt}, advise not later than ${call} of intentions.`, cf, { situation: 'A typical clearance with a release and a void time. Yours will differ, so copy what you hear.' })
      talk(C, 'Read it back, including the void time.', `Cleared to ${fieldName(dest)}, as filed, heading ${hdg3(crs10)}, maintain ${feet(first)}, squawk ${code}, released ${rel0} Zulu, void ${voidAt} Zulu, {CS}`,
        [el.say('Clearance limit', [`cleared to ${to.toLowerCase()}`, to.toLowerCase(), 'cleared to']), el.hdg(crs10), el.alt(first, `Maintain ${feet(first)}`), el.sq(code), el.time(rel0, `Released at ${rel0}`), el.time(voidAt, `Void time ${voidAt}`, { weight: 'critical', why: 'After the void time you can no longer depart IFR on this release.' }), el.cs()],
        { hint: 'Same order as any clearance, then the times.', refs: [REF.voidTime, REF.readback], freq: cf })
      hear(r, C, '{cs}, readback correct.', cf)
      newStation()
    }
    talk(TR, `You're about to taxi to runway ${R0}. There's no tower.${look(ctaf)}`, `${TR}, {CS}, taxiing from the ramp to runway ${R0}, ${dep.spoken}`,
      [el.fac(TR), el.cs(), el.say('Taxiing', ['taxiing', 'taxi', 'taxiing to'], must), el.rwy(x.depRwy.id)], { hint: "Airport name, who you are, what you're doing, which runway, airport name again.", refs: [REF.ctaf], freq: ctaf, state: ramp(dep), forbidden: [NO_ADVISE, NO_ACTIVE], tip: 'Several airports share each CTAF, which is why the airport name goes at both ends.' })
    talk(TR, `You've checked final and the pattern, and you're about to roll onto runway ${R0}, leaving to the ${goal}.`, `${TR}, {CS}, departing runway ${R0}, ${goal}bound, ${dep.spoken}`,
      [el.fac(TR), el.cs(), el.say('Departing', ['departing', 'taking off', 'taking the runway', 'takeoff'], must), el.rwy(x.depRwy.id), el.say('Direction', [`${goal}bound`, goal, `to the ${goal}`])], { hint: "Which runway, and which way you'll go.", refs: [REF.ctaf], freq: ctaf, forbidden: [NO_ADVISE, NO_ACTIVE], state: place(x.depRwy, dep.elevFt, x.depRwy.headingMag, 'runway') })
    if (!seg0 || !contact) return
    served = true
    if (ifr) {
      const st = on(Math.min(3, D * 0.15)), now = Math.min(first, Math.max(st.altFt, round100(dep.elevFt + 800))); st.altFt = now
      const c = altCall(now, first)
      talk(S, `Airborne off ${dep.spoken}, passing ${feet(now)}${first > now ? ` for ${feet(first)}` : ''}.${look(sf)}`, `${S}, {CS}, off ${dep.spoken}, ${c.text}`,
        [el.fac(S), el.cs(), el.say('Where from', [`off ${dep.spoken.toLowerCase()}`, `departed ${dep.spoken.toLowerCase()}`, dep.spoken.toLowerCase(), 'airborne']), ...c.els], { hint: "Where you came from, the altitude you're leaving, and the one you're climbing to.", refs: [REF.departure, REF.artcc], freq: sf, state: st })
      return climbOut(S, role(seg0), sf, `radar contact, ${from(dep, st).text} of ${dep.spoken}`)
    }
    // Close to a Class B shelf the call has to come earlier
    const st = on(Math.min(5, D * 0.25, Math.max(0.8, shelf - 3))), pos = from(dep, st), now = st.altFt, r = role(seg0)
    talk(S, `You're ${pos.text} of ${dep.spoken}, passing ${feet(now)}, and want flight following. Start with a short call.${look(sf)}`, `${S}, {CS}, VFR request`, [el.fac(S), el.cs(), el.say('You have a request', ['vfr request', 'request', 'with a request', 'request flight following'], { why: 'It gets their attention without tying up the frequency.' })],
      { hint: 'Keep it short: who they are, who you are, that you have a request.', refs: [REF.contact, REF.radarVfr], freq: sf, state: st })
    hear(r, S, `{CS}, ${S}, go ahead.`, sf)
    talk(S, `Now the whole request. You're a ${type}, ${pos.text} of ${dep.spoken} at ${feet(now)}, going to ${to} at ${feet(cruise)}.`, `{CS}, ${type}, ${pos.text} of ${dep.spoken} at ${feet(now)}, VFR to ${to} at ${feet(cruise)}, request flight following`,
      [el.cs(), el.say('Aircraft type', kind), ...sideEls(pos, dep), ...(now === cruise ? [] : [el.alt(now, `At ${feet(now)}`, { weight: 'standard' })]), el.say('Where to', [to.toLowerCase(), `vfr to ${to.toLowerCase()}`, `landing ${to.toLowerCase()}`], must), el.alt(cruise, `Cruising at ${feet(cruise)}`, { weight: 'standard' }), el.say('Flight following', SAY.flightFollowing, must)],
      { hint: 'What you are, where you are, how high, where to, what you want.', refs: [REF.radarVfr, REF.contact], freq: sf })
    hear(r, S, `{cs}, squawk ${code}.`, sf)
    talk(S, 'Set the code and answer.', `Squawk ${code}, {cs}`, [el.sq(code), el.cs()], { hint: 'The code and your call sign.', refs: [REF.readback], freq: sf })
    const s2 = on(Math.min(8, D * 0.35, Math.max(1, shelf - 2)))
    hear(r, S, `{cs}, radar contact, ${from(dep, s2).text} of ${dep.spoken}, maintain VFR${wDep.altimeter ? `, altimeter ${wDep.altimeter}` : ''}.`, sf, { state: s2 })
    if (wDep.altimeter) altimeterBack(S, wDep.altimeter, sf); else ack(S, sf)
  }
  function altimeterBack(S: string, v: string, freq: string | undefined) {
    talk(S, 'Acknowledge the altimeter.', `Altimeter ${v}, {cs}`, [el.altim(v, { weight: 'standard' }), el.cs()], { hint: 'The setting and your call sign.', refs: [REF.contact], freq, alternates: [`${v}, {cs}`] })
  }

  /* ================= en route ================= */
  let cur: Facility | undefined = seg0, limit = D
  /** The controller you're on with. It stays "Departure" until you change frequency. */
  ownName = dep.towered && served && seg0 ? stationName(seg0, true) : ''
  function here() { return ownName || stationName(cur!) }
  const endGame = ifr ? Math.min(24, D * 0.45) : Math.min(16, D * 0.4)
  const events: { at: number; run: () => void }[] = []
  if (served) {
    x.segs.slice(1).forEach((s, i, all) => {
      const at = Math.min(Math.max(s.fromNm, dep.towered ? 8 : 14), D - endGame)
      events.push({ at, run: () => {
        const st = on(at); if (ifr) { st.altFt = cruise; st.phase = 'cruise' }
        const N = stationName(s), now = st.altFt, level = st.phase !== 'climb' || cruise - now < 200, down = st.phase === 'descent', c = altCall(now, level ? now : cruise, down), final = i === all.length - 1
        handoff(role(cur!), here(), N, s.mhz, st, cur!.mhz)
        talk(N, `You're on the new frequency, ${down ? 'descending through' : level ? 'level at' : 'passing'} ${feet(now)}${level ? '' : ` for ${feet(cruise)}`}.${look(s.mhz)}`, `${N}, {CS}, ${c.text}`, [el.fac(N), el.cs(), ...c.els], { hint: 'Who they are, who you are, your altitude.', refs: [REF.artcc, REF.contact], freq: s.mhz })
        const v = final && !ifr ? wDest.altimeter : undefined
        hear(role(s), N, `{CS}, ${N}, ${v ? `${to} altimeter ${v}` : 'roger'}.`, s.mhz)
        if (v) altimeterBack(N, v, s.mhz)
        cur = s; ownName = ''
      } })
    })
    // One traffic call on anything long enough to have a quiet stretch
    if (D > 45) events.push({ at: D * 0.45, run: () => {
      const S = here(), st = on(D * 0.45), across = compass(st.hdg - 90)
      // A VFR altitude that's right for the way the other airplane is going
      const odd = norm360(st.hdg - 90) < 180; let low = Math.floor((st.altFt - 700) / 1000) * 1000 + 500
      if (low > st.altFt - 400) low -= 1000
      if (low > 3000 && (Math.floor(low / 1000) % 2 === 1) !== odd) low -= 1000
      low = Math.max(1500, low)
      hear(role(cur!), S, `{cs}, traffic, 2 o'clock, 4 miles, ${across}bound, altitude indicates ${feet(low)}.`, cur!.mhz, { state: st })
      const them = destination(st, st.hdg + 60 + declination(st.lat, st.lon), 4)
      other('Cessna 61K', 'Cessna 172', place(them, low, st.hdg - 90, 'cruise'), { then: 'enroute' })
      talk(S, "You look right and slightly low, and don't see anyone yet.", 'Looking for traffic, {cs}', [el.say('Whether you see it', ['looking', 'looking for traffic', 'searching', 'negative contact', 'traffic not in sight', 'no contact'], { weight: 'critical', why: '"Roger" leaves the controller guessing whether you see it.' }), el.cs()], { hint: 'Say whether you have it in sight.', refs: [REF.traffic], freq: cur!.mhz, alternates: ['Negative contact, {cs}'] })
    } })
    // Every restricted area gets asked about; a MOA only when there isn't one, to keep the run a sensible length
    const hot = ifr ? [] : hits.filter((h, i, a) => h.type === 'RESTRICTED' && h.enterNm > 1 && !a.slice(0, i).some(b => b.type === 'RESTRICTED' && h.enterNm - b.enterNm < 15))
    const ask = hot.length || ifr ? hot : hits.filter(h => h.type === 'MOA' && h.enterNm > 12).slice(0, 1)
    for (const h of ask) events.push({ at: Math.min(D - 6, Math.max(dep.towered ? 4 : 8, h.enterNm - 10)), run: () => suaStep(h) })
  }
  if (!ifr) for (const h of hits) {
    if (h.enterNm < 0.5) continue
    // Landing inside the Class B with nobody working us yet: the arrival calls ask for the clearance instead
    if (h.type === 'B') events.push({ at: Math.min(D - 6, Math.max(1, h.enterNm - 6)), run: () => { if (served || h !== destB) bravo(h) } })
    if (!served && (h.type === 'C' || h.type === 'D') && (h.exitNm < D - 0.5 || !dest.towered) && !hits.some(b => b.type === 'B' && b.enterNm <= h.enterNm && b.exitNm >= h.exitNm)) events.push({ at: Math.max(1, Math.min(D - 5.5, h.enterNm - 5)), run: () => transition(h) })
  }
  events.sort((a, b) => a.at - b.at)
  events.forEach((e, i) => { limit = events[i + 1]?.at ?? D; if (e.at < D - 5) e.run() })

  function suaStep(h: AirspaceHit) {
    const S = here(), r = role(cur!), fr = cur!.mhz, n = suaWords(h.name), low = n.toLowerCase(), moa = h.type === 'MOA', st = on(h.enterNm - 10), ahead = Math.max(1, Math.round(h.enterNm - d))
    talk(S, `${h.name} is about ${ahead} ${ahead === 1 ? 'mile' : 'miles'} ahead and your route goes through it at ${feet(h.altitudeFt)}. Find out if it's in use.`, `${S}, {cs}, is ${moa ? 'the ' : ''}${n} active`, [el.fac(S), el.cs(), el.say(`Which one: ${n}`, moa ? [low, low.replace(/ moa$/, ''), 'the moa', 'moa'] : ['restricted area', 'the restricted area', 'restricted'], must), el.say('Ask its status', ['active', 'hot', 'cold', 'status', 'in use'], must)],
      { hint: "Name the airspace and ask whether it's active.", refs: [moa ? REF.moa : REF.restricted], state: st, freq: fr })
    if (moa) { hear(r, S, `{cs}, the ${n} is not active.`, fr, { situation: 'In this practice run it is cold. On the day it may not be.' }); ack(S, fr); return }
    const left = rnd() < 0.5 ? 'left' : 'right'
    hear(r, S, `{cs}, affirmative, ${n} is active. Suggest you deviate ${left} to remain clear.`, fr, { situation: 'In this practice run it is active.' })
    talk(S, "You have no permission to go in. Say what you'll do.", `Deviating ${left}, remaining clear, {cs}`, [el.say('Remaining clear', ['remain clear', 'remaining clear', 'stay clear', 'staying clear', 'remain outside', 'remaining outside'], must), el.say('Which way', [left, `deviating ${left}`, `to the ${left}`]), el.cs()], { hint: "Confirm you'll stay out, and which way you'll turn.", refs: [REF.restricted, REF.r133], freq: fr })
  }

  function bravo(h: AirspaceHit) {
    const st = on(Math.max(1, h.enterNm - 6)), hub = data.airport(h.id.split(':')[1]), into = h === destB, known = served && cur
    const S = known ? here() : `${hub?.approachName || hub?.spoken || h.name.replace(/ Class B$/, '')} Approach`, fr = known ? cur!.mhz : hub && f(hub, ['CLB', 'APP'], st), r: Role = known ? role(cur!) : 'approach'
    const altIn = Math.max(1000, Math.round(h.altitudeFt / 100) * 100), ahead = Math.max(1, Math.round(h.enterNm - d))
    const remain = () => el.say('Remain outside', SAY.remainOutside, { weight: 'critical', why: 'A code is not a clearance. Until you hear "cleared", you stay out.' })
    if (known) {
      steps.push({ id: id(), type: 'decide', state: st, ...(fr ? { freq: fr } : {}), situation: `${h.name} starts about ${ahead} ${ahead === 1 ? 'mile' : 'miles'} ahead (${h.floor} to ${h.ceiling}). ${S} has you in radar contact, but you haven't heard a clearance.`, question: 'What do you do?',
        options: [
          { text: 'Ask for the Class B clearance now, and stay out until you hear it', correct: true, why: "You have to hear that you're cleared into Bravo airspace. If it doesn't come, turn or descend to stay outside." },
          { text: "Keep going, because you're in radar contact", correct: false, why: "Radar contact and flight following aren't a Class B clearance." },
          { text: 'Keep going, because you have an assigned squawk code', correct: false, why: "A code only identifies you. It doesn't let you in." },
        ], refs: [REF.classB, REF.r131] })
      talk(S, 'Ask for it.', `${S}, {cs}, request ${into ? 'Class Bravo clearance' : 'Class Bravo transition'} at ${feet(altIn)}`, [el.fac(S), el.cs(), el.say('Class Bravo request', SAY.bravo, must), el.alt(altIn, `At ${feet(altIn)}`, nice)], { hint: 'Name the airspace and what you want.', refs: [REF.classB], freq: fr })
    } else {
      newStation()
      const ref = [hub, dep, dest].filter((a): a is Airport => !!a).sort((a, b) => distNm(a, st) - distNm(b, st))[0], pos = from(ref, st)
      talk(S, `${h.name} starts about ${ahead} ${ahead === 1 ? 'mile' : 'miles'} ahead. You're ${pos.text} of ${ref.spoken} at ${feet(st.altFt)}, going to ${to}, and nobody is watching you on radar yet.${look(fr)}`, `${S}, {CS}, ${type}, ${pos.text} of ${ref.spoken} at ${feet(st.altFt)}, request Class Bravo transition to ${to}`,
        [el.fac(S), el.cs(), el.say('Aircraft type', kind), ...sideEls(pos, ref), el.alt(st.altFt, `At ${feet(st.altFt)}`, { weight: 'standard' }), el.say('Class Bravo request', SAY.bravo, must)], { hint: 'What you are, where, how high, and what you want from the Class B.', refs: [REF.classB, REF.jClassB], freq: fr, state: st })
      hear(r, S, `{CS}, ${S}, squawk ${code}, remain outside Bravo airspace.`, fr)
      talk(S, 'Answer.', `Squawk ${code}, remain outside Bravo airspace, {CS}`, [el.sq(code), remain(), el.cs()], { hint: 'The code, and the instruction to stay out.', refs: [REF.readback, REF.classB], freq: fr })
      hear(r, S, `{cs}, radar contact, ${from(ref, st).text} of ${ref.spoken}.`, fr)
      ack(S, fr)
    }
    hear(r, S, `{cs}, cleared ${into ? 'to enter' : 'through'} Bravo airspace, maintain ${feet(altIn)} while in Bravo airspace.`, fr, { state: on(Math.max(d, h.enterNm - 3)) })
    talk(S, 'Read back the clearance.', `Cleared ${into ? 'to enter' : 'through'} Bravo airspace, maintain ${feet(altIn)}, {cs}`, [el.say('Cleared, Bravo airspace', into ? ['cleared to enter', 'cleared into', 'cleared to enter bravo', 'cleared into the bravo'] : ['cleared through', 'cleared through bravo', 'cleared through the bravo', 'cleared through class bravo', 'cleared into the bravo'], { weight: 'critical', why: 'This is the phrase that lets you in. Saying it back proves you both heard it.' }), el.alt(altIn, `Maintain ${feet(altIn)}`), el.cs()],
      { hint: 'Say "cleared", the airspace, and the altitude.', refs: [REF.jClassB, REF.r131, REF.readback], freq: fr, tip: "Until you leave the Class B you can't change altitude without asking." })
    if (!known) {
      hear(r, S, '{cs}, leaving Bravo airspace, radar service terminated, squawk VFR, frequency change approved.', fr, { state: on(Math.min(h.exitNm, D - 10)) })
      readbackSquawkVfr(S, fr); newStation()
    }
  }

  function transition(h: AirspaceHit) {
    const a = data.airport(h.id.split(':')[1]); if (!a || (served && cur)) return
    newStation()
    const into = h.exitNm > D - 0.5 // an untowered field inside someone else's airspace
    const st = on(Math.max(1, Math.min(D - 5.5, h.enterNm - 5))), c = h.type === 'C', S = c ? `${a.approachName || a.spoken} Approach` : `${a.spoken} Tower`, r: Role = c ? 'approach' : 'tower', fr = f(a, c ? ['CLC', 'APP'] : ['TWR'], st)
    const pos = from(a, st), go = compass(st.hdg), now = st.altFt
    talk(S, `You're ${pos.text} of ${a.spoken} at ${feet(now)}. ${into ? `You're landing at ${to}, inside its Class ${h.type}.` : `Your route crosses its Class ${h.type}, ${go}bound, and you're not landing there.`}${look(fr)}`, `${S}, {CS}, ${type}, ${pos.text} of ${a.spoken} at ${feet(now)}, ${into ? `landing ${to}` : `request transition ${go}bound`}`,
      [el.fac(S), el.cs(), el.say('Aircraft type', kind, nice), ...sideEls(pos, a), el.alt(now, `At ${feet(now)}`), into ? el.say(`Landing at ${to}`, [`landing ${to.toLowerCase()}`, ...SAY.landing], must) : el.say('Transition', ['transition', 'request transition', 'transit', 'pass through'], must)], { hint: into ? "Where you are, how high, and where you're landing." : "Where you are, how high, and that you're crossing, not landing.", refs: [c ? REF.classC : REF.classD, c ? REF.r130 : REF.r129], freq: fr, state: st })
    if (c) {
      hear(r, S, `{CS}, ${S}, squawk ${code}.`, fr)
      talk(S, 'Set the code and answer.', `Squawk ${code}, {CS}`, [el.sq(code), el.cs()], { hint: 'The code and your call sign.', refs: [REF.readback, REF.jClassC], freq: fr, tip: 'They answered with your call sign, so you have two-way contact and may enter the Class C.' })
      hear(r, S, `{cs}, radar contact, ${pos.text} of ${a.spoken}, maintain ${feet(now)}.`, fr)
      talk(S, 'Read back the altitude.', `Maintain ${feet(now)}, {cs}`, [el.alt(now, `Maintain ${feet(now)}`), el.cs()], { hint: 'Altitude and call sign.', refs: [REF.readback], freq: fr })
      // The same approach control works the Class B just ahead, so it keeps you
      const more = hits.find(b => (b.type === 'B' || b.type === 'C') && b !== h && b.enterNm >= h.exitNm - 1 && b.enterNm - h.exitNm < 20 && data.airport(b.id.split(':')[1])?.approachName === a.approachName)
      if (more) { served = true; cur = { name: a.approachName || a.spoken, kind: 'approach', mhz: fr, fromNm: d, toNm: D, source: '', live: false }; ownName = ''; if (now < cruise - 200) { hear(r, S, '{cs}, resume appropriate VFR altitudes.', fr); ack(S, fr) } return }
      hear(r, S, '{cs}, radar service terminated, squawk VFR, frequency change approved.', fr, { state: on(Math.min(h.exitNm, D - 9)) })
      readbackSquawkVfr(S, fr)
    } else if (into) {
      hear(r, S, `{CS}, ${S}, proceed direct ${to}, change to advisory frequency approved.`, fr)
      talk(S, 'Read it back.', `Direct ${to}, {CS}`, [el.say(`Direct ${to}`, [`direct ${to.toLowerCase()}`, `proceed direct ${to.toLowerCase()}`, 'proceeding direct', 'direct'], must), el.cs()], { hint: "Where you're going, and your call sign.", refs: [REF.readback, REF.classD], freq: fr })
    } else {
      hear(r, S, `{CS}, ${S}, transition approved, maintain ${feet(now)}.`, fr)
      talk(S, 'Read it back.', `Transition approved, maintain ${feet(now)}, {CS}`, [el.say('Transition approved', ['transition approved', 'approved', 'transition']), el.alt(now, `Maintain ${feet(now)}`), el.cs()], { hint: 'The approval, the altitude, your call sign.', refs: [REF.readback, REF.classD], freq: fr })
      hear(r, S, '{cs}, frequency change approved.', fr, { state: on(Math.min(h.exitNm, D - 9, Math.max(d, limit))) })
      ack(S, fr)
    }
    newStation()
  }

  /* ================= arrival ================= */
  const R = rwy(x.destRwy.id), rw = x.destRwy, pat = dest.patternAltFt, TR = `${to} traffic`, ctaf = f(dest, ['CTAF', 'UNIC'])
  const inbound = mag(dest, courseAt(track, D)), ang = turn(rw.headingMag, inbound) // + = arriving from the left of final
  const D8 = (n: number) => Math.max(D * 0.55, D - n)
  if (ifr) instrumentArrival(); else if (dest.towered) toweredArrival(); else ctafArrival()

  function instrumentArrival() {
    const s = cur; if (!s) return
    const S = here(), r = role(s), fr = s.mhz, faf = iap && iap[3] ? iap[3] : null
    const until = Math.max(round100(dest.elevFt + (faf ? 1000 : 2000)), faf ? Math.ceil(faf[3] / 100) * 100 : 0), mid = Math.max(until, Math.min(cruise, Math.ceil((until + 1000) / 1000) * 1000))
    const st0 = on(D - endGame + 2, cruise); st0.phase = 'cruise'
    if (broadcast(dest, 'arrival', infoDest, st0)) talk(S, `You have the ${to} ATIS, information ${infoDest}. Tell the controller.`, `${S}, {cs}, information ${infoDest}`, [el.fac(S), el.cs(), el.atis(infoDest, must)], { hint: 'Just the letter.', refs: [REF.atis], freq: fr, state: st0 })
    else if (!dest.towered) talk(S, `There's no tower at ${to}. Tell the controller you have the weather, and that you want the ${appName}.`, `${S}, {cs}, we have the weather at ${to}, request ${appName}`, [el.fac(S), el.cs(), el.say('You have the weather', ['weather', 'has the weather', 'have the weather']), el.say('Approach you want', approachSay(appName), must), el.rwy(rw.id)], { hint: 'The weather, then the approach by name.', refs: [REF.approach], freq: fr, state: st0 })
    const down = mid < cruise
    hear(r, S, `{cs}, expect ${appName}, ${down ? 'descend and maintain' : 'maintain'} ${feet(mid)}${wDest.altimeter ? `, ${to} altimeter ${wDest.altimeter}` : ''}.`, fr)
    talk(S, 'Read it back.', `${down ? 'Descend and maintain' : 'Maintain'} ${feet(mid)}, expecting runway ${R}, {cs}`, [el.alt(mid, `${down ? 'Descend to' : 'Maintain'} ${feet(mid)}`), el.rwy(rw.id, nice), el.cs()], { hint: 'Altitude first.', refs: [REF.readback], freq: fr })
    const L = ang > 0 ? 1 : -1, F = faf ? { lat: faf[1], lon: faf[2] } : rel(rw, 5), outF = Math.max(3, distNm(F, rw))
    if (faf) {
      const at = destination(destination(F, rw.headingTrue + 180, 4), rw.headingTrue - 90 * L, 1.6), wide = destination(destination(F, rw.headingTrue + 180, 6), rw.headingTrue - 90 * L, 5)
      const h1 = norm360(Math.round((rw.headingMag + 90 * L) / 10) * 10) || 360, h2 = norm360(Math.round((rw.headingMag + 30 * L) / 10) * 10) || 360
      const t1 = turn(inbound, h1) < 0 ? 'left' : 'right', t2 = turn(h1, h2) < 0 ? 'left' : 'right', nm = Math.round(distNm(at, F)), aligned = Math.abs(turn(inbound, h1)) < 10
      hear(r, S, `{cs}, ${aligned ? 'fly' : `turn ${t1}`} heading ${hdg3(h1)}, vector ${/^visual/.test(appName) ? 'for ' : ''}${/ILS|localizer/.test(appName) ? 'to the localizer' : 'to the final approach course'}.`, fr, { state: place(wide, mid, inbound, 'approach') })
      talk(S, 'Read back the vector.', `${aligned ? 'Fly' : `Turn ${t1}`} heading ${hdg3(h1)}, {cs}`, [...(aligned ? [] : [el.say('Direction of turn', [t1, `turn ${t1}`, `${t1} turn`])]), el.hdg(h1), el.cs()], { hint: 'Turn direction, heading, call sign.', refs: [REF.readback, REF.vectors], freq: fr })
      hear(r, S, `{cs}, ${nm} miles from ${faf[0]}, turn ${t2} heading ${hdg3(h2)}, maintain ${feet(until)} until established on the ${/ILS|localizer/.test(appName) ? 'localizer' : 'final approach course'}, cleared ${appName}${dest.towered ? '' : ` to ${fieldName(dest)}`}.`, fr, { state: place(at, mid, h1, 'approach') })
      talk(S, 'Read back the approach clearance.', `Turn ${t2} heading ${hdg3(h2)}, maintain ${feet(until)} until established, cleared ${appName}, {cs}`, [el.hdg(h2), el.alt(until, `Maintain ${feet(until)} until established`), el.say('Until established', ['until established', 'til established', 'established'], nice), el.say('Cleared for the approach', approachSay(appName).map(w => `cleared ${w}`).concat('cleared'), must), el.rwy(rw.id), el.cs()],
        { hint: 'Heading, altitude, cleared for which approach, call sign.', refs: [REF.jApproach, REF.approach, REF.readback], freq: fr, tip: 'Position, turn, altitude, clearance: it comes in that order, so write it down that way.', state: place(at, mid, h2, 'approach') })
    } else {
      hear(r, S, `{cs}, ${to} airport 12 o'clock, 9 miles, report it in sight.`, fr, { state: on(D8(9), mid) })
      talk(S, 'You can see the airport.', 'Airport in sight, {cs}', [el.say('Airport in sight', SAY.inSight, must), el.cs()], { hint: 'Say you see it.', refs: [REF.visual], freq: fr })
      hear(r, S, `{cs}, cleared visual approach ${dest.towered ? `runway ${R}` : `to ${fieldName(dest)}`}.`, fr)
      talk(S, 'Read it back.', `Cleared visual approach${dest.towered ? ` runway ${R}` : ''}, {cs}`, [el.say('Cleared visual approach', ['cleared visual approach', 'cleared visual', 'cleared the visual', 'cleared for the visual'], must), ...(dest.towered ? [el.rwy(rw.id)] : []), el.cs()], { hint: 'Cleared for what, and which runway if they gave one.', refs: [REF.visual, REF.readback], freq: fr })
    }
    const est = place(rel(rw, outF + 1.5), until, rw.headingMag, 'final'), short1 = place(rel(rw, outF - 1), until - 300, rw.headingMag, 'final')
    if (dest.towered) {
      const T = `${to} Tower`, tf = f(dest, ['TWR']), what = faf ? appName.replace(/ approach$/, '') : `visual runway ${R}`
      handoff(r, S, T, tf, est, fr)
      talk(T, `You're ${faf ? 'established on final' : 'on the visual'}, about ${Math.round(outF)} miles out.${look(tf)}`, `${T}, {CS}, ${what}`, [el.fac(T), el.cs(), el.say('Which approach', approachSay(appName).concat(['final', 'inbound'])), el.rwy(rw.id)], { hint: "Who you are and what you're flying.", refs: [REF.contact], freq: tf, state: short1 })
      hear('tower', T, `{CS}, ${T}, ${wDest.wind}, runway ${R}, cleared to land.`, tf)
      landing(T, tf)
      return
    }
    const vfr = !x.wx.dest?.category || x.wx.dest.category === 'VFR'
    if (vfr) {
      talk(S, `The weather is good, you have ${to} in sight, and you don't need the IFR clearance any more.`, `${S}, {cs}, cancel IFR`, [el.fac(S), el.cs(), el.say('Cancel IFR', SAY.cancelIfr, must)], { hint: 'Two words do it.', refs: [REF.cancel], freq: fr, state: est, tip: 'Only cancel if you can stay VFR all the way to the ground.' })
      hear(r, S, '{cs}, IFR cancellation received, squawk VFR, change to advisory frequency approved.', fr)
      readbackSquawkVfr(S, fr)
    } else {
      hear(r, S, '{cs}, report cancellation of IFR this frequency or with flight service, change to advisory frequency approved.', fr, { state: est })
      talk(S, 'Read it back.', 'Will report cancellation, changing to advisory, {cs}', [el.say('Report cancellation', ['cancellation', 'report cancellation', 'cancel with you', 'will cancel', 'cancel on the ground']), el.say('Changing frequency', ['advisory', 'changing to advisory', 'change to advisory', 'switching', 'frequency change']), el.cs()], { hint: "You'll cancel later, and you're changing frequency.", refs: [REF.release, REF.cancel], freq: fr })
    }
    newStation()
    const n = Math.max(2, Math.round(outF - 1))
    talk(TR, `You're on a ${n} mile final for runway ${R}, landing. Tell the pattern.${look(ctaf)}`, `${TR}, {CS}, ${n} mile final runway ${R}, full stop, ${to}`, [el.fac(TR), el.cs(), el.num(n, `${n} mile`), el.say('Final', ['final', 'mile final', 'straight in'], must), el.rwy(rw.id), el.say('Full stop', SAY.landing, nice)], { hint: "Distance on final and the runway. VFR pilots may not know your fix names.", refs: [REF.ctaf], freq: ctaf, forbidden: [NO_ADVISE, NO_ACTIVE], state: short1 })
    clearOfRunway()
    if (!vfr) talk(S, `You're on the ground at ${to} with an open IFR flight plan. If you can't raise them by radio, phone.`, `${S}, {CS}, on the ground at ${to}, cancel IFR`, [el.fac(S), el.cs(), el.say('Where you are', ['on the ground', 'landed', to.toLowerCase()]), el.say('Cancel IFR', SAY.cancelIfr, must)], { hint: 'Where you are, and cancel.', refs: [REF.cancel], freq: fr, state: ramp(dest), tip: 'With no tower, nobody closes it for you, and the airspace stays blocked until you do.' })
  }

  /** In the Class B you hold the assigned altitude until ATC gives you a lower one. */
  function bravoDescent(S: string, r: Role, fr: string | undefined) {
    const low = Math.ceil(pat / 1000) * 1000 + (pat % 1000 === 0 ? 1000 : 0)
    if (low >= Math.max(...prof.alt) - 300) return
    hear(r, S, `{cs}, descend and maintain ${feet(low)}.`, fr, { state: on(D8(13)) })
    talk(S, 'Read it back.', `Descend and maintain ${feet(low)}, {cs}`, [el.alt(low, `Descend to ${feet(low)}`), el.cs()], { hint: 'The new altitude and your call sign.', refs: [REF.readback, REF.jClassB], freq: fr, alternates: [`Descending ${feet(low)}, {cs}`] })
  }
  function toweredArrival() {
    const T = `${to} Tower`, tf = f(dest, ['TWR']), zone = destB ?? destC, early = served || !zone ? D : zone.enterNm - 7
    const has = broadcast(dest, 'arrival', infoDest, on(Math.min(D - endGame + 1, early))), info = has ? `, information ${infoDest}` : '', infoEl = has ? [el.atis(infoDest)] : []
    if (served && cur) {
      const S = here(), r = role(cur), fr = cur.mhz
      if (has) talk(S, `You have the ${to} ATIS, information ${infoDest}. Tell the controller.`, `${S}, {cs}, information ${infoDest}`, [el.fac(S), el.cs(), el.atis(infoDest, must)], { hint: 'Just the letter.', refs: [REF.atis], freq: fr })
      if (destB) bravoDescent(S, r, fr)
      const st = on(D8(10)), n = Math.max(3, Math.round(distNm(st, dest)))
      hear(r, S, `{cs}, ${has ? 'roger, ' : ''}expect runway ${R}. ${to} airport 12 o'clock, ${n} miles, report it in sight.`, fr, { state: st })
      talk(S, 'You see the airport.', 'Airport in sight, {cs}', [el.say('Airport in sight', SAY.inSight, must), el.cs()], { hint: 'Say you see it.', refs: [REF.radarVfr], freq: fr })
      handoff(r, S, T, tf, on(D8(8)), fr)
      return pattern(T, tf, on(D8(7)), '', [])
    }
    newStation()
    if (!zone) return pattern(T, tf, on(Math.min(D8(9), Math.max(D * 0.5, (ends('D')?.enterNm ?? D) - 3))), info, infoEl)
    const st = on(Math.max(D * 0.3, Math.min(D8(12), zone.enterNm - 5))), S = `${dest.approachName || to} Approach`, fr = f(dest, destB ? ['CLB', 'APP'] : ['CLC', 'APP'], st), pos = from(dest, st), now = st.altFt
    talk(S, `You're ${pos.text} of ${to} at ${feet(now)}, landing there, still outside the Class ${zone.type}.${look(fr)}`, `${S}, {CS}, ${type}, ${pos.text} of ${to} at ${feet(now)}, landing ${to}${info}`,
      [el.fac(S), el.cs(), el.say('Aircraft type', kind), ...sideEls(pos, dest), el.alt(now, `At ${feet(now)}`), el.say('Landing', SAY.landing, must), ...infoEl], { hint: 'What, where, how high, what you want, ATIS letter.', refs: [destB ? REF.classB : REF.classC, REF.radarVfr], freq: fr, state: st })
    hear('approach', S, `{CS}, ${S}, squawk ${code}${destB ? ', remain outside Bravo airspace' : ''}.`, fr)
    talk(S, 'Set the code and answer.', `Squawk ${code}${destB ? ', remain outside Bravo airspace' : ''}, {CS}`, [el.sq(code), ...(destB ? [el.say('Remain outside', SAY.remainOutside, must)] : []), el.cs()], { hint: 'The code and your call sign.', refs: [REF.readback, destB ? REF.jClassB : REF.jClassC], freq: fr, tip: destB ? undefined : 'They used your call sign, so you may enter the Class C.' })
    const altIn = Math.max(pat, now)
    hear('approach', S, destB ? `{cs}, radar contact, cleared to enter Bravo airspace, maintain ${feet(altIn)} while in Bravo airspace, expect runway ${R}.` : `{cs}, radar contact, ${pos.text} of ${to}, expect runway ${R}.`, fr)
    if (destB) talk(S, 'Read back the clearance.', `Cleared to enter Bravo airspace, maintain ${feet(altIn)}, expecting runway ${R}, {cs}`, [el.say('Cleared to enter Bravo', ['cleared to enter', 'cleared into', 'cleared into the bravo', 'cleared to enter bravo'], must), el.alt(altIn, `Maintain ${feet(altIn)}`), el.rwy(rw.id, nice), el.cs()], { hint: 'Cleared, the airspace, the altitude.', refs: [REF.jClassB, REF.readback], freq: fr })
    else talk(S, 'Answer.', `Expecting runway ${R}, {cs}`, [el.rwy(rw.id), el.cs()], { hint: 'The runway and your call sign.', refs: [REF.radarVfr], freq: fr })
    if (destB) bravoDescent(S, 'approach', fr)
    handoff('approach', S, T, tf, on(D8(7)), fr)
    pattern(T, tf, on(D8(6)), '', [])
  }
  function pattern(T: string, tf: string | undefined, st: AircraftState, info: string, infoEl: Element[]) {
    const pos = from(dest, st), now = st.altFt
    talk(T, `You're ${pos.text} of the airport at ${feet(now)}, landing.${look(tf)}`, `${T}, {CS}, ${pos.text}, ${feet(now)}, landing${info}`, [el.fac(T), el.cs(), ...sideEls(pos, dest), el.alt(now, `At ${feet(now)}`, nice), el.say('Landing', SAY.landing, must), ...infoEl],
      { hint: `Where you are, that you're landing${info ? ', and the ATIS letter' : ''}.`, refs: [REF.comms, destC || destB ? REF.contact : REF.r129], freq: tf, state: st })
    const s = ang >= 0 ? 'left' : 'right', a = Math.abs(ang), L = ang >= 0 ? 1 : -1
    const leg = a <= 30 ? 'straight-in' : a <= 115 ? `${s} base` : `${s} downwind`, join = `${a <= 30 ? 'make' : 'enter'} ${leg} runway ${R}`, w = leg.replace('-', ' ')
    hear('tower', T, `{CS}, ${T}, ${join}.`, tf)
    talk(T, "Read back how you'll join.", `${cap(join)}, {CS}`, [el.say(cap(w), [w, `enter ${w}`, `make ${w}`, `entering ${w}`], must), el.rwy(rw.id), el.cs()], { hint: 'Which leg, which runway, your call sign.', refs: [REF.readback, REF.jPattern], freq: tf })
    const where = a <= 30 ? place(rel(rw, 3), dest.elevFt + 900, rw.headingMag, 'final') : a <= 115 ? place(rel(rw, 1.4, 1.2 * L), dest.elevFt + 800, rw.headingMag + 90 * L, 'pattern') : place(rel(rw, -0.4, L), pat, rw.headingMag + 180, 'pattern')
    hear('tower', T, `{cs}, ${wDest.wind}, runway ${R}, cleared to land.`, tf, { state: where })
    landing(T, tf)
  }
  function landing(T: string, tf: string | undefined) {
    const half = (rw.lengthFt / 6076) * 0.65, gf = f(dest, ['GND']), G = `${to} Ground`
    talk(T, 'Read back the landing clearance.', `Runway ${R}, cleared to land, {cs}`, [el.rwy(rw.id), el.say('Cleared to land', ['cleared to land', 'clear to land', 'cleared for landing'], must), el.cs()], { hint: 'Runway, cleared to land, call sign.', refs: [REF.readback, REF.jLand], freq: tf })
    hear('tower', T, `{cs}, turn off when able, contact ${G}${gf ? `, ${gf}` : ''}.`, tf, { state: place(rel(rw, -half), dest.elevFt, rw.headingMag, 'runway') })
    talk(T, `You're slowing down on runway ${R}.${look(gf)}`, gf ? `Ground, ${gf}, {cs}` : 'Contact ground, {cs}', [gf ? el.freq(gf, { weight: 'standard' }) : el.say('Contact ground', ['ground', 'contact ground', 'over to ground']), el.cs()], { hint: 'The frequency and your call sign.', refs: [REF.exit], freq: tf, tip: 'Stop past the hold line, with the whole airplane clear, before you change frequency.' })
    newStation()
    talk(G, `You're clear of runway ${R} and want to go to the ramp.`, `${G}, {CS}, clear of runway ${R}, taxi to the ramp`, [el.fac(G), el.cs(), el.say('Clear of the runway', ['clear of', 'clear of runway', 'off runway', 'clear runway']), el.rwy(rw.id, { weight: 'standard' }), el.say('Where you want to go', ['ramp', 'to the ramp', 'parking', 'transient', 'taxi'], must)], { hint: 'Where you are and where you want to go.', refs: [REF.exit, REF.taxi], freq: gf, state: x.back ? place(x.back.hold, dest.elevFt, mag(dest, x.back.holdHdg + 180), 'taxi') : place(rel(rw, -half - 0.05, 0.06), dest.elevFt, rw.headingMag + 270, 'taxi') })
    const inn = x.back?.via.length ? [...x.back.via].reverse() : [], over = x.back ? [...x.back.crossings].reverse().map(c => c.runway) : []
    if (inn.length && over.length < 2) {
      const how = `taxi to the ramp via ${inn.join(', ')}${over[0] ? `, cross runway ${over[0]}` : ''}`
      hear('ground', G, `{CS}, ${G}, ${how}.`, gf)
      talk(G, 'Read it back.', `${cap(how)}, {CS}`, [el.say('Taxi to the ramp', ['taxi to the ramp', 'to the ramp', 'ramp', 'parking']), ...inn.map(v => el.twy(v)), ...(over[0] ? [el.cross(), el.rwy(over[0])] : []), el.cs()], { hint: `Where to, the taxiways in order, ${over[0] ? 'the crossing, ' : ''}your call sign.`, refs: [REF.taxi, REF.jTaxi], freq: gf, state: ramp(dest) })
    } else {
    hear('ground', G, `{CS}, ${G}, taxi to the ramp.`, gf)
    talk(G, 'Read it back.', 'Taxi to the ramp, {CS}', [el.say('Taxi to the ramp', ['taxi to the ramp', 'to the ramp', 'ramp', 'parking']), el.cs()], { hint: 'The instruction and your call sign.', refs: [REF.taxi], freq: gf })
    }
  }
  function clearOfRunway() {
    talk(TR, `You've turned off runway ${R} and the whole airplane is past the hold line.`, `${TR}, {CS}, clear of runway ${R}, ${to}`, [el.fac(TR), el.cs(), el.say('Clear of the runway', ['clear of', 'clear of runway', 'off runway', 'clear runway', 'clear'], must), el.rwy(rw.id)], { hint: 'Let the next pilot know the runway is free.', refs: [REF.ctaf], freq: ctaf, forbidden: [NO_ACTIVE], state: place(rel(rw, -(rw.lengthFt / 6076) * 0.7, 0.06), dest.elevFt, rw.headingMag + 270, 'taxi') })
  }
  function ctafArrival() {
    broadcast(dest, 'arrival', infoDest, on(D - endGame + 1))
    if (served && cur) {
      const S = here(), r = role(cur), fr = cur.mhz, st = on(D8(12)), n = Math.max(3, Math.round(distNm(st, dest)))
      hear(r, S, `{cs}, ${to} airport 12 o'clock, ${n} miles, report it in sight.`, fr, { state: st })
      talk(S, 'You see the airport.', 'Airport in sight, {cs}', [el.say('Airport in sight', SAY.inSight, must), el.cs()], { hint: 'Say you see it.', refs: [REF.radarVfr], freq: fr })
      hear(r, S, '{cs}, no traffic observed between you and the airport, radar service terminated, squawk VFR, change to advisory frequency approved.', fr, { state: on(D8(11)) })
      readbackSquawkVfr(S, fr, 'Acknowledge, then set 1200 and change to the CTAF.')
    }
    newStation()
    const st = on(D8(10)), pos = from(dest, st), now = st.altFt, s = rw.rightTraffic ? 'right' : 'left', L = rw.rightTraffic ? -1 : 1, both = [NO_ADVISE, NO_ACTIVE]
    talk(TR, `You're ${pos.text} of ${to} at ${feet(now)}, planning to land on runway ${R}.${look(ctaf)}`, `${TR}, {CS}, ${pos.text}, ${feet(now)}, inbound for landing runway ${R}, ${to}`, [el.fac(TR), el.cs(), ...sideEls(pos, dest), el.alt(now, `At ${feet(now)}`, { weight: 'standard' }), el.say('Inbound to land', SAY.landing, must), el.rwy(rw.id, { weight: 'standard' })], { hint: "Airport, who, where, how high, what you're doing, airport.", refs: [REF.ctaf], freq: ctaf, forbidden: both, state: st })
    const landed = traffic.some(t => t.callsign === 'Cherokee 52B') ? 'Cherokee 84R' : 'Cherokee 52B'
    hear('traffic', landed, `${TR}, ${landed}, clear of runway ${R}, ${to}.`, ctaf)
    other(landed, 'Piper Cherokee', place(rel(rw, -(rw.lengthFt / 6076) * 0.5, 0.06), dest.elevFt, rw.headingMag + 270, 'taxi'), { then: 'taxi-clear', runway: rw.id, speaks: true })
    talk(TR, `You're joining the ${s} downwind for runway ${R} on the 45, at pattern altitude.`, `${TR}, {CS}, entering ${s} downwind runway ${R}, ${to}`, [el.fac(TR), el.cs(), el.say(cap(`${s} downwind`), [`${s} downwind`, `${s} hand downwind`, `${s} traffic downwind`], must), el.rwy(rw.id)], { hint: 'Which leg, which side, which runway.', refs: [REF.ctaf], freq: ctaf, forbidden: both, state: place(rel(rw, -0.5, L), pat, rw.headingMag + 180, 'pattern'), tip: s === 'right' ? 'This runway has right traffic, so the downwind is on the other side from usual.' : undefined })
    talk(TR, `You're turning final for runway ${R}, landing.`, `${TR}, {CS}, turning final runway ${R}, full stop, ${to}`, [el.fac(TR), el.cs(), el.say('Final', ['final', 'turning final', 'on final'], must), el.rwy(rw.id), el.say('Full stop', SAY.landing, nice)], { hint: 'The leg and the runway.', refs: [REF.ctaf], freq: ctaf, forbidden: both, state: place(rel(rw, 1), dest.elevFt + 400, rw.headingMag, 'final') })
    clearOfRunway()
  }

  /* ================= wrap up ================= */
  const debrief: Scenario['debrief'] = []
  if (!ifr && hits.some(h => h.type === 'B')) debrief.push({ point: "Class B needs a clearance you can repeat back. Radar contact isn't one.", ref: REF.r131 })
  if (ifr) debrief.push({ point: 'Every altitude, heading and runway goes in the readback, with your call sign.', ref: REF.readback })
  if (contact) debrief.push({ point: 'On a handoff, read back the frequency, then check in with your altitude.', ref: REF.artcc })
  if (!contact && hits.some(h => (h.type === 'C' || h.type === 'D') && h.enterNm > 0.5)) debrief.push({ point: 'Class C and D need two-way contact first. A reply with your call sign in it counts.', ref: REF.classC })
  if (!dest.towered || !dep.towered) debrief.push({ point: 'Without a tower, say the airport name at both ends of every call.', ref: REF.ctaf })
  debrief.push({ point: 'Shorten your call sign only after the controller does.', ref: REF.callsign })
  const peak = Math.max(...prof.alt), refs = new Map<string, Ref>()
  for (const s of steps) if (s.type !== 'hear') for (const r of s.refs) refs.set(r.src + r.para, r)
  return { notes, scenario: {
    id: x.id, title: x.title, level: ifr ? 'instrument' : 'private', category: 'enroute', difficulty: ifr || hits.some(h => h.type === 'B') ? 3 : 2,
    minutes: Math.max(3, Math.round(steps.length * 0.3)), summary: `${ifr ? 'IFR' : 'VFR'} from ${dep.ident} to ${dest.ident} at ${feet(cruise)}, with the calls you can expect on the way.`,
    skills: ['flight plan', x.rules.toLowerCase(), ...(ff ? ['flight following'] : []), ...new Set(hits.filter(h => 'BCD'.includes(h.type)).map(h => `class ${h.type.toLowerCase()}`))],
    aircraft: x.aircraft, place: { airport: dep.ident, name: dep.name, chart: ifr ? (cruise >= 18000 ? 'ifr-high' : 'ifr-low') : 'sectional', zoom: D < 40 ? 10 : 9 },
    route: x.line.map(round), asOf: data.cycle.slice(0, 7),
    brief: `You're flying a ${type} from ${dep.name} to ${dest.name}, ${Math.round(D)} miles, ${ifr ? 'IFR' : 'VFR'} at ${feet(cruise)}${peak < cruise - 200 ? ` (the leg is short, so you'd top out near ${feet(round100(peak))})` : ''}. These are typical calls, not the exact ones you'll hear. Frequencies come from FAA data dated ${data.cycle}, so check the chart supplement.`,
    steps, ...(traffic.length ? { traffic } : {}), debrief: debrief.slice(0, 5), refs: [...refs.values()].slice(0, 12),
  } }
}
