/**
 * Word bank: whole phrases that can be joined into lines nobody could render in advance (drills, flight plans, custom callsigns).
 *   npx tsx scripts/voice/bank.ts  ->  { packs: { cs, core, names }: [phrase, 'mid'|'end'][] }
 * mid = the voice carries on (rendered before a comma), end = the voice drops (rendered before a full stop).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DIGIT_NAMES, PHONETIC, TEENS, TENS } from '../../src/core/lexicon.ts'
import { sayAltitude } from '../../src/core/speech.ts'
import { sayDigits } from '../../src/core/callsign.ts'
import { airportName, ctafName } from '../../src/plan/text.ts'

export type Entry = [phrase: string, tone: 'mid' | 'end']
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const both = (a: string[]): Entry[] => a.flatMap(p => [[p, 'mid'], [p, 'end']] as Entry[])
const mid = (a: string[]): Entry[] => a.map(p => [p, 'mid'])
const end = (a: string[]): Entry[] => a.map(p => [p, 'end'])
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

const TYPES = ['November', 'Skyhawk', 'Cessna', 'Skylane', 'Cirrus', 'Cherokee', 'Archer', 'Warrior', 'Arrow', 'Piper', 'Bonanza', 'Baron', 'Diamond',
  'Mooney', 'Seminole', 'Seneca', 'Citation', 'King Air', 'Grumman', 'Tiger', 'Learjet', 'Gulfstream', 'Phenom', 'Twin Star', 'Twin Cessna', 'Cub', 'Experimental',
  'Helicopter', 'Caravan', 'Pilatus', 'Tecnam', 'Dakota', 'Cardinal', 'Duchess', 'Beechcraft', 'Saratoga', 'Medevac', 'R V']
const AIRLINES = ['Delta', 'American', 'United', 'Southwest', 'JetBlue', 'Citrus', 'Alaska', 'Frontier', 'Skywest', 'Envoy', 'Endeavor', 'FedEx', 'UPS', 'Brickyard', 'Speedbird']

/** Enough to say any callsign, in every voice that might have to. */
/** The app's own aeroplane, whole, because it's the callsign most people will hear. */
const HOUSE = ['Skyhawk seven three eight victor tango', 'Skyhawk eight victor tango']
const cs: Entry[] = [...both(HOUSE), ...both(DIGIT_NAMES), ...both(Object.values(PHONETIC)), ...mid(TYPES)]

const pairs = Array.from({ length: 100 }, (_, i) => sayDigits(String(i).padStart(2, '0')))
const tens = Array.from({ length: 90 }, (_, i) => i + 10).map(n => n < 20 ? TEENS[n - 10] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + DIGIT_NAMES[n % 10].replace('niner', 'nine') : ''))
const heads = Array.from({ length: 36 }, (_, i) => sayDigits(String((i + 1) * 10).padStart(3, '0')))
const alts = [...Array.from({ length: 17 }, (_, i) => (i + 1) * 1000), ...Array.from({ length: 17 }, (_, i) => (i + 1) * 1000 + 500), ...Array.from({ length: 24 }, (_, i) => 18000 + i * 1000)].map(sayAltitude)

/** Something follows these. */
const LEAD = lines(`
  climb and maintain
  taxi
  taxi via the parallel taxiway
  turn
  left turn
  right turn
  approved
  fly
  straight out
  straight out departure approved
  northbound approved
  southbound approved
  eastbound approved
  westbound approved
  cleared to land
  cleared for takeoff
  cleared for the option
  line up and wait
  descend and maintain
  maintain
  climb via SID
  turn left
  turn right
  turn left heading
  turn right heading
  fly heading
  heading
  vector to the localizer
  vector to the final approach course
  taxi via
  via
  via the parallel taxiway
  hold short of
  hold short of runway
  hold short of taxiway
  cross runway
  cross
  taxiway
  contact
  contact ground
  contact tower
  monitor
  squawk
  altimeter
  departure frequency
  frequency
  expect
  expect vectors
  expect runway
  radar contact
  proceed direct
  cleared direct
  cleared to
  cleared to the
  cleared
  cleared for
  cleared visual approach
  visual approach runway
  runway
  runways
  wind
  wind calm
  wind variable at
  gust
  gusting
  at
  at or above
  at or below
  above
  below
  and
  or
  of
  the
  to
  for
  from
  on
  in
  is
  until
  with
  before
  after
  east
  west
  south
  as filed
  as filed.
  then as filed
  via radar vectors
  radar vectors
  direct
  minutes after departure
  expect further clearance
  expect further clearance at
  time
  miles from
  miles from the final approach fix
  miles
  mile
  until established on the localizer
  until established on the final approach course
  cleared ILS runway
  cleared RNAV runway
  cleared R nav runway
  R nav
  ILS
  localizer
  VOR
  cleared touch and go
  number two
  number two, follow the
  follow the Cessna on base
  number one
  number three
  follow
  traffic
  traffic two mile final
  traffic crossing downfield
  traffic landing runway
  wake turbulence
  caution wake turbulence
  o'clock
  northbound
  southbound
  eastbound
  westbound
  altitude indicates
  say again
  roger
  affirmative
  negative
  unable
  go ahead
  readback correct
  read back
  information
  zulu
  visibility
  temperature
  dewpoint
  minus
  sky clear
  few clouds at
  few at
  scattered
  scattered at
  broken
  broken at
  overcast
  ceiling
  clouds
  light
  heavy
  moderate
  rain
  snow
  mist
  haze
  fog
  landing and departing runway
  landing runway
  departing runway
  in use
  visual approach runway
  automated weather observation
  advise on initial contact you have information
  remain outside
  remain outside Bravo airspace
  cleared to enter Bravo airspace
  cleared through Bravo airspace
  cleared into Bravo airspace
  while in Bravo airspace
  leaving Bravo airspace
  released for departure
  released for departure at
  clearance void if not off by
  if not off by
  advise not later than
  entering controlled airspace
  resume own navigation
  radar service terminated
  squawk VFR
  frequency change approved
  proceed on course
  report
  report it in sight
  make left traffic
  make right traffic
  enter left downwind
  enter right downwind
  enter left base
  enter right base
  make straight in
  straight in
  report midfield downwind
  left downwind
  right downwind
  left base
  right base
  left
  right
  center
  final
  short final
  clear of runway
  departing runway
  left traffic
  right traffic
  turning
  entering
  a
  mile final
  hold
  hold north
  hold south
  hold east
  hold west
  hold northeast
  hold northwest
  hold southeast
  hold southwest
  on the
  radial
  inbound
  outbound
  left turns
  right turns
  degree
  minute legs
  as published
  is active
  the
  suggest you deviate left
  suggest you deviate right
  deviate
  reduce speed to
  increase speed to
  maintain speed
  maintain maximum forward speed
  speed
  say altitude
  say heading
  say intentions
  verify
  correction
  change to advisory frequency approved
  IFR cancellation received
  transition approved
  when able
  turn off when able
  hundred
  thousand
  flight level
  point
  knots
  degrees
  nine
  heavy
  super
  approach
  departure
  tower
  ground
  clearance
  radio
  airport
  field
  regional
  municipal
  international
  executive
  county
  national
  memorial
  metropolitan
  air force base
  TRSA
  MOA
  restricted area
  north
  northeast
  northwest
  southeast
  southwest
  overhead
  Cessna
  Cherokee
  Piper
  Citation
  King Air
  Boeing
  Airbus
  regional jet
  helicopter`)
/** The voice drops at the end of these. */
const CLOSE = lines(`
  cleared to land
  cleared for takeoff
  cleared for takeoff, make left traffic
  cleared for takeoff, make right traffic
  cleared for the option
  cleared touch and go
  cleared low approach
  line up and wait
  taxi via the parallel taxiway
  approved
  hold short
  hold position
  taxi to the ramp
  taxi to parking
  taxi to parking, monitor ground
  turn off when able
  contact ground
  contact tower
  contact departure
  go around
  readback correct
  advise ready to taxi
  when ready to taxi
  contact ground when ready to taxi
  contact ground point niner
  and ident
  ident
  radar contact
  radar service terminated
  squawk VFR
  frequency change approved
  change to advisory frequency approved
  resume own navigation
  resume appropriate VFR altitudes
  proceed on course
  maintain VFR
  remain outside Bravo airspace
  remain clear of Bravo airspace
  while in Bravo airspace
  report it in sight
  report the field in sight
  report the airport in sight
  report traffic in sight
  report midfield downwind
  report established
  report two mile final
  go ahead
  say again
  say intentions
  say altitude
  stand by
  roger
  affirmative
  negative
  negative contact
  no delay expected
  the
  approach
  of intentions
  is not active
  to remain clear
  remain clear
  this frequency
  for landing traffic
  traffic landing
  for traffic
  as filed
  direct
  zulu
  knots
  degrees
  miles
  mile final
  final
  left
  right
  center
  tower
  ground
  departure
  clearance
  traffic
  airport
  field
  east
  west
  north
  south
  hundred
  thousand
  northbound
  southbound
  eastbound
  westbound
  altitude
  left turns
  right turns
  minute legs
  in use
  sky clear
  overcast
  mist
  rain
  or greater speed
  or less
  no traffic observed between you and the airport
  IFR cancellation received
  cancel IFR this frequency or with flight service
  via the parallel taxiway
  localizer
  until established
  VOR`)

/** Every place a drill can name. In the core pack, so drills never wait for the airport names. */
const DRILL_PLACES = ['Miami', 'Jacksonville', 'Atlanta', 'Memphis', 'Houston', 'Tampa', 'Orlando', 'Savannah', 'Charleston', 'Nashville', 'Lakeland', 'Ocala', 'Melbourne',
  'Sarasota', 'Pahokee', 'Immokalee', 'Okeechobee', 'Arcadia', 'La Belle', 'Airglades']
const letters = Object.values(PHONETIC)
const freqTails = Array.from({ length: 40 }, (_, i) => String(i * 25).padStart(3, '0')).map(x => x === '000' ? '0' : x.endsWith('00') ? x[0] : x.slice(0, 2))
const core: Entry[] = [
  ...cs, ...both(pairs), ...both(tens), ...both(TEENS), ...both(['nine']), ...mid(AIRLINES),
  ...both(Array.from({ length: 36 }, (_, i) => `runway ${sayDigits(String(i + 1))}`)),
  ...both(heads.map(h => `heading ${h}`)), ...mid(heads.map(h => `wind ${h} at`)),
  ...both(alts), ...both(Array.from({ length: 9 }, (_, i) => `${DIGIT_NAMES[i + 1]} hundred`)),
  ...mid(Array.from({ length: 19 }, (_, i) => sayDigits(String(118 + i)))), ...both(freqTails.map(t => `point ${sayDigits(t)}`)),
  ...mid(letters.map(l => `information ${l}`)), ...end(letters.map(l => `information ${l}`)),
  ...mid(TEENS.slice(0, 3).concat(DIGIT_NAMES.slice(1)).map(h => `${h} o'clock`)),
  ...mid(LEAD), ...end(CLOSE), ...both(DRILL_PLACES),
]

/** Towered airports, approach controls and centers, the way they're said on the air. */
function names(): Entry[] {
  const out = new Set<string>(['Albuquerque', 'Anchorage', 'Atlanta', 'Boston', 'Chicago', 'Cleveland', 'Denver', 'Fort Worth', 'Honolulu', 'Houston', 'Indianapolis', 'Jacksonville', 'Kansas City',
    'Los Angeles', 'Memphis', 'Miami', 'Minneapolis', 'New York', 'Oakland', 'Salt Lake', 'Seattle', 'Washington', 'San Juan', 'Potomac', 'NorCal', 'SoCal'])
  const f = JSON.parse(fs.readFileSync(path.join(root, 'public/data/freqs.json'), 'utf8')).airports as Record<string, (string | number)[]>
  for (const r of Object.values(f)) {
    if (r[8]) {
      out.add(r[9] ? airportName(String(r[9])) : ctafName(String(r[1])))
      const stem = airportName(String(r[1])).split('/')[0].replace(/ (Executive|International|Municipal|Regional|Field|County|Memorial|National|Metropolitan|Airport)\b/g, '').trim()
      if (stem) out.add(stem)
    }
    if (r[10]) out.add(airportName(String(r[10])))
  }
  // One tone each: a name nearly always has more after it ("Naples Tower").
  return mid([...out].map(x => x.replace(/[()]/g, '').trim()).filter(x => x.length > 1).sort())
}
const dedupe = (a: Entry[]) => [...new Map(a.map(e => [e[0].toLowerCase() + '|' + e[1], [e[0].replace(/\.$/, ''), e[1]] as Entry])).values()]
export const packs = () => ({ cs: dedupe(cs), core: dedupe(core), names: dedupe(names()) })
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(JSON.stringify(packs()))
