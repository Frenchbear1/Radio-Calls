/** Sidetone shared contract. Pure data + engine types: no DOM, so a Swift port can mirror them 1:1. */

export type Level = 'private' | 'instrument' | 'commercial' | 'atp'

export type Category =
  | 'radio-basics' | 'preflight-weather' | 'ground' | 'departure' | 'pattern' | 'nontowered'
  | 'enroute' | 'airspace' | 'arrival' | 'approach' | 'holding' | 'clearance'
  | 'special-ops' | 'airline' | 'oceanic' | 'abnormal' | 'emergency' | 'lost-comm'

/** Who is transmitting. Drives voice choice, radio colour and caption label. */
export type Role =
  | 'atis' | 'clearance' | 'ground' | 'tower' | 'departure' | 'approach' | 'center'
  | 'fss' | 'unicom' | 'traffic' /* another pilot on frequency */ | 'ramp' | 'company'
  | 'oceanic' | 'guard' | 'crew' /* cockpit/cabin interphone */ | 'pilot'

export interface Ref {
  /** Key into content/reference/sources.json, e.g. "AIM", "7110.65", "14CFR", "PCG", "AFH", "PHAK", "IFH", "IPH", "AC90-66" */
  src: string
  /** Paragraph/section, e.g. "4-3-18" or "91.123" */
  para: string
  title?: string
  /** Deep link straight to the page/paragraph. Must have been opened and confirmed by the author. */
  url: string
}

export interface LatLon { lat: number; lon: number }

/** Where the aeroplane is when a step begins. The map animates between consecutive states. */
export interface AircraftState extends LatLon {
  altFt: number       // MSL; use field elevation on the ground
  hdg: number         // magnetic degrees, 1-360
  ktas?: number
  phase: 'ramp' | 'taxi' | 'runway' | 'climb' | 'cruise' | 'descent' | 'pattern' | 'approach' | 'hold' | 'final'
}

/**
 * Something the pilot's call must contain. The grader understands meaning per kind, so
 * "two three", "23", "runway 23" all satisfy {kind:'runway', value:'23'}.
 */
export type Element =
  | { kind: 'callsign' } & ElementMeta                       // the scenario aircraft; abbreviated form ok if step.allowShortCallsign
  | { kind: 'facility'; value: string } & ElementMeta        // "Naples Tower"
  | { kind: 'runway'; value: string } & ElementMeta          // "23", "5L"
  | { kind: 'altitude'; value: number } & ElementMeta        // feet; 18000+ matched as flight level
  | { kind: 'heading'; value: number } & ElementMeta         // degrees
  | { kind: 'speed'; value: number } & ElementMeta           // knots (or mach *100 with mach:true)
  | { kind: 'frequency'; value: string } & ElementMeta       // "124.75"
  | { kind: 'squawk'; value: string } & ElementMeta          // "4271"
  | { kind: 'altimeter'; value: string } & ElementMeta       // "30.02"
  | { kind: 'atis'; value: string } & ElementMeta            // letter "B"
  | { kind: 'taxiway'; value: string } & ElementMeta         // "A", "B3"
  | { kind: 'time'; value: string } & ElementMeta            // "1530"
  | { kind: 'number'; value: number } & ElementMeta          // any other quantity: souls, hours, miles, DME
  | { kind: 'phrase'; any: string[] } & ElementMeta          // any one of these wordings (plain lowercase words, no regex)

export interface ElementMeta {
  /** Short label shown on the feedback strip: "Hold short runway 23" */
  label: string
  /** critical = safety/regulatory readback or the point of the call; standard = expected; nice = good technique */
  weight: 'critical' | 'standard' | 'nice'
  /** One plain sentence: why it matters. Shown when missed. */
  why?: string
  ref?: Ref
}

export interface Forbidden {
  /** Lowercase wordings that should NOT be in the call, e.g. "any traffic in the area please advise" */
  any: string[]
  why: string
  ref?: Ref
}

interface StepBase {
  id: string                    // unique within the scenario: "s1", "s2"...
  state?: AircraftState         // omit = unchanged
  /** What the pilot sees/knows right now. Plain English, second person, present tense, ≤ 2 sentences. */
  situation?: string
  freq?: string                 // active frequency during this step
}

/** Someone else talks. */
export interface HearStep extends StepBase {
  type: 'hear'
  role: Role
  station: string               // caption label: "Naples Tower", "Cessna 52B"
  text: string                  // see docs/AUTHORING.md for number formatting; {CS} full callsign, {cs} abbreviated
  say?: string                  // only if toSpoken(text) would get it wrong
  /** Marks a line where the controller makes a deliberate mistake the pilot must catch. */
  trap?: string
}

/** The learner transmits. */
export interface TalkStep extends StepBase {
  type: 'talk'
  to: string                    // "Naples Tower"
  situation: string             // required: what's happening and what you want to achieve (never the answer)
  ideal: string                 // model call, same formatting rules as text. MUST itself grade 100.
  alternates?: string[]         // other fully acceptable calls. Each must grade ≥ 90.
  elements: Element[]
  forbidden?: Forbidden[]
  allowShortCallsign?: boolean  // true once ATC has abbreviated it (AIM 4-2-4)
  hint: string                  // a nudge, not the answer
  tip?: string                  // shown after: one good technique point
  refs: Ref[]                   // ≥ 1
}

/** The learner decides or sets something: tune, squawk, or a judgement call. */
export interface DecideStep extends StepBase {
  type: 'decide'
  situation: string
  question: string
  options: { text: string; correct: boolean; why: string }[]   // 2–4, exactly one correct unless multi
  refs: Ref[]
}

export type Step = HearStep | TalkStep | DecideStep

export interface Scenario {
  id: string                    // kebab-case, unique, prefixed by pack: "ppl-ground-..."
  title: string                 // sentence case, says what happens: "Taxi with a hold short of a crossing runway"
  level: Level                  // lowest certificate that needs it
  category: Category
  difficulty: 1 | 2 | 3
  minutes: number
  summary: string               // ≤ 160 chars
  skills: string[]              // search tags: "hold short", "readback", "class d"
  aircraft: {
    callsign: string            // full, written: "Skyhawk 738VT" / "Citrus 482" / "Medevac 21K"
    short?: string              // after ATC abbreviates: "Skyhawk 8VT"
    type: string                // "Cessna 172S"
    icon: 'single' | 'twin' | 'jet' | 'heavy' | 'heli' | 'glider'
    customisable: boolean       // true = learner may substitute their own N-number
  }
  place: {
    airport: string             // FAA/ICAO id of a REAL airport: "KAPF"
    name: string
    chart: 'sectional' | 'tac' | 'ifr-low' | 'ifr-high' | 'none'
    zoom: number                // map zoom 7–14
  }
  /** Real route drawn on the chart, if useful */
  route?: LatLon[]
  /** Real-world data that may go stale: tell the learner. */
  asOf: string                  // "2026-12"
  brief: string                 // 1–3 sentences to set the scene
  steps: Step[]
  debrief: { point: string; ref?: Ref }[]    // 2–5 takeaways
  refs: Ref[]
}

/* ---------- grading ---------- */
export type ElementResult = { element: Element; status: 'hit' | 'wrong' | 'missing'; heard?: string }
export interface GradeResult {
  score: number                 // 0–100
  pass: boolean                 // no critical wrong/missing, and score ≥ 75
  elements: ElementResult[]
  forbidden: Forbidden[]        // the ones that were said
  notes: string[]               // delivery notes: "You said 'to' before an altitude..."
  transcript: string            // cleaned
  wordsPerMinute?: number
  fillers?: number
}
