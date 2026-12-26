# Working on Radio Calls (read first)

Radio Calls is a free, public web app built to a premium standard (React 19 + TS + Vite, MapLibre) where pilots practise radio calls out loud and get graded, with the chart showing where they are. Owner: David, commercial pilot. His brief: every radio scenario from private to ATP, credible sources with quick links, real microphone practice with real feedback, sectional map for context, flight-plan mode that works out airspace + frequencies + what you'll say, premium feel, no robotic voice, perfect on phone, iPad and laptop. A Swift version may follow, so `src/core` and `content/` stay free of DOM/React.

Read `src/core/types.ts`, then `docs/AUTHORING.md` (content) or `docs/DESIGN.md` (interface).

Rules
- Work only in the paths you own. Need a change elsewhere? Say so in your final report. Don't edit `types.ts`, `package.json` deps are ok to add only if essential (report it).
- Do NOT git commit; the lead commits. Don't spawn agents. Don't kill processes you didn't start. The machine has 2 CPU cores shared by ~14 people: no watch modes, no needless full builds, close browsers when done.
- Shell network: only npm, pip, GitHub. For the web use WebSearch/WebFetch (load via ToolSearch if deferred). FAA/eCFR pages work in WebFetch. Never work round a blocked site.
- Copyright: no copied passages, no LiveATC audio, our own words + citation.
- UI text never mentions AI, models, generation. Plain sentence case.
- Final report to the lead: under 200 words: what's done, what isn't, anything doubtful. Be honest about anything you couldn't verify.

## Module contracts (build to these exact names)
`src/core/index.ts`
  toSpoken(text: string, cs?: {callsign: string; short?: string}): string   // "runway two three", expands {CS}/{cs}
  fillCallsign(text, cs): string                                            // display form
  normalize(transcript: string): string[]
  grade(transcript: string, step: TalkStep, scenario: Pick<Scenario,'aircraft'>, meta?: {durationMs?: number}): GradeResult
  makeDrill(kind: DrillKind, seed: number, cs): { hear: HearStep; talk: TalkStep }   ; DRILL_KINDS: {kind,title,summary,level}[]
`src/audio/index.ts`
  speak(line: {text: string; say?: string; role: Role; station: string; cs?: {callsign; short?}}, opts?: {onLevel?: (0..1)=>void; rate?: number}): Promise<{voiced: boolean}>   // resolves when finished; voiced=false when no recording exists (UI shows caption only; NEVER falls back to the browser's robot voice)
  stopSpeaking(): void ; unlockAudio(): Promise<void> (call in first tap) ; preload(lines)
  listen(opts:{onLevel; onPartial?}): Promise<ListenSession>  ListenSession {stop(): Promise<{transcript: string; alternatives: string[]; durationMs: number; recording?: Blob}>; cancel()}
  micSupport(): {recording: boolean; recognition: 'live'|'none'; reason?: string}
`src/map/ChartMap.tsx`  default export <ChartMap state={AircraftState} route={LatLon[]} chart='sectional'|'tac'|'ifr-low'|'ifr-high'|'none' zoom icon follow talker={{who:'you'|'them', at?: LatLon, level:number}|null} airspace={boolean} markers={{id,lat,lon,label,kind}[]} padding={{top,right,bottom,left}} theme='light'|'night' onMarker />
`src/plan/index.ts`  buildPlan(input: PlanInput, onProgress): Promise<FlightPlan>   // FlightPlan.scenario is a normal Scenario so the same session player runs it
`src/content/index.ts` loads scenarios lazily by pack, search, reference library, sources
`src/ui/` everything on screen

**Name change (2026-12-26): the app is "Radio Calls". "Sidetone" is dropped; it must not appear anywhere a user sees (title, manifest, icons, copy, README). It's free, with a public repo: no pricing, accounts or upsell. The working folder path stays the same. The word sidetone is fine only for the hear-yourself setting, worded "Hear yourself while you talk".**

**Edition note:** the AIM and FAA JO 7110.65 were reissued 24 Dec 2026 and paragraph numbers moved. content/reference/sources.json is done: check your citations against its sections and `snapshot` dates. 14 CFR 91.157, 91.173 and 91.183 could not be opened, so don't claim to have verified them.

**Several people now edit content/scenarios at once.** Change scenarios only through `scripts/edit-scenario.ts` (or a script using the same `<pack>.json.lock` directory lock, re-reading inside the lock). Never write back a copy of a pack you read earlier.

**American spelling everywhere** (center, maneuver, practice, airplane). `python3 scripts/american.py` fixes scenario text.
