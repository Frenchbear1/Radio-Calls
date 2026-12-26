import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from '../../../api/wx'
import { PlanError, parseRoute } from '../index'
import { altAt, distNm, makePoly, makeTrack, spansInside, verticalSpans, courseTrue } from '../geo'
import { declination } from '../magvar'
import { joinAtis, joinCenters, toSpace } from '../live'
import { sectorFit } from '../freqs'
import { magWind, parseMetar } from '../wx'
import { badCalls, fakeFaa, live, metars, plan, unsafe } from './helpers'
import type { FlightPlan } from '../types'

const said = (p: FlightPlan) => p.scenario.steps.map(s => (s.type === 'hear' ? s.text : s.type === 'talk' ? s.ideal : s.question)).join('\n')
const clean = (p: FlightPlan) => { expect(badCalls(p.scenario)).toEqual([]); expect(unsafe(p)).toEqual([]) }
const freq = (p: FlightPlan, station: string) => p.frequencies.find(f => f.station === station)?.mhz

describe('route text', () => {
  it('reads what pilots type', () => {
    expect(parseRoute('kapf direct to lal then klal at 4,500 n738vt')).toMatchObject({ tokens: ['KAPF', 'LAL', 'KLAL'], altitudeFt: 4500, callsign: 'N738VT' })
    expect(parseRoute('KTEB..KBDR VFR 3500')).toMatchObject({ tokens: ['KTEB', 'KBDR'], rules: 'VFR', altitudeFt: 3500 })
    expect(parseRoute('KAPF-KFMY-KSRQ').tokens).toEqual(['KAPF', 'KFMY', 'KSRQ'])
    expect(parseRoute('KAPF 26.50/-81.75 KFMY FL180 120KTS')).toMatchObject({ tokens: ['KAPF', '26.50/-81.75', 'KFMY'], altitudeFt: 18000, tas: 120 })
    expect(parseRoute('N07 N12').tokens).toEqual(['N07', 'N12']) // New Jersey airports, not registrations
  })
  it('reads a messy flight plan message', () => {
    expect(parseRoute('(FPL-N738VT-VG\n -C172/L-SDFG/S\n - KAPF1400\n -N0110A045  DCT RSW\n   DCT PGD DCT -KSRQ0045 KVNC\n -DOF/261226 RMK/HELLO)')).toMatchObject({ tokens: ['KAPF', 'RSW', 'PGD', 'KSRQ'], rules: 'VFR', altitudeFt: 4500, tas: 110, callsign: 'N738VT', type: 'C172' })
    expect(parseRoute('fpl-n225md-ig-sr22/l-sbdfgr/s-ktpa1530-n0170f090 lal v157 dhp dct-kapf0050-pbn/b2c2')).toMatchObject({ tokens: ['KTPA', 'LAL', 'V157', 'DHP', 'KAPF'], rules: 'IFR', altitudeFt: 9000, tas: 170, type: 'SR22' })
  })
  it('explains what it could not find', async () => {
    await expect(plan({ route: 'KAPF XYZ KSRQ' })).rejects.toThrow("Couldn't find XYZ")
    await expect(plan({ route: 'KAPF V157 V35 KSRQ' })).rejects.toThrow("V157 and V35 don't meet")
    await expect(plan({ route: 'KAPF' })).rejects.toThrow('needs at least a departure and a destination')
    await expect(plan({ route: 'KAPF KAPF' })).rejects.toBeInstanceOf(PlanError)
    await expect(plan({ route: 'KAPF KSRQ', runways: { arrival: '9' } })).rejects.toThrow('KSRQ has no runway 9. It has')
  })
  it('expands an airway and says where it joined', async () => {
    const p = await plan({ route: 'KAPF V157 LAL KLAL', altitudeFt: 5500 })
    const v = p.points.filter(x => x.via === 'V157').map(x => x.ident)
    expect(v.length).toBeGreaterThan(2)
    expect(v[v.length - 1]).toBe('LAL')
    expect(p.notes.some(n => /where you join V157/.test(n.text))).toBe(true)
  })
})

describe('geometry', () => {
  const box = makePoly([[-82, 27, -81, 27, -81, 28, -82, 28]])
  const nm = (a: [number, number], b: [number, number]) => spansInside(makeTrack([{ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }], 1e9), box)
  it('gets corners and vertices right', () => {
    expect(nm([-82.5, 27.5], [-80.5, 27.5])).toHaveLength(1)
    expect(nm([-82.5, 27.5], [-81.5, 28.5])).toEqual([]) // touches one corner only
    expect(nm([-82.5, 26.5], [-80.5, 28.5])).toHaveLength(1) // in through one corner, out through the other
    expect(nm([-82.5, 27.51], [-81.5, 28.51])).toEqual([]) // just misses
    const clip = nm([-82.5, 27.49], [-81.5, 28.49]) // just clips
    expect(clip).toHaveLength(1)
    expect(clip[0][1] - clip[0][0]).toBeLessThan(2)
  })
  it('leaves holes out and handles starting inside', () => {
    const ring = makePoly([[-82, 27, -81, 27, -81, 28, -82, 28], [-81.6, 27.4, -81.4, 27.4, -81.4, 27.6, -81.6, 27.6]])
    expect(spansInside(makeTrack([{ lat: 27.5, lon: -81.8 }, { lat: 27.5, lon: -81.2 }], 1e9), ring)).toHaveLength(2)
  })
  it('applies floors and ceilings to a climb', () => {
    const prof = { d: [0, 10, 50], alt: [0, 5000, 5000] }
    expect(verticalSpans([0, 50], prof, 2000, 4000)[0].map(n => Math.round(n * 10) / 10)).toEqual([4, 8])
    expect(verticalSpans([10, 50], prof, 5000, 9000)).toEqual([[10, 50]]) // the floor belongs to the airspace
    expect(verticalSpans([10, 50], prof, 0, 5000, false)).toEqual([]) // "to but not including"
  })
  it('knows distance, course and variation', () => {
    const apf = { lat: 26.1524, lon: -81.7756 }, srq = { lat: 27.3954, lon: -82.5544 }
    expect(distNm(apf, srq)).toBeCloseTo(85.5, 0)
    expect(courseTrue(apf, srq)).toBeCloseTo(331, 0)
    // The FAA lists CSHEL's variation as -6.53 for 2026
    expect(declination(27.0234, -81.7447, new Date('2026-01-01'))).toBeCloseTo(-6.53, 0)
    expect(declination(47.45, -122.3, new Date('2026-12-26'))).toBeCloseTo(14.8, 1)
  })
})

describe('live FAA replies', () => {
  it('turns features into airspace', () => {
    const [low, d] = live.classAirspace.features.map(toSpace)
    expect(low).toMatchObject({ type: 'C', ident: 'SRQ', floorFt: 0, ceilFt: 4000, ceilIncl: true })
    expect(d).toMatchObject({ type: 'D', ident: 'APF', ceilFt: 2500 })
    expect(toSpace(live.sfra.features[0])).toMatchObject({ type: 'SFRA', ceilFt: 18000, ceilIncl: false })
    expect(toSpace({ ...live.moa, geometry: live.sfra.features[0].geometry })).toMatchObject({ type: 'MOA', floorFt: 7000, ceilFt: 18000, floorAgl: false })
  })
  it('joins frequencies to services', () => {
    expect(joinAtis(live.atis.features, live.frequencies.features)).toEqual({ SRQ: 124.375, APF: 134.225, 'TPA:ARR': 126.45, 'TPA:DEP': 128.475 })
    expect(joinCenters(live.rcag.features, live.frequencies.features).map(c => [c.site, c.mhz])).toEqual([['AVON PARK', [126.525, 127.2]], ['FORT MYERS', [133.275, 134.75]]]) // no UHF, no 121.5
  })
  it('live answers win and are marked confirmed; saved ones are not', async () => {
    const on = await plan({ route: 'KAPF KSRQ', altitudeFt: 4500 }, async u => (u.includes('/Frequencies/') ? { ...live.frequencies, features: live.frequencies.features.map((f: { properties: { FREQ_TRANS: number } }) => (f.properties.FREQ_TRANS === 124.375 ? { ...f, properties: { ...f.properties, FREQ_TRANS: 125.125 } } : f)) } : fakeFaa(u)))
    expect(on.frequencies.find(f => f.station === 'Sarasota ATIS')).toMatchObject({ mhz: '125.125', confirmed: true, date: '2026-12-26' })
    expect(on.frequencies.find(f => f.station === 'Sarasota Tower')).toMatchObject({ mhz: '120.1', confirmed: false })
    expect(on.sources.some(s => s.live && /Airspace/.test(s.name))).toBe(true)
    const off = await plan({ route: 'KAPF KSRQ', altitudeFt: 4500 })
    expect(off.frequencies.filter(f => f.role !== 'guard').every(f => !f.confirmed)).toBe(true)
    expect(off.notes.some(n => n.level === 'caution' && /chart supplement/.test(n.text))).toBe(true)
  })
  it('falls back to saved airspace when the service fails', async () => {
    const p = await plan({ route: 'KAPF KSRQ', altitudeFt: 4500 }, async () => { throw new Error('down') })
    expect(p.airspace.map(a => a.name)).toEqual(['Naples Class D', 'Sarasota Class C'])
    expect(p.notes.some(n => /Live airspace wasn't available/.test(n.text))).toBe(true)
  })
})

describe('frequencies', () => {
  it('matches the FAA for four airports where older public data is wrong', async () => {
    const vnc = await plan({ route: 'KSRQ KVNC' }), sus = await plan({ route: 'KSUS KALN' }), rfd = await plan({ route: 'KRFD KDPA' })
    expect(freq(vnc, 'Venice traffic (CTAF)')).toBe('122.725')
    expect(freq(vnc, 'Sarasota ATIS')).toBe('124.375')
    expect(sus.frequencies.find(f => f.role === 'tower' && f.phase === 'departure')?.mhz).toBe('124.75')
    expect(freq(rfd, 'Rockford Tower')).toBe('118.1')
  })
  it('reads sector notes', () => {
    expect(sectorFit('151-219', [180], 3000)).toBeGreaterThan(sectorFit('001-150', [180], 3000))
    expect(sectorFit('340-020', [5], 3000)).toBeGreaterThan(1)
    expect(sectorFit('WEST', [330], 3000)).toBeGreaterThan(sectorFit('EAST', [330], 3000))
    expect(sectorFit('5000 FT & BLO', [0], 3000)).toBeGreaterThan(sectorFit('6000 FT & ABV', [0], 3000))
    expect(sectorFit('WHEN TWR CLSD', [0], 3000)).toBeLessThan(0)
  })
  it('never makes one up', async () => {
    const p = await plan({ route: 'X01 KIMM', altitudeFt: 2500 })
    for (const f of p.frequencies) if (!f.mhz) expect(f.note).toMatch(/chart supplement/)
  })
})

describe('flights', () => {
  it('KAPF to KSRQ, VFR with flight following', async () => {
    const p = await plan({ route: 'KAPF KSRQ', altitudeFt: 4500, callsign: 'N738VT', aircraftType: 'C172' }, fakeFaa)
    clean(p)
    expect(p.runways).toMatchObject({ departure: '05', arrival: '04' }) // from the captured METARs
    expect(p.legs[0]).toMatchObject({ magCourse: 337 })
    expect(p.airspace.map(a => a.type)).toEqual(['D', 'C'])
    expect(p.frequencies.filter(f => f.role !== 'fss' && f.role !== 'guard').map(f => f.mhz)).toEqual(expect.arrayContaining(['134.225', '118.0', '121.6', '128.5', '119.75', '119.65', '124.375', '120.1', '121.9']))
    expect(said(p)).toMatch(/request flight following[\s\S]*contact Fort Myers Departure, 119\.75[\s\S]*contact Tampa Approach, 119\.65[\s\S]*contact Sarasota Tower, 120\.1[\s\S]*runway 4, cleared to land/)
    expect(p.scenario.aircraft).toMatchObject({ callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT' })
  })
  it('KFXE to KTMB through Miami Class B asks for and gets a clearance', async () => {
    for (const flightFollowing of [true, false]) {
      const p = await plan({ route: 'KFXE KTMB', altitudeFt: 2000, flightFollowing }, null, false)
      clean(p)
      expect(p.airspace.map(a => a.name)).toEqual(expect.arrayContaining(['Fort Lauderdale Class C', 'Miami Class B', 'Opa Locka Class D']))
      expect(p.airspace.find(a => a.type === 'B')).toMatchObject({ need: 'clearance' })
      expect(said(p)).toMatch(/Class Bravo transition[\s\S]*cleared through Bravo airspace, maintain 2,000/)
    }
  })
  it('KFXE to KTMB lower down says how close the Class B is', async () => {
    const p = await plan({ route: 'KFXE KOPF', altitudeFt: 1000 }, null, false)
    expect(p.airspace.some(a => a.type === 'B')).toBe(false)
    expect(p.nearby.some(n => n.type === 'B' && /above you/.test(n.text))).toBe(true)
  })
  it('KVNC to KTPA never enters the Class B without a clearance', async () => {
    for (const flightFollowing of [true, false]) { const p = await plan({ route: 'KVNC KTPA', altitudeFt: 3500, flightFollowing }); clean(p); expect(said(p)).toMatch(/cleared to enter Bravo airspace/) }
  })
  it('KAPF to KTPA, IFR', async () => {
    const p = await plan({ route: 'KAPF KTPA', rules: 'IFR', altitudeFt: 6000, callsign: 'N225MD', aircraftType: 'SR22' })
    clean(p)
    expect(p.approaches[0]).toBe('ILS RWY 01L')
    expect(p.approaches.some(a => /RNP/.test(a))).toBe(false)
    expect(said(p)).toMatch(/cleared to Tampa International Airport, as filed, maintain 3,000, expect 6,000 10 minutes after departure[\s\S]*climb and maintain 6,000[\s\S]*miles from TYNER[\s\S]*until established on the localizer, cleared ILS runway 1L approach[\s\S]*contact Tampa Tower, 119\.5/)
    const v = await plan({ route: 'KAPF KTPA', rules: 'IFR', altitudeFt: 6000, approach: 'visual', runways: { arrival: '19R' } })
    clean(v)
    expect(said(v)).toContain('cleared visual approach runway 19R')
  })
  it('untowered to untowered', async () => {
    const p = await plan({ route: 'X01 KIMM', aircraftType: 'C152', callsign: 'N4821B' }, null, false)
    clean(p)
    expect(said(p)).toMatch(/Everglades traffic[\s\S]*Fort Myers Approach[\s\S]*change to advisory frequency approved[\s\S]*Immokalee traffic/)
    const i = await plan({ route: 'KIMM KVNC IFR', aircraftType: 'BE36' }, null, false)
    clean(i)
    expect(said(i)).toMatch(/Clearance void if not off by \d{4}[\s\S]*cancel IFR[\s\S]*change to advisory frequency approved[\s\S]*Venice traffic/)
  })
  it('a pasted flight plan runs end to end', async () => {
    const p = await plan({ route: '(FPL-N738VT-VG\n -C172/L-SDFG/S\n - KAPF1400\n -N0110A045  DCT RSW\n   DCT PGD DCT -KSRQ0045 KVNC\n -DOF/261226 RMK/HELLO)' })
    clean(p)
    expect(p.points.map(x => x.ident)).toEqual(['KAPF', 'RSW', 'KPGD', 'KSRQ'])
    expect(p).toMatchObject({ rules: 'VFR', altitudeFt: 4500, tas: 110 })
  })
  it('flags what needs its own procedure or permission', async () => {
    const dc = await plan({ route: 'KHEF KGAI', altitudeFt: 2500 }, null, false)
    expect(dc.airspace.some(a => a.type === 'SFRA' && a.need === 'procedure')).toBe(true)
    expect(dc.notes[0].level).toBe('stop')
    expect((await plan({ route: 'KAPF KSRQ', altitudeFt: 19500 })).notes.some(n => n.level === 'stop' && /VFR isn't allowed/.test(n.text))).toBe(true)
    expect((await plan({ route: 'KAPF KSRQ', altitudeFt: 5500 })).notes.some(n => /VFR cruising altitudes/.test(n.text))).toBe(true)
  })
  it('asks about a restricted area on the route and stays out of it', async () => {
    const p = await plan({ route: 'KSEF KVRB', altitudeFt: 5500 }, null, false)
    clean(p)
    expect(p.notes.some(n => n.level === 'caution' && /goes through R-2901G/.test(n.text))).toBe(true)
    expect(said(p)).toMatch(/is Restricted Area 2901G active[\s\S]*remaining clear/)
  })
  it('calls the tower whose Class D surrounds an untowered destination', async () => {
    const p = await plan({ route: 'S30 44T', altitudeFt: 6500, flightFollowing: false }, null, false)
    clean(p)
    expect(said(p)).toMatch(/Olympia Tower[\s\S]*landing Hoskins[\s\S]*change to advisory frequency approved[\s\S]*Hoskins traffic/)
  })
  it('short hops top out lower and still work', async () => {
    const p = await plan({ route: 'KAPF KMKY', altitudeFt: 8500 }, null, false)
    clean(p)
    expect(Math.max(...p.profile.alt)).toBeLessThan(8500)
    expect(altAt(p.profile, p.distanceNm)).toBeCloseTo(p.destination.elevFt, 0)
  })
  it('works across the country', async () => {
    for (const [route, rules] of [['KASE KEGE', 'VFR'], ['KPAO KMRY', 'VFR'], ['KBFI KPAE', 'VFR'], ['KDEN KCOS', 'IFR'], ['PANC PAEN', 'VFR'], ['KRFD KMSN', 'VFR'], ['KTEB KBDR', 'VFR'], ['KBOS KBTV', 'IFR']] as const) clean(await plan({ route, rules }, null, false))
  })
})

describe('weather', () => {
  it('reads a METAR', () => {
    expect(parseMetar(metars[0])).toMatchObject({ windDir: 30, windKt: 9, altimeter: '30.33', category: 'VFR', clouds: 'sky clear' })
    expect(parseMetar({ icaoId: 'KXYZ', rawOb: 'METAR KXYZ 260653Z VRB04G15KT 2SM BR SCT008 OVC012 08/07 A2992', clouds: [{ cover: 'SCT', base: 800 }, { cover: 'OVC', base: 1200 }], fltCat: 'MVFR' })).toMatchObject({ windDir: null, windKt: 4, gustKt: 15, ceilingFt: 1200, clouds: 'scattered clouds at 800, ceiling 1,200 overcast' })
    expect(magWind(30, -6.5)).toBe(40)
    expect(magWind(350, -12)).toBe(360)
  })
  afterEach(() => vi.unstubAllGlobals())
  it('the proxy checks identifiers, trims and caches', async () => {
    const up = vi.fn(async () => new Response(JSON.stringify([...metars, { icaoId: 'EVIL' }])))
    vi.stubGlobal('fetch', up)
    for (const bad of ['', 'KAPF;DROP', '../x', 'A,B', 'KAAA,KBBB,KCCC,KDDD,KEEE,KFFF,KGGG']) expect((await GET(new Request(`https://x.test/api/wx?ids=${encodeURIComponent(bad)}`))).status).toBe(400)
    expect(up).not.toHaveBeenCalled()
    const r = await GET(new Request('https://x.test/api/wx?ids=ksrq,KAPF,kapf')), j = await r.json()
    expect(j.stations.map((s: { icaoId: string }) => s.icaoId)).toEqual(['KAPF', 'KSRQ'])
    expect(j.stations[0].receiptTime).toBeUndefined()
    expect(r.headers.get('cache-control')).toContain('s-maxage=300')
    vi.stubGlobal('fetch', async () => { throw new Error('down') })
    expect((await GET(new Request('https://x.test/api/wx?ids=KAPF'))).status).toBe(502)
  })
})
