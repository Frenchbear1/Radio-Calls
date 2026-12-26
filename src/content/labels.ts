import type { Category, Element, Level } from '../core/types'

export const LEVELS: { id: Level; label: string; short: string }[] = [
  { id: 'private', label: 'Private', short: 'Private' },
  { id: 'instrument', label: 'Instrument', short: 'Instrument' },
  { id: 'commercial', label: 'Commercial', short: 'Commercial' },
  { id: 'atp', label: 'Airline transport', short: 'ATP' },
]
/** In the order a flight happens, then the things that interrupt one. */
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'radio-basics', label: 'Radio basics' },
  { id: 'preflight-weather', label: 'Weather and flight service' },
  { id: 'clearance', label: 'Clearances' },
  { id: 'ground', label: 'Taxi' },
  { id: 'departure', label: 'Departure' },
  { id: 'pattern', label: 'Traffic pattern' },
  { id: 'nontowered', label: 'Non-towered airports' },
  { id: 'airspace', label: 'Airspace' },
  { id: 'enroute', label: 'En route' },
  { id: 'holding', label: 'Holding' },
  { id: 'arrival', label: 'Arrival' },
  { id: 'approach', label: 'Approach' },
  { id: 'airline', label: 'Airline operations' },
  { id: 'oceanic', label: 'Oceanic' },
  { id: 'special-ops', label: 'Special operations' },
  { id: 'abnormal', label: 'Something is wrong' },
  { id: 'emergency', label: 'Emergencies' },
  { id: 'lost-comm', label: 'Lost communications' },
]
export const levelLabel = (l: Level) => LEVELS.find((x) => x.id === l)?.label ?? l
export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c

/** What you have to say, named the way a pilot would. */
export const KIND_LABEL: Record<Element['kind'], string> = {
  callsign: 'Callsign', facility: 'Who you are calling', runway: 'Runways', altitude: 'Altitudes', heading: 'Headings', speed: 'Speeds',
  frequency: 'Frequencies', squawk: 'Squawk codes', altimeter: 'Altimeter settings', atis: 'ATIS letter', taxiway: 'Taxi routes',
  time: 'Times', number: 'Other numbers', phrase: 'Standard phrases',
}
/** For the middle of a sentence. */
export const kindInline = (k: Element['kind']) => (k === 'atis' ? 'ATIS letter' : KIND_LABEL[k].toLowerCase())
