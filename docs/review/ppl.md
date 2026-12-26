# Review of the private pilot packs (ppl-*), 26 December 2026

Read as a controller and an examiner: 85 scenarios, 314 calls. Checked against JO 7110.65CC and the AIM (both 24 December 2026), 14 CFR, AC 90-66C, and the FAA airport, airspace and procedure data for the 29 October 2026 cycle (`ext/squawk`). FAA pages were read through a summarising fetch tool, so exact wording was seen only where the tool quoted it.

Not opened in this review: the Airplane Flying Handbook, AIM 3-1 and 6-3, 14 CFR 91.123, 91.129, 91.130, 91.131, 91.151, 91.155, 91.157 and 93.351, glossary pages B, C, G, H, I, M, T and U, the Order 7400.10 and AOPA pages, and the radio outlet corrections PDF. Citations to those are as the authors left them.

## Safety or fact errors fixed

| Scenario | What was wrong | Now | Source |
|---|---|---|---|
| ppl-airspace-class-c-satellite | The departure to Russellville flew straight into restricted area R-2403B (surface to 16,000), 2 miles north of the field | Goes southeast to Stuttgart at 3,500. Situation, calls, positions, route and a debrief point changed | FAA airspace data |
| ppl-enroute-busy-controller | "Clear of the Class B" at a position inside San Diego's surface area | 4 miles northeast of Gillespie at 2,800, under the 3,200 floor | FAA airspace data |
| ppl-enroute-weather-vectors | Started inside warning area W-177A | Track moved inland. Traffic call now 2 o'clock, 9 miles to match | FAA airspace data |
| ppl-weather-fss-close-flight-plan | At 1,500 ft inside Key West Class D while talking only to Flight Service | 3,000 ft, above the 2,500 ft top | FAA airspace data; AIM 3-2-5 |
| ppl-enroute-radar-contact-lost | 8,500 ft from Durango to Cortez is close to the ground near Hesperus. Terrain is from my own knowledge, not charted here | 10,500 ft throughout | My judgement |
| ppl-enroute-radar-contact-lost | Debrief said "radar contact lost" does not end the service | It does mean no radar service. Keep code and frequency until told | PCG, Radar contact lost |
| ppl-ground-class-c-clearance | 5,500 ft on a 185 magnetic course | 4,500 ft | AIM 3-1-5 |
| ppl-airspace-class-c-arrival | Vector 210 from due north led west of the field, but the aircraft arrived from the northeast | Heading 170, vector for sequencing | Geometry |
| ppl-airspace-class-c-arrival | Jet at 3,000 called "well below" an aircraft at 2,500 | "Slightly above", 11 o'clock | Geometry |
| ppl-airspace-class-b-clearance | "Leaving Bravo airspace" while still inside it | Descended to 2,900, under the 3,000 shelf | FAA airspace data |
| ppl-airspace-class-b-denied | On approach frequency inside Centennial's Class D | 6 miles west, outside it | FAA airspace data |
| ppl-airspace-dc-sfra | Told to keep the code and call the tower 2 miles before entering the SFRA | 6 miles from Manassas, inside it | 93.339 |
| ppl-airspace-moa-status | Brief said Sevier B lay across the direct route. It stays about 12 miles away | Route goes by way of Sevier Lake, which is under the MOA | FAA airspace data |
| ppl-airspace-special-vfr-in | "Left base runway 5" for an arrival from the north | Left downwind | Geometry |
| ppl-airspace-transponder-failure | Crossed Lawrence Class D at 2,500 | 3,000 ft, above it and below the Class B | FAA airspace data |
| ppl-airspace-adiz-inbound | Old airport name and identifier | KDJT, with a debrief note. The pilot's call no longer names the airport | NBAA, July 2026 |
| ppl-enroute-handoff | Warned about 7500/7600/7700 for 4252 to 4705, where no emergency code can come up | 2657 to 7205, where turning the first digit first shows 7657 | AIM 4-1-20 |
| ppl-weather-fss-pirep | "Came and went" does not separate occasional from intermittent, and either was accepted | "About half the time", so intermittent. Limits in the tip | AIM 7-1-21 |

## Controller wording fixed

| Scenario | Was | Now | Source |
|---|---|---|---|
| extend-downwind, three-sixty, class-d-stand-by | "I will call your base" | "Tower will call your base" | 7110.65 3-9-4 example |
| ppl-pattern-extend-downwind | "Traffic is a King Air on a..." | "Traffic, King Air, 4-mile final" | 7110.65 3-9-4 example |
| ppl-pattern-lahso-decline | "Full length available, cleared to land", with the Cirrus conflict left open | Runway, then clearance; the Cirrus will hold short | 7110.65 3-10-5; FAA airport data |
| ppl-pattern-no-landing-clearance | "Sorry about that" | "Report midfield downwind" | Tone |
| ppl-ground-lost-stop-ask | Runway given last | Runway first, then route | 7110.65 3-7-2 |
| ppl-enroute-handoff | "Change of code, squawk" | "Squawk" | 7110.65 5-3-3 |
| ppl-enroute-vfr-altitudes | "Clear of traffic, altitude your discretion" | "Traffic no factor, resume appropriate VFR altitudes" | 7110.65 2-1-21, 7-9-7 |
| ppl-enroute-night-diversion | "Heading 335 direct Ames" | "Heading 335, vector to Ames" | 7110.65 5-6-2 |
| ppl-enroute-nobody-answers | "Center on 133.3" | "Center, 133.3" | 7110.65 2-1-17 |
| ppl-enroute-practice-approach | "The final approach fix" | COFFI, the published fix | FAA procedure data |
| ppl-enroute-busy-controller | "SoCal altimeter" | "Ramona altimeter" | An altimeter belongs to an airport |
| ppl-weather-fss-sigmet-broadcast | "Contact Flight Service for details" | "Available on Flight Service frequencies" | 7110.65 2-6-6 |

## Pilot calls fixed

- Radio check: "say again for (callsign)" is now "(callsign), say again".
- The model call shortened the callsign before ATC had: intersection-departure s5, line-up-wait s5, inbound-class-d s6, closed-traffic-right s5, option s5, special-vfr-out s6, transponder-failure s8. Now full. In radio-check, ground shortens it first (AIM 4-2-4).
- A short callsign was failed after ATC had used it: nobody-answers s6 and s8, weather-vectors s3. Now accepted.

## Grading fixed

- "Holding short" was critical, and explained as a readback, in calls that only report position: atis-first-taxi s8, intersection-departure s8, takeoff-canceled s1, wrong-runway-clearance s1 and s4, closed-traffic-right s1, exit-hold-short s4. AIM 4-3-10's example call does not use the words. Now standard. Hold short readbacks stay critical.
- Entry readbacks (inbound-class-d s4, lahso-decline s3) accepted "downwind" or "base" without the side. The side is now needed.
- Position reports still accept a bare "downwind" or "base", but saying the wrong side costs points and is explained.
- "Have the traffic" counted as airport in sight. "On the ramp" counted as a pattern position at Half Moon Bay. Both removed.
- Downgraded from critical: "slower" (busy-controller s5) and "advise clear" (weather-vectors s5, "wilco" accepted).
- Every wording list now has at least three entries.
- Three advisory-frequency calls cited only AIM 4-2-3. AIM 4-1-9 added.

## For whoever owns these

- Shared validator does not list KDJT (OurAirports is out of date) and NBAA is not in `sources.json`. Two warnings, no errors.
- Scenario positions moved in class-c-arrival, class-c-satellite, class-b-clearance, class-b-denied, dc-sfra, busy-controller and weather-vectors. `traffic` was not edited; look at those again.
- Any recorded audio for the changed lines needs redoing.

## For David to judge

1. Taxi routes and ramp names (Burlington K, C, G, J; Republic hot spot 1; Wiley Post A5; Executive E6 to A1) were not checked against the airport diagrams.
2. Durango to Cortez: is 10,500 the altitude you would pick? I had no terrain data.
3. "Tower will call your base" follows the order. Many controllers say "I'll call your base".
4. "Holding short" in the ready call is now optional. Would you rather insist on it?
5. A wrong pattern side in a position report loses points but does not fail the call. The grader cannot do both that and accept a bare "downwind".
6. Eugene issues the special VFR clearance on ground. Clearance delivery shares the frequency, so I left it.
7. The Palm Beach arrival avoids the new airport name. I could not confirm what pilots or controllers say on the air.
8. DuPage, "remain outside Delta airspace", then a straight-in: is the sequence natural for a busy Saturday?
9. The Roanoke low altitude alert omits the minimum altitude. The order gives it where appropriate, and I had no verified figure.
10. "Turn left when able" at Addison and Meacham is everyday wording, not the order's.
