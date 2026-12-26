# Writing scenarios for Radio Calls

Reader: David, a commercial pilot, and student pilots after him. He will catch errors. Accuracy beats volume.

## Files
`content/scenarios/<pack>.json` = an array of `Scenario` (see `src/core/types.ts`). Check with `npx tsx scripts/validate.ts content/scenarios/<pack>.json`. It must pass with zero errors, including that every `ideal` grades 100.

## Accuracy rules
1. Every controller line follows FAA JO 7110.65 phraseology; every pilot line follows the AIM and the Pilot/Controller Glossary. US phraseology unless the scenario is explicitly about ICAO/oceanic.
2. Every `Ref.url` is a page you opened with WebFetch (or that `content/reference/sources.json` lists) and that contains the point. Never cite a paragraph number from memory: numbers move between editions. FAA HTML: AIM `https://www.faa.gov/air_traffic/publications/atpubs/aim_html/chapX_section_Y.html`, 7110.65 `https://www.faa.gov/air_traffic/publications/atpubs/atc_html/chapX_section_Y.html`, P/CG `https://www.faa.gov/air_traffic/publications/atpubs/pcg_html/glossary-a.html`; regs `https://www.ecfr.gov/current/title-14/section-91.123`.
3. Real airports, real runways, real taxiway names where you can confirm them, real frequencies where you can confirm them (WebFetch the FAA feature service or AirNav). `../ext/ourairports/` holds airports, runways, frequencies and navaids as CSV for coordinates. If you can't confirm a taxiway, write the scenario so it isn't needed. Coordinates must sit on the real place.
4. Never copy text from a publication; write our own sentences and cite. Exact standard phraseology is fine.
5. FAA wording that people get wrong, get right: "line up and wait" (never "position and hold"); read back runway assignment + hold short instructions; "climb/descend and maintain"; "niner"; "unable"; ATC doesn't say "please"; pilots don't say "any traffic in the area, please advise" (AIM 4-1-9); "taxi to" doesn't authorise crossing any runway, each crossing is separate; an altitude isn't preceded by a spoken "to/for" that sounds like a digit; no "with you" needed; squawk VFR = 1200; Mayday/Pan-Pan said three times.

## Tone
Plain, adult, brief. No hype, no exclamation marks, no "Great job!", no em dashes, no "let's". Situation text gives facts a pilot would have (position, altitude, ATIS letter, intention) and never leaks the exact call.

## Number formatting in `text`, `ideal`, `alternates`
Written the way a pilot would write it; `toSpoken()` turns it into speech and the grader reads it back.
- callsign: `{CS}` full, `{cs}` abbreviated. Other aircraft: write out, `Cessna 52B`, `Delta 1482`, `Citation 5TX`.
- runway: `runway 23`, `runway 5L`  | altitude: `3,000`, `12,500`, `FL230`, `flight level 230`
- heading: `heading 270`, `heading 050` | frequency: `124.75`, `121.9` | squawk: `squawk 4271` | altimeter: `altimeter 30.02`
- wind: `wind 240 at 8`, `wind 240 at 12 gust 20` | speed: `speed 170`, `170 knots`, `Mach .78`
- taxiways: `via A, B3, hold short of runway 23` (single capitals become phonetics) | ATIS: `information B`
- time: `1530 Zulu` | distance: `8 miles`, `10 DME` | airways: `V157`, `J75`, `Q104` | fixes: capitals `CSHEL` are spoken as a word; put a space-separated spelling in `say` if needed
- clock: `traffic, 2 o'clock, 3 miles`

## Good steps
- A `talk` step has 2–8 elements. `critical` = runway/hold short/altitude/heading/squawk/frequency readbacks the AIM or 91.123 practice expects, callsign on readbacks of clearances, and the thing the call is for. `phrase.any` should list 3+ natural wordings people really use, lowercase, no digits.
- Mix in `hear` lines from other traffic so the learner has to pick out their own call, and `decide` steps for judgement. Some scenarios have a `trap` (wrong callsign, bad runway, a readback error ATC missed).
- 3–12 steps. Every scenario has at least one `talk` step.
- `state` positions should be believable: on the correct side of the airport, right altitude, right heading.
