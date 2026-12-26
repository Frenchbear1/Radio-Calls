# Reference data shapes

Three JSON files. No DOM or React types, UTF-8, plain strings (no markdown or HTML). `Ref` is the type in `src/core/types.ts`; every `Ref.src` is a `key` in `sources.json`.

## sources.json

```ts
interface SourcesFile { updated: string; sources: Source[] }
interface Source {
  key: string            // "AIM", "7110.65", "PCG", "14CFR", "AC90-66" ... what Ref.src points to
  title: string
  short: string          // chip label, "AIM"
  publisher: string
  kind: 'manual' | 'order' | 'regulation' | 'advisory-circular' | 'handbook' | 'standard' | 'guide' | 'tool' | 'video' | 'newsletter'
  edition: string        // edition or change as printed on the page; "not stated on page" when it isn't
  effective?: string     // YYYY-MM-DD
  goodFor: string        // one or two sentences
  url: string            // landing page
  status: Status         // status of `url`
  verified: string       // YYYY-MM-DD we last tried it
  notes?: string
  usOnly?: boolean       // false = ICAO or oceanic reference, not US domestic phraseology
  sections: Section[]    // may be empty
}
interface Section {
  id: string             // "4-2" or "91.123"
  title: string
  url: string
  status: Status
  verified: string
  snapshot?: string      // date of the stored copy we were served, when it was not live. Before `effective` = may be the previous edition
  paragraphs?: { id: string; title: string }[]   // current numbers, e.g. "4-2-3"
}
type Status =
  | 'opened'         // page was opened and read (all or part)
  | 'found'          // title and URL confirmed on the publisher's own listing page only; content not read
  | 'unavailable'    // could not be opened; do not deep link
```

Show links for `opened` and `found`. Hide or disable `unavailable`. Scenario authors cite only `opened`.

## phrases.json

```ts
interface PhrasesFile { updated: string; phrases: Phrase[] }
interface Phrase {
  id: string                     // kebab-case, unique
  phrase: string                 // "Line up and wait"
  saidBy: 'pilot' | 'atc' | 'both'
  group: PhraseGroup
  meaning: string
  when: string
  example: { by: 'pilot' | 'atc'; text: string }   // same number formatting as docs/AUTHORING.md, real callsigns (no {CS})
  mistake: string                // common error. For standard: false entries, why not to use it
  standard: boolean              // false = heard on the air but not standard; show a "not standard" tag
  seeAlso?: string[]             // other phrase ids
  ref: Ref
}
type PhraseGroup = 'basics' | 'ground' | 'takeoff-landing' | 'pattern-ctaf' | 'altitude-speed' | 'heading-route'
  | 'clearance' | 'radar-traffic' | 'airspace-vfr' | 'approach' | 'holding' | 'weather' | 'emergency' | 'airline-oceanic'
```

## tables.json

```ts
interface TablesFile { updated: string; tables: Table[] }
interface Table {
  id: string                     // see list below
  title: string
  intro: string
  layout: 'grid' | 'steps'       // steps = ordered list, order matters
  columns: { key: string; label: string }[]
  rows: Record<string, string>[] // every column key present; "" when empty
  notes?: string[]
  refs: Ref[]                    // at least one
}
```

A row may also carry `ref`, a paragraph id string for that row (not a column; show it small or ignore it).

Table ids: `phonetic-alphabet`, `digits`, `number-formats`, `light-gun`, `transponder-codes`, `craft`, `ifr-reports`, `ifr-reports-nonradar`, `position-report`, `pirep`, `emergency-call`, `lost-comm-steps`, `lost-comm-route`, `lost-comm-altitude`, `wake-categories`, `airspace-requirements`, `airspace-entry-words`, `frequencies`, `runway-rules`, `ctaf-calls`, `speed-limits`.

Example calls show wording only. Runways, frequencies, routes and fixes in them are illustrative, so never treat them as airport data. For `standard: false` phrases the example shows the better call when a pilot is speaking.
