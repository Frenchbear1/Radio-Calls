# Review: com, emergency and abnormal packs (93 scenarios)

Reviewed 26 December 2026. Every scenario read; 79 changed. All changes went through `scripts/edit-scenario.ts`; `traffic` was not touched. All six packs validate with 0 errors.

How sources were checked: FAA and eCFR pages were read through WebFetch, which returns a summary, not the raw page. Several 7110.65 pages came from copies stored 21 to 24 December, so the 24 December edition is confirmed only where noted in `sources.json`. "Judgement" below means geometry, arithmetic or airmanship, with no page behind it.

## Could mislead a pilot (fixed first)

| Scenario | What was wrong | Now | Source |
|---|---|---|---|
| emergency-ga-electrical-smoke | "Master off at once" was marked wrong. It is a sound answer, and for heavy smoke the right one. | The short call is right only for a thread of smoke. The reason says master first if smoke is heavy or the call slows you. The wrong answer is now resetting breakers. Debrief: the checklist outranks the radio. | AFH ch. 18; judgement |
| abnormal-lostcomm-unable-and-verify | After the lesson about a low altitude, ATC then cleared the aircraft to 5,500 over the foothills, with a crossing point that was not on its heading. | Direct Boise VORTAC, cross 5 miles northeast at or above 7,000, descend and maintain 5,500. | Judgement: position against the VORTAC. The real MVA was not checked. |
| emergency-ifr-jet-windshear | Go-around heading 280 pointed at the storms "to the west". | Storms are to the south. | Judgement |
| com-multi-cfi-dme-arc | "Suggest heading 270" for head-on traffic, from heading 045: a 135 degree left turn. | Suggest heading 090, a right turn. | 14 CFR 91.113(e) |
| com-special-helicopter-class-b | At or below 800 feet along the Turnpike to the basin runs past the downtown towers. | Turnpike to the river, then along the river. | Judgement |
| emergency-ga-ditching | Door advice was cited to the AIM and AFH. Neither covers doors. | Says so and points to the airplane's own checklist. Added: inflate vests only once outside. | AIM 6-3-3; vest point is judgement |
| emergency-ga-pilot-incapacitated | Mayday was compulsory although the tip says plain words work. A passenger who read "35" off the compass was marked wrong. | A cry for help counts. "35" and "350" both pass. | Judgement |
| emergency-ifr-jet-low-altitude-alert | Failed a pilot who climbed and said so but left out the altimeter setting. | Altimeter readback is standard, climbing stays critical. Frequency 119.6 is now 126.9 (inside 15 miles). | AIM 5-5-7; FAA frequency data |

## Technical errors

| Scenario | What was wrong | Now | Source |
|---|---|---|---|
| emergency-ifr-jet-hydraulic | 737 system A loss described as a flapless landing. | Manual gear extension, no ground spoilers, no normal nosewheel steering. | A 737 training site, not a Boeing manual |
| emergency-ifr-jet-minimum-fuel | "Land legally": the reserve is a planning rule. The numbers also had the reserve already used when minimum fuel was called. | "Land with your reserve". 55 minutes left, EFC 1600. | AIM 5-5-15; arithmetic |
| emergency-ifr-jet-medical-divert | FL360 eastbound. The descent to 11,000 was never given. | FL370. The situation says Center cleared you to 11,000. | Judgement |
| com-operations-medevac-priority | IFR at 7,000 westbound. | 8,000. | Judgement |
| com-multi-cfi-engine-failure | IFR at 8,000 eastbound. | 9,000. | Judgement |
| com-operations-charter-release | A Part 135 crew called company about a car while climbing through 9,500 feet. | Level at 10,000. Debrief explains the sterile cockpit. | 14 CFR 135.100 |
| com-operations-high-altitude-wake | Wind "from the northwest" and "from your right" on a southeast heading. | Contradiction removed. | AIM 7-4-4 |
| emergency-ifr-jet-partial-power-imc | The only alternative offered was a field in the open. Raleigh Exec, 9 miles behind, was ignored. "Minimum safe altitude" was the wrong term. | Controller offers Raleigh Exec. The question compares the two fairly. "Minimum vectoring altitude". | 7110.65 10-2-15; airport data |
| com-special-bahamas-dvfr | The aircraft would have reached the ADIZ before the time it reported, under the 15 minute minimum. | 25 miles east at 1431, start positions moved. | AIM 5-6-4 |
| abnormal-lostcomm-wrong-airport | Route passes about 3 miles from Lambert with no Class B clearance mentioned. Creve Coeur was on the wrong side of the nose. | Brief says approach cleared you through. "Slightly left". | Judgement |
| com-special-balloon-encounter | Tower frequency for the wrong arrival sector. | 120.2. | FAA frequency data |
| com-special-cap-search | 32 DME did not match the aircraft's position. | 28 DME. "90 minutes" and "an hour and a half" are accepted. | Judgement |
| com-special-canada-crossing | Run-up at Victoria drawn at 2,000 feet in flight. | On the ground at Victoria. | Airport data |
| emergency-ifr-jet-smoke-jet | "6 miles from the runway" was drawn at about 8. | Moved. | Judgement |
| emergency-ga-relay-guard | Summary had the ELT before the Mayday. | Order corrected. | Judgement |
| com-operations-slot-and-fbo | FBO frequency could not be confirmed. | Labelled as made up. | Not verifiable |

## Controller phraseology

| Scenario | Was | Now | Source |
|---|---|---|---|
| emergency-ga-gear-flyby | "Gear appears down on both mains and the nose"; "fly over the runway at or above"; no instruction to rejoin | "Landing gear appears down and in place"; "cleared low approach at or above 1,000"; "make left traffic" | 7110.65 3-1-10, 3-10-10 |
| com-special-helicopter-class-b | "Hold outside Bravo airspace" | "Remain outside Bravo airspace" | 7110.65 7-9-2 |
| com-special-helicopter-svfr | "Expect clearance in 5 minutes" | "Expect 5 minutes delay" | 7110.65 7-5-2 |
| com-operations-banner-tow | "Make left closed traffic" | "Left closed traffic approved" | 7110.65 3-10-11 |
| com-multi-cfi-poweroff-180, com-multi-cfi-checkride-calls | "Short approach approved" | "Make short approach" | 7110.65 3-8-1 |
| com-special-military-ppr | "Hold position and follow the truck" | Hold for the truck, then follow it | Judgement |
| emergency-ga-electrical-smoke | Approach "approved" any runway | "Any runway is available" | Judgement |
| emergency-ga-nontowered-guard | "Aircraft calling Mayday" after the callsign was given | Uses the callsign | Judgement |
| emergency-ga-engine-fire-field | "Radar contact" to an aircraft already on flight following | "I show you 15 miles west" | Judgement |

## Model pilot calls

- emergency-ga-blocked-runway: told another aircraft to go around, against its own tip. It now says the runway is blocked.
- abnormal-lostcomm-intercept: "descend to 3,000" is now "descend and maintain 3,000".

## Grading

- Mayday and Pan-pan: 19 steps failed anyone who said it once, or said "declaring an emergency". The AIM says "preferably" three times. One Mayday or a declaration now passes; saying it three times is a small extra (standard in the two scenarios that teach the format). Source: AIM 6-3-1.
- Fuel quantity is standard, not critical, except where fuel is the emergency. Round figures are also accepted in hours. Minutes are still taught as the preferred form. Source: AIM 6-3-2, P/CG.
- No longer critical: terrain as a reason (unable-and-verify), source of a laser, vectors (smoke-jet), paramedics (medical-divert), distance in an ELT report (relay-guard), number of balloons.
- Now critical: canceling the emergency after icing.
- "Request" and "on the go" no longer count as deviating around balloons.
- 174 wording lists changed, nearly all widened. Place names, single directions and required phrases such as "minimum fuel" were left narrow on purpose.
- 42 natural and deliberately wrong calls were tried on the finished scenarios and all graded as intended. The matcher still reads words straight after "unable" as negated when there is no pause, so "unable that is below the mountains" loses credit for the reason but passes.

## Citations that did not support the point

- Wake offset: AIM 7-4-9 changed to 7-4-4.
- Twin engine failure: AFH ch. 18 (single-engine) changed to ch. 13.
- Vacuum failure: AFH ch. 18 has no such section. Now AIM 5-4-11 and 14 CFR 91.187.
- Stuck throttle: AFH ch. 18 does not cover it. Now 14 CFR 91.3, and the debrief says there is no FAA procedure.
- Position calls at nontowered fields: AC 90-66C 10.3 changed to 9.8 in seaplane-lake-union, glider-tow and nontowered-engine-out.
- Staying with the aircraft for customs: 19 CFR 122.31 changed to 122.36.
- Carbon monoxide: "even if you feel better" was not in AIM 8-1-4. Reworded.

## Checked line by line, no change needed

Light gun meanings and acknowledgements (AIM 4-3-13, 4-2-13; 7110.65 3-2-1). 91.185 route, altitude and clearance limit logic in all three scenarios. Intercept signals, 121.5 and 7700 (AIM 5-6-13, 5-6-14). Codes 7500, 7600, 7700. Minimum fuel against emergency fuel.

## Not verified

- Not re-opened: 14 CFR 91.3, AFH ch. 9, the second New York course text, the NWCG card, P/CG letters A, C and U. The NWCG page came back as a summary about drones and did not confirm speeds.
- Real MVAs, helicopter route altitudes, and whether an ILS 31 at Nashville or an aerobatic box at Borrego is current.
- Recorded audio: 17 changed controller lines need new recordings, and 14 model pilot calls if those are voiced.

## For David to judge

1. Electrical smoke: is one short call before master off right to teach at all, or should it be master off, always?
2. 737 system A failure: check the effects against the QRH.
3. VFR into cloud: the controller climbs the pilot 500 feet, then turns him in cloud. 7110.65 10-2-9 prefers turns made in clear air. Kept because the clear air is to the northwest.
4. One "Mayday" now passes. Too lenient outside the two format scenarios?
5. Partial power: 14 miles ahead to RDU or 9 miles behind to Raleigh Exec?
6. Stuck throttle: stopping the engine overhead at 3,500 feet, about 2,700 above the ground.
7. Ditching: wedging doors open is common teaching, but check it against the 172N handbook.
8. Icing in an unprotected Bonanza: should the first call already be a declaration?
9. Vacuum failure in cloud: Pan-pan, or Mayday?
10. Boise: is 7,000 feet, 5 miles northeast of the VORTAC, believable to someone who flies there?
