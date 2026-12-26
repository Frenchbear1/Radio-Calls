/** Which airspace the flight touches, where, and what the pilot needs first. */
import { altAt, destination, distNm, makePoly, pointAt, spansInside, verticalSpans, type Poly, type Profile, type Track } from './geo'
import type { Data, Space } from './data'
import type { AirspaceHit, AirspaceNear, AirspaceType, Rules } from './types'
import { REF } from './refs'
import { feet, title } from './text'
import type { LatLon } from '../core/types'

/** 14 CFR part 91 appendix D section 1: within 30 nm, below 10,000 MSL, altitude-reporting transponder needed. */
const VEIL = 'KATL KBWI KBOS KADW KIAD KCLT KORD KCLE KCVG KDFW KDEN KDTW PHNL KIAH KHOU KMCI KLAS KLAX KMEM KMIA KMSP KEWR KMSY KJFK KLGA KMCO KPHL KPHX KPIT KSTL KSLC KNKX KSAN KSFO KSEA KTPA KDCA'.split(' ')

function circle(c: LatLon, nm: number): Poly {
  const r: number[] = []
  for (let b = 0; b < 360; b += 5) { const p = destination(c, b, nm); r.push(p.lon, p.lat) }
  return makePoly([r])
}
/** Only used when the live FAA layer can't be reached. Circles, not legal boundaries, and labelled so. */
const SPECIAL: [AirspaceType, string, LatLon, number, number][] = [
  ['SFRA', 'Washington DC special flight rules area', { lat: 38.859, lon: -77.036 }, 30, 18000],
  ['SFRA', 'Grand Canyon special flight rules area', { lat: 36.25, lon: -112.75 }, 62, 14500],
  ['SFRA', 'Niagara Falls special air traffic rules', { lat: 43.08, lon: -79.06 }, 4, 3500],
  ['SATR', 'Hudson River and East River exclusion', { lat: 40.76, lon: -73.99 }, 12, 1500],
  ['SATR', 'Luke AFB special air traffic rule', { lat: 33.535, lon: -112.383 }, 22, 7000],
  ['SATR', 'Anchorage terminal area', { lat: 61.17, lon: -149.98 }, 20, 4100],
  ['SATR', 'Ketchikan traffic rule', { lat: 55.355, lon: -131.71 }, 10, 3000],
  ['SATR', 'Valparaiso, Florida terminal area', { lat: 30.48, lon: -86.52 }, 30, 18000],
  ['SATR', 'Pearson Field special flight rules', { lat: 45.62, lon: -122.656 }, 3, 1100],
]
const mk = (type: AirspaceType, name: string, poly: Poly, ceilFt: number, source: string, incl = true): Space =>
  ({ type, name, ident: '', floorFt: 0, floorAgl: true, ceilFt, ceilAgl: false, ceilIncl: incl, schedule: '', poly, source })

export function fixedSpaces(data: Data, offline: boolean): Space[] {
  const out = VEIL.flatMap(id => { const a = data.airport(id); return a ? [mk('MODE-C', `${a.city} 30-mile Mode C veil`, circle(a, 30), 10000, '14 CFR part 91, appendix D', false)] : [] })
  if (offline) for (const [t, n, c, r, top] of SPECIAL) out.push(mk(t, `${n} (approximate boundary)`, circle(c, r), top, 'Offline approximation'))
  return out
}
export function offlineTrsa(data: Data, track: Track): Space[] {
  const seen = new Map<string, Space>()
  for (let d = 0; d <= track.total; d += 15) for (const { airport: a } of data.near(pointAt(track, d), 25, ['TRSA'])) {
    if (!a.towered || seen.has(a.approachName)) continue
    seen.set(a.approachName, mk('TRSA', `${a.approachName || a.spoken} TRSA (approximate boundary)`, circle(a, 10), 6000, 'Offline approximation'))
  }
  return [...seen.values()]
}

const RANK: AirspaceType[] = ['PROHIBITED', 'SFRA', 'SATR', 'RESTRICTED', 'A', 'B', 'C', 'D', 'TRSA', 'MOA', 'WARNING', 'ALERT', 'NSA', 'MODE-C']

export function needs(type: AirspaceType, rules: Rules, name: string): Pick<AirspaceHit, 'requirement' | 'need' | 'url'> {
  const r = (requirement: string, need: AirspaceHit['need'], url: string) => ({ requirement, need, url })
  const ifr = rules === 'IFR'
  switch (type) {
    case 'A': return r(ifr ? 'IFR clearance required, which you have on this flight plan.' : 'VFR flight is not allowed here. File IFR or stay below 18,000 feet.', 'clearance', REF.r135.url)
    case 'B': return r(ifr ? 'Your IFR clearance covers it. You still need the two-way radio, Mode C and ADS-B Out.' : 'ATC has to say "cleared" into Bravo airspace, with your call sign, before you enter. Radar contact or a squawk code is not a clearance. Mode C and ADS-B Out required.', 'clearance', REF.r131.url)
    case 'C': return r(ifr ? 'Covered by staying in contact with ATC on your IFR clearance.' : 'Two-way radio contact before you enter: ATC has to answer with your call sign. Mode C and ADS-B Out required.', 'two-way', REF.r130.url)
    case 'D': return r(ifr ? 'Covered by staying in contact with ATC on your IFR clearance.' : 'Two-way radio contact with the tower before you enter. With flight following the approach controller normally coordinates, but ask if you are not sure.', 'two-way', REF.r129.url)
    case 'TRSA': return r('Radar service here is optional for VFR pilots, and worth taking. Say "negative TRSA service" if you don\'t want it.', 'awareness', REF.trsa.url)
    case 'RESTRICTED': return r(ifr ? 'ATC keeps you clear or gets permission when you are IFR. Confirm if your route is drawn through it.' : 'You need permission from the using or controlling agency when it is active. Check the times, ask ATC for its status, or go around.', 'permission', REF.r133.url)
    case 'PROHIBITED': return r('No flight through here. Change the route or altitude.', 'permission', REF.r133.url)
    case 'WARNING': return r('Hazardous activity over water. No clearance is needed VFR, but check whether it is active and ask ATC.', 'awareness', REF.warning.url)
    case 'MOA': return r(ifr ? 'ATC clears IFR traffic through only when it can keep you separated; expect a reroute when it is active.' : 'No clearance needed VFR. Ask ATC or flight service whether it is active and get traffic advisories.', 'awareness', REF.moa.url)
    case 'ALERT': return r('No clearance needed. Expect a lot of training or unusual activity and keep a sharp lookout.', 'awareness', REF.alert.url)
    case 'NSA': return r('Pilots are asked to stay out voluntarily. Check NOTAMs: it can become a hard restriction.', 'awareness', REF.nsa.url)
    case 'MODE-C': return r('Transponder with altitude reporting and ADS-B Out required below 10,000 feet, even outside the Class B itself.', 'equipment', REF.r215.url)
    default: return r(/WASHINGTON/i.test(name)
      ? 'Needs its own procedure: special training, a filed DC SFRA flight plan, a discrete code and two-way contact before entry. The calls in this practice run do not cover it.'
      : 'Needs its own procedure under 14 CFR part 93. Read the chart notes for the area before you go; the calls in this practice run do not cover it.', 'procedure', /WASHINGTON/i.test(name) ? REF.dcSfra.url : REF.sfra.url)
  }
}

const LONG: Partial<Record<AirspaceType, string>> = { A: 'Class A', B: 'Class B', C: 'Class C', D: 'Class D' }
export function tidyName(s: Space): string {
  const n = s.name.replace(/,\s*[A-Z]{2}(\s*\(.*)?$/, '$1').trim()
  if (s.type === 'MODE-C' || /approximate/.test(n)) return n
  const cls = LONG[s.type as AirspaceType]
  if (cls) return title(n.replace(/\s*CLASS [A-E]\d?\b.*$/i, '').replace(/[, ]+(INTL|INTERNATIONAL)? ?AIRPORT$/i, '')) + ' ' + cls
  if (/^SPECIAL (FLIGHT|AIR TRAFFIC) RULES? IN THE VICINITY OF /i.test(n)) return title(n.replace(/^.*VICINITY OF /i, '')) + ' special rules'
  return title(n).replace(/\b([RPWA]-\d+)([a-z])\b/gi, (_, a: string, b: string) => a.toUpperCase() + b.toUpperCase())
}
const limit = (ft: number, agl: boolean) => (ft <= 0 ? 'surface' : agl ? `${feet(ft)} ft above ground` : ft >= 18000 ? feet(ft) : `${feet(ft)} ft`)

export function findAirspace(spaces: Space[], track: Track, prof: Profile, rules: Rules, groundAt: (nm: number) => number, data: Data): { hits: AirspaceHit[]; nearby: AirspaceNear[] } {
  const raw: AirspaceHit[] = [], near: (AirspaceNear & { gap: number; key: string })[] = []
  for (const s of spaces) {
    if (s.type === 'ARTCC') continue
    const type = s.type
    for (const span of spansInside(track, s.poly)) {
      const g = groundAt((span[0] + span[1]) / 2)
      const floor = s.floorFt <= 0 ? -2000 : s.floorFt + (s.floorAgl ? g : 0), ceil = s.ceilFt + (s.ceilAgl ? g : 0)
      const v = verticalSpans(span, prof, floor, ceil, s.ceilIncl)
      const local = (type === 'C' || type === 'D') && s.ident ? data.airport(s.ident) : undefined
      const name = local ? `${local.spoken} Class ${type}` : tidyName(s)
      for (const [a, z] of v) raw.push({
        id: `${type}:${s.ident || name}`, type, name, floor: limit(s.floorFt, s.floorAgl), ceiling: limit(s.ceilFt, s.ceilAgl), floorFt: Math.max(0, floor), ceilingFt: ceil,
        enterNm: a, exitNm: z, enter: pointAt(track, a), exit: pointAt(track, z), altitudeFt: Math.round(altAt(prof, a) / 100) * 100,
        ...needs(type, rules, s.name), schedule: s.schedule || undefined, source: s.source,
      })
      if (!v.length && type !== 'MODE-C' && type !== 'NSA') {
        const mid = (span[0] + span[1]) / 2, h = altAt(prof, mid)
        const under = floor - Math.max(altAt(prof, span[0]), h, altAt(prof, span[1])), over = Math.min(altAt(prof, span[0]), h, altAt(prof, span[1])) - ceil
        const gap = Math.max(under, over)
        if (gap >= 0 && gap <= 2000) near.push({ type, name, atNm: span[0], gap, key: `${type}:${name}`, text: gap < 50 ? `You are right at the ${under > over ? 'floor' : 'ceiling'} of ${name} (${limit(under > over ? s.floorFt : s.ceilFt, under > over ? s.floorAgl : s.ceilAgl)}).`
          : under > over ? `${name} starts ${feet(Math.round(gap / 100) * 100)} ft above you here (floor ${limit(s.floorFt, s.floorAgl)}).` : `You pass ${feet(Math.round(gap / 100) * 100)} ft over ${name} (top ${limit(s.ceilFt, s.ceilAgl)}).` })
      }
    }
  }
  raw.sort((a, b) => a.enterNm - b.enterNm || RANK.indexOf(a.type) - RANK.indexOf(b.type))
  // Shelves and sub-areas of one airspace read as one entry; leaving and coming back later is a second one
  const hits: AirspaceHit[] = []
  for (const h of raw) {
    const same = [...hits].reverse().find(x => x.id === h.id && h.enterNm - x.exitNm < 2)
    if (!same) { hits.push({ ...h }); continue }
    if (h.exitNm > same.exitNm) { same.exitNm = h.exitNm; same.exit = h.exit }
    if (h.floorFt < same.floorFt) { same.floorFt = h.floorFt; same.floor = h.floor }
    if (h.ceilingFt > same.ceilingFt) { same.ceilingFt = h.ceilingFt; same.ceiling = h.ceiling }
  }
  const best = new Map<string, (typeof near)[number]>()
  for (const n of near) if (!hits.some(h => h.type === n.type && h.name === n.name) && (best.get(n.key)?.gap ?? Infinity) > n.gap) best.set(n.key, n)
  const nearby = [...best.values()].sort((a, b) => a.atNm - b.atNm).map(({ type, name, atNm, text }) => ({ type, name, atNm, text }))
  return { hits, nearby }
}
export const veilNear = (p: LatLon, data: Data) => VEIL.some(id => { const a = data.airport(id); return a && distNm(a, p) <= 30 })
