/**
 * Who else is flying in each scenario, and where they are when each step begins. Judged by hand from the words;
 * positions are worked out from the runway, the clock or the field by lib.ts. Run `npx tsx scripts/traffic/place.ts`.
 */
import { at, base, clear, clock, crosswind, downwind, final, from, holdShort, roll, upwind, type Plan } from './lib.ts'

const c172 = (callsign: string, p: Omit<Plan, 'callsign' | 'type' | 'icon'>): Plan => ({ callsign, type: 'Cessna 172', icon: 'single', ...p })
const ac = (callsign: string, type: string, icon: Plan['icon'], p: Omit<Plan, 'callsign' | 'type' | 'icon'>): Plan => ({ callsign, type, icon, ...p })

export const PLANS: Record<string, Plan[]> = {
  /* ---- abnormal, lost comm ---- */
  'abnormal-lostcomm-runway-incursion': [ac('Citation 62R', 'Cessna Citation CJ3', 'jet', { runway: '23', turns: 'left', then: 'depart', at: { s1: final(2), s3: final(1.1), s5: upwind(1.6, 1000) } })],
  'abnormal-lostcomm-similar-callsign': [c172('Skyhawk 783VT', { then: 'enroute', speaks: ['s3'], at: { s1: clock(7, 5, 4500, 90) } })],
  'abnormal-lostcomm-intercept': [ac('Interceptor', 'F-16', 'jet', { then: 'enroute', speaks: ['s4'], at: { s1: clock(11, 0.35, 4500, 335, 'cruise', 170), s2: clock(11, 0.4, 4500, 300, 'cruise', 170), s4: clock(11, 0.4, 4500, 300, 'cruise', 170), s6: clock(9.5, 1.2, 4800, 60, 'climb', 280) } })],

  /* ---- airline ---- */
  'atp-flight-class-a-checkin': [ac('Delta 1482', 'Boeing 737', 'jet', { then: 'enroute', speaks: ['s5'], at: { s5: clock(1, 22, 37000, 82, 'cruise', 460) } })],
  'atp-flight-rvsm-mountain-wave': [ac('United 2084', 'Boeing 757', 'jet', { then: 'enroute', at: { s2: clock(12, 15, 37000, 75, 'cruise', 460) } })],
  'atp-flight-prm-breakout': [ac('Delta 906', 'Boeing 737', 'jet', { runway: '27L', then: 'land', at: { s1: clock(2.8, 0.75, 4500, 275, 'final', 170), s4: clock(3, 0.45, 3500, 262, 'final', 160), s6: from(100, 5.4, 2900, 275, 'final', 150) } })],
  'atp-flight-tcas-ra': [ac('American 1377', 'Airbus A320', 'jet', { then: 'enroute', at: { s1: clock(12, 7, 33000, 270, 'cruise', 450), s2: clock(12, 3, 33000, 270, 'cruise', 450) } })],
  'atp-flight-unstable-go-around': [ac('SkyWest 3417', 'Embraer 175', 'jet', { runway: '26', then: 'depart', at: { s1: holdShort(), s3: roll(0.03, 20), s4: upwind(1.6, 350) } })],
  'atp-flight-lahso-decline': [ac('JetBlue 718', 'Boeing 737', 'jet', { runway: '22L', then: 'land', at: { s1: final(2.2), s4: roll(0.5, 60) } })],
  'atp-oceanic-weather-deviation-contingency': [ac('Speedbird 218', 'Boeing 777', 'heavy', { then: 'enroute', speaks: ['s6'], at: { s6: clock(4, 28, 37000, 100, 'cruise', 485) } })],
  'atp-oceanic-icao-departure-edinburgh': [ac('Airbus A320', 'Airbus A320', 'jet', { runway: '24', then: 'taxi-clear', at: { s6: final(1.2), s7: roll(0.3, 80), s8: roll(0.7, 30), s9: clear(0.85) } })],
  'atp-surface-pushback-interphone': [ac('Delta 2206', 'Airbus A220', 'jet', { then: 'taxi-clear', at: { s2: clock(2.4, 0.12, 1010, 180, 'taxi', 8), s5: clock(3, 0.09, 1010, 180, 'ramp') } })],
  'atp-surface-taxi-hub-crossing': [ac('Alaska 1140', 'Boeing 737', 'jet', { runway: '16L', then: 'depart', speaks: ['s4'], at: { s4: roll(0.03), s6: upwind(4, 1700) } })],
  'atp-surface-intersection-wake-luaw': [
    ac('Emirates 226', 'Boeing 777', 'heavy', { runway: '26L', then: 'depart', at: { s1: roll(0.02), s3: upwind(4.2, 1700) } }),
    ac('Delta 1907', 'Boeing 737', 'jet', { runway: '26R', then: 'land', at: { s6: final(4) } })],
  'atp-surface-tarmac-delay-return': [ac('JetBlue 1723', 'Airbus A320', 'jet', { then: 'taxi-clear', at: { s1: clock(12, 0.06, 12, 121, 'taxi'), s6: clock(12, 0.35, 12, 121, 'taxi') } })],

  /* ---- multi-engine and instructor ---- */
  'com-multi-cfi-maneuvers-block': [ac('Bonanza 34L', 'Beechcraft Bonanza', 'single', { then: 'enroute', at: { s6: clock(2, 3, 4500, 180) } })],
  'com-multi-cfi-poweroff-180': [
    ac('King Air 52B', 'Beechcraft King Air', 'twin', { runway: '28L', then: 'taxi-clear', at: { s2: final(3), s4: clear(0.8) } }),
    ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '28L', then: 'land', at: { s8: final(4) } })],
  'com-multi-cfi-single-engine-ils': [ac('Gulfstream 41QT', 'Gulfstream G450', 'jet', { runway: '9', then: 'depart', at: { s8: roll(0.04), s10: upwind(6, 3000) } })],
  'com-multi-cfi-bad-readback': [ac('Dash 8', 'Dash 8', 'twin', { then: 'enroute', at: { s1: clock(1, 4, 3500, 270), s5: clock(3.7, 3, 3500, 270) } })],
  'com-multi-cfi-dme-arc': [c172('Cessna', { then: 'enroute', at: { s6: clock(12, 3, 2400, 225) } })],
  'com-multi-cfi-checkride-calls': [ac('Horizon 2350', 'Embraer 175', 'jet', { runway: '32', then: 'land', at: { s2: final(5), s4: final(3) } })],
  'com-multi-cfi-nontowered-engine-out': [c172('Skyhawk 61K', { runway: '30', then: 'hold-short', speaks: ['s2', 's5'], at: { s2: final(3), s4: final(2.2), s5: roll(0.35) } })],

  /* ---- commercial operations ---- */
  'com-operations-survey-class-c': [ac('Southwest 2216', 'Boeing 737', 'jet', { runway: '5', then: 'land', at: { s6: clock(6, 4, 4500, 75, 'descent', 200), s8: final(3) } })],
  'com-operations-pipeline-patrol': [ac('Bonanza 23K', 'Beechcraft Bonanza', 'single', { runway: '1', then: 'land', speaks: ['s2', 's5'], at: { s2: final(4), s4: final(2.6), s5: final(0.6) } })],
  'com-operations-hudson-tour': [
    ac('Helicopter', 'Helicopter', 'heli', { then: 'enroute', speaks: ['s3'], at: { s3: at(40.765, -74.0035, 900, 40, 'cruise', 90), s5: at(40.82, -73.963, 900, 40, 'cruise', 90) } }),
    ac('Cherokee', 'Piper Cherokee', 'single', { then: 'enroute', speaks: ['s4'], at: { s4: at(40.69, -74.034, 1100, 28, 'cruise', 100), s5: at(40.75, -74.0125, 1100, 40, 'cruise', 100), s7: at(40.9, -73.918, 1100, 30, 'cruise', 100) } })],
  'com-operations-banner-tow': [ac('Cherokee 18H', 'Piper Cherokee', 'single', { runway: '28L', turns: 'left', then: 'taxi-clear', at: { s2: base(0.7), s3: final(0.7), s4: clear() } })],
  'com-operations-glider-tow': [
    ac('Glider', 'Schweizer 2-33', 'glider', { turns: 'right', then: 'orbit', at: { s4: clock(6.5, 0.5, 8300, 270) } }),
    c172('Skyhawk 52B', { runway: '26', turns: 'right', then: 'land', speaks: ['s5'], at: { s5: downwind(0.35) } })],
  'com-operations-jump-run': [c172('Cessna', { then: 'enroute', at: { s3: from(360, 3, 4500, 180), s6: from(360, 1, 4500, 180), s9: from(180, 9, 4500, 180) } })],
  'com-operations-ag-aircraft': [ac('Citation 5TX', 'Cessna Citation', 'jet', { runway: '36', then: 'land', speaks: ['s2', 's5'], at: { s2: final(6), s4: final(5), s6: final(0.4) } })],
  'com-operations-medevac-priority': [c172('Skyhawk 52B', { then: 'enroute', at: { s4: from(80, 7, 2500, 180) } })],
  'com-operations-high-altitude-wake': [ac('United 2084 Heavy', 'Boeing 777', 'heavy', { then: 'enroute', at: { s2: clock(12, 9, 29000, 135, 'climb', 440), s6: clock(12, 14, 36000, 135, 'climb', 470) } })],
  'com-operations-noise-abatement': [ac('Citation 40F', 'Cessna Citation', 'jet', { runway: '16R', then: 'depart', at: { s5: roll(0.02, 10), s8: upwind(0.95, 350) } })],
  'com-operations-formation-flight': [
    ac('RV 4TW', "Van's RV-8", 'single', { runway: '22L', turns: 'left', then: 'land', speaks: ['s8'], at: { s5: clock(6, 0.3, 2700, 50, 'pattern', 100), s6: clock(6, 1, 2700, 50, 'pattern', 100) } }),
    ac('Cherokee 18H', 'Piper Cherokee', 'single', { runway: '22L', then: 'land', at: { s6: final(1) } })],
  'com-operations-aerobatic-box': [ac('Mooney 71R', 'Mooney M20J', 'single', { runway: '8', turns: 'right', then: 'pattern', speaks: ['s3', 's6'], at: { s3: from(360, 7, 4000, 180), s6: from(15, 5, 4000, 155), s7: from(75, 2.6, 3000, 185, 'descent', 120) } })],
  'com-operations-external-load': [ac('Cherokee 08W', 'Piper Cherokee', 'single', { runway: '19', turns: 'left', then: 'land', speaks: ['s3'], at: { s3: from(270, 3, 2000, 90), s6: downwind(0.4) } })],

  /* ---- special operations ---- */
  'com-special-helicopter-taxi': [
    ac('Cessna', 'Cessna 172', 'single', { runway: '29R', then: 'hold-short', at: { s3: holdShort(0.06, 0.06, 1) } }),
    c172('Cessna 52B', { runway: '29R', turns: 'right', then: 'pattern', at: { s6: downwind(0.9) } })],
  'com-special-helicopter-class-b': [ac('Delta 906', 'Boeing 737', 'jet', { runway: '27', then: 'enroute', at: { s3: roll(0.03), s5: clock(1, 3, 4000, 270, 'climb', 210) } })],
  'com-special-seaplane-lake-union': [ac('Kenmore 316', 'de Havilland Beaver', 'single', { then: 'enroute', speaks: ['s2'], at: { s2: at(47.6285, -122.3365, 16, 340, 'taxi', 6), s4: at(47.634, -122.3385, 16, 345, 'runway', 25), s5: at(47.69, -122.375, 900, 330, 'climb', 85) } })],
  'com-special-drone-sighting': [ac('Cherokee 08W', 'Piper Cherokee', 'single', { runway: '1', turns: 'left', then: 'land', speaks: ['s6'], at: { s5: clock(6, 2.2, 1000, 315, 'final', 75), s6: clock(6, 2, 1000, 300, 'pattern', 80), s7: final(2) } })],
  'com-special-airventure-arrival': [ac('Red low-wing', "Van's RV-7", 'single', { runway: '27', then: 'land', at: { s2: clock(6, 0.5, 1800, 45, 'cruise', 90), s4: clock(6, 0.5, 1800, 45, 'cruise', 90), s8: clock(6, 1.2, 1800, 350, 'pattern', 85) } })],
  'com-special-military-ppr': [ac('Reach 214', 'Boeing C-17', 'heavy', { runway: '23R', then: 'land', at: { s7: final(10), s8: final(8) } })],
  'com-special-helicopter-svfr': [
    c172('Skyhawk 52B', { then: 'orbit', at: { s2: from(70, 8, 1800, 160) } }),
    ac('Horizon 2350', 'Embraer 175', 'jet', { runway: '32', then: 'taxi-clear', at: { s4: final(6), s6: clear(0.9) } })],
  'com-special-backcountry-ctaf': [ac('Maule 4LP', 'Maule M-7', 'single', { runway: '35', then: 'hold-short', speaks: ['s3', 's6'], at: { s3: holdShort(0.12, 0.06, 1), s6: holdShort(0.02, 0.05, 1) } })],
  'com-special-cap-search': [ac('Medevac 21K', 'Airbus H135', 'heli', { then: 'enroute', speaks: ['s8'], at: { s8: clock(7.33, 6, 4000, 180, 'cruise', 120) } })],
  'com-special-fire-tfr-airport': [
    ac('Tanker 41', 'BAe 146', 'jet', { then: 'orbit', turns: 'left', at: { s3: from(185, 6, 5500, 90, 'cruise', 160) } }),
    ac('Tanker 62', 'BAe 146', 'jet', { then: 'orbit', turns: 'left', at: { s3: from(170, 8, 6500, 270, 'cruise', 160) } }),
    ac('Helicopter 5HX', 'Bell 205', 'heli', { then: 'orbit', turns: 'left', at: { s3: from(200, 4.5, 4000, 120, 'cruise', 80) } })],
  'com-special-fire-traffic-area': [
    ac('Air Attack', 'Turbo Commander', 'twin', { then: 'orbit', turns: 'right', speaks: ['s3', 's6'], at: { s2: clock(12, 12, 9500, 90, 'cruise', 160) } }),
    ac('Lead 64', 'Beechcraft King Air', 'twin', { then: 'orbit', turns: 'left', at: { s2: clock(12.2, 13, 6000, 230, 'cruise', 150) } }),
    ac('Helicopter 5HX', 'Bell 205', 'heli', { then: 'orbit', turns: 'left', at: { s3: clock(12.4, 8.5, 4500, 220, 'cruise', 80) } })],

  /* ---- emergencies ---- */
  'emergency-ga-blocked-runway': [ac('Skylane 52B', 'Cessna 182', 'single', { runway: '5', turns: 'left', then: 'enroute', speaks: ['s1', 's3'], at: { s1: final(3), s3: final(1.2), s4: from(100, 0.9, 900, 50, 'climb', 78), s5: from(40, 0.9, 1020, 310, 'pattern', 85) } })],
  'emergency-ga-nontowered-guard': [ac('Skylane 52B', 'Cessna 182', 'single', { runway: '23', turns: 'left', then: 'depart', speaks: ['s1', 's7'], at: { s1: downwind(0.4), s6: final(0.8), s7: upwind(0.5, 400, 0.15) } })],
  'emergency-ifr-jet-icing': [ac('Baron 24P', 'Beechcraft Baron', 'twin', { then: 'enroute', at: { s2: clock(3, 2, 6000, 310) } })],
  'emergency-ifr-jet-smoke-jet': [ac('Delta 1482', 'Boeing 737', 'jet', { then: 'orbit', speaks: ['s4'], at: { s4: from(330, 28, 11000, 150, 'hold', 230) } })],

  /* ---- instrument ---- */
  'ifr-approach-through-the-localizer': [
    ac('Delta 1482', 'Boeing 737', 'jet', { runway: '10', then: 'land', at: { s3: final(4.5) } }),
    ac('Citation 5TX', 'Cessna Citation', 'jet', { then: 'enroute', at: { s3: from(220, 14, 5500, 40, 'descent', 210) } }),
    c172('Skyhawk 52B', { then: 'enroute', at: { s3: from(360, 6, 2500, 340) } })],
  'ifr-approach-visual-follow-traffic': [ac('Southwest 2216', 'Boeing 737', 'jet', { runway: '10', then: 'land', at: { s1: final(5.9, 160), s3: final(5.1, 150), s5: final(4.6), s7: final(1.6) } })],
  'ifr-approach-rnav-straight-in': [ac('SkyWest 3417', 'CRJ 700', 'jet', { runway: '10', then: 'land', at: { s6: final(3), s7: final(0.8) } })],
  'ifr-approach-cancel-in-the-air': [c172('Cessna 52B', { runway: '20', turns: 'left', then: 'land', speaks: ['s4', 's6'], at: { s4: downwind(0.5), s6: downwind(-0.9), s7: downwind(-1.6, 1) } })],
  'ifr-approach-prm-breakout': [ac('Delta 906', 'Boeing 737', 'jet', { runway: '27L', then: 'land', at: { s1: clock(2.8, 0.75, 4000, 275, 'final', 170), s6: clock(3, 0.45, 3250, 262, 'final', 160), s7: from(101, 5.6, 2800, 275, 'final', 150) } })],
  'ifr-arrival-unable-speed': [ac('Southwest 2216', 'Boeing 737', 'jet', { runway: '10', then: 'land', at: { s1: clock(6, 6, 2600, 97, 'approach', 170), s6: final(8, 160) } })],
  'ifr-clearance-readback-mismatch': [ac('Skylane 471RB', 'Cessna 182', 'single', { then: 'hold-short', speaks: ['s7'], at: { s1: clock(2, 0.08, 21, 140, 'ramp') } })],
  'ifr-departure-expedite-speed-direct': [ac('Seneca 44T', 'Piper Seneca', 'twin', { then: 'enroute', at: { s6: clock(12, 6, 7500, 160, 'climb', 150), s8: clock(1.5, 9, 7800, 175, 'cruise', 165) } })],
  'ifr-enroute-center-check-in': [ac('Southwest 2216', 'Boeing 737', 'jet', { then: 'enroute', at: { s8: clock(11, 8, 11500, 270, 'descent', 290) } })],
  'ifr-enroute-altitude-change-pirep': [ac('Bonanza 12W', 'Beechcraft Bonanza', 'single', { then: 'enroute', speaks: ['s1'], at: { s1: clock(12, 20, 9000, 80, 'cruise', 165) } })],
  'ifr-enroute-discretion-and-crossing': [ac('Saratoga 71V', 'Piper Saratoga', 'single', { then: 'enroute', at: { s7: clock(12, 1.8, 4000, 20, 'cruise', 145) } })],
  'ifr-enroute-icing-escape': [ac('Pilatus 80N', 'Pilatus PC-12', 'single', { then: 'enroute', at: { s2: clock(12, 18, 10000, 268, 'cruise', 220), s5: clock(2, 7, 10000, 225, 'cruise', 220) } })],
  'ifr-missed-go-around-from-tower': [ac('SkyWest 3417', 'CRJ 700', 'jet', { runway: '19L', then: 'taxi-clear', at: { s1: roll(0.5, 40), s2: roll(0.62, 20) } })],

  /* ---- airspace ---- */
  'ppl-airspace-class-d-arrival': [
    c172('Cessna 52B', { runway: '19', then: 'hold-short', speaks: ['s5'], at: { s5: holdShort() } }),
    ac('Bonanza 23K', 'Beechcraft Bonanza', 'single', { runway: '19', then: 'taxi-clear', at: { s5: final(1.5), s6: final(0.5), s7: clear() } })],
  'ppl-airspace-class-d-transition': [
    c172('Skyhawk 9LS', { runway: '31L', turns: 'left', then: 'land', speaks: ['s4'], at: { s4: base(0.9) } }),
    ac('Skylane 61D', 'Cessna 182', 'single', { then: 'enroute', at: { s5: clock(12, 3, 2500, 165), s7: clock(9.6, 0.5, 2500, 165) } })],
  'ppl-airspace-class-c-arrival': [ac('SkyWest 3417', 'CRJ 700', 'jet', { then: 'enroute', at: { s7: clock(11, 4, 3000, 90, 'cruise', 210) } })],
  'ppl-airspace-class-b-denied': [ac('United 1184', 'Boeing 737', 'jet', { then: 'enroute', at: { s2: clock(1, 13, 10500, 170, 'descent', 250) } })],
  'ppl-airspace-hudson-exclusion': [
    ac('Helicopter 4RT', 'Helicopter', 'heli', { then: 'enroute', speaks: ['s2', 's6'], at: { s2: at(40.765, -74.0035, 700, 40, 'cruise', 80), s6: at(40.849, -73.9495, 700, 30, 'cruise', 80) } }),
    ac('Piper', 'Piper Archer', 'single', { then: 'enroute', speaks: ['s4'], at: { s4: at(40.848, -73.9495, 1200, 30, 'cruise', 100), s5: clock(6.6, 0.8, 1200, 30, 'cruise', 100) } })],
  'ppl-airspace-trsa': [
    ac('Dash 8', 'Dash 8', 'twin', { runway: '6', then: 'land', at: { s4: final(8.6, 140) } }),
    ac('VFR traffic', 'Type unknown', 'single', { then: 'enroute', at: { s8: clock(10, 8, 4500, 270) } })],
  'ppl-airspace-special-vfr-in': [ac('Cirrus 82Q', 'Cirrus SR22', 'single', { runway: '5', then: 'taxi-clear', at: { s6: final(5), s8: clear() } })],
  'ppl-airspace-moa-status': [
    ac('Viper 1', 'F-16', 'jet', { turns: 'left', then: 'orbit', at: { s6: clock(10.5, 20, 8500, 90, 'cruise', 380) } }),
    ac('Viper 2', 'F-16', 'jet', { turns: 'left', then: 'orbit', at: { s6: clock(10.4, 21.5, 8000, 90, 'cruise', 380) } })],

  /* ---- en route ---- */
  'ppl-enroute-traffic-calls': [
    ac('VFR traffic', 'Type unknown', 'single', { then: 'enroute', at: { s1: clock(2, 5, 4300, 180), s3: clock(1, 2, 4400, 180), s6: clock(7.5, 1.6, 4400, 180) } }),
    c172('Cessna', { then: 'enroute', at: { s9: clock(11, 4, 5500, 90) } })],
  'ppl-enroute-vfr-altitudes': [ac('Citation 40F', 'Cessna Citation', 'jet', { then: 'enroute', at: { s2: clock(7, 1.5, 4500, 325, 'climb', 200), s4: clock(9.5, 8, 9000, 300, 'climb', 260) } })],
  'ppl-enroute-busy-controller': [ac('Baron 24P', 'Beechcraft Baron', 'twin', { then: 'enroute', at: { s4: clock(1, 4, 3500, 360) } })],
  'ppl-enroute-cancel-following': [ac('Gulfstream 41QT', 'Gulfstream G450', 'jet', { then: 'enroute', at: { s1: clock(2, 14, 6000, 60, 'descent', 250) } })],
  'ppl-enroute-safety-alert': [ac('VFR traffic', 'Type unknown', 'single', { then: 'enroute', at: { s6: clock(12, 1, 5500, 240), s7: clock(6, 0.8, 5500, 240) } })],
  'ppl-enroute-weather-vectors': [ac('King Air 52B', 'Beechcraft King Air', 'twin', { then: 'enroute', at: { s4: clock(2, 9, 6000, 180), s5: clock(3, 6.5, 6000, 180) } })],

  /* ---- on the ground ---- */
  'ppl-ground-radio-check': [ac('Cherokee 4417J', 'Piper Cherokee', 'single', { then: 'taxi-clear', speaks: ['s3'], at: { s1: clock(2, 0.06, 13, 90, 'ramp'), s5: clock(2.6, 0.12, 13, 90, 'taxi', 0) } })],
  'ppl-ground-hold-short': [ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '1', then: 'taxi-clear', speaks: ['s4'], at: { s4: final(0.8), s5: roll(0.6, 40), s6: clear(0.93) } })],
  'ppl-ground-line-up-wait': [
    ac('King Air 52B', 'Beechcraft King Air', 'twin', { runway: '26L', then: 'land', at: { s1: final(5), s3: final(3.4), s4: final(2) } }),
    ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '26L', then: 'depart', at: { s1: upwind(2, 850) } })],
  'ppl-ground-exit-hold-short': [ac('Learjet 45XL', 'Learjet 45', 'jet', { runway: '17L', then: 'taxi-clear', at: { s5: final(1), s7: clear(0.93) } })],

  /* ---- no tower ---- */
  'ppl-nontowered-first-arrival': [c172('Cessna 52B', { runway: '28', turns: 'left', then: 'pattern', speaks: ['s4'], at: { s4: downwind(0.9), s5: downwind(-0.4), s6: final(0.2), s7: upwind(1.2, 350) } })],
  'ppl-nontowered-departure': [
    ac('Bonanza 9BD', 'Beechcraft Bonanza', 'single', { runway: '24', then: 'taxi-clear', speaks: ['s2'], at: { s2: final(3), s4: clear() } }),
    c172('Cessna 52B', { runway: '24', turns: 'left', then: 'pattern', speaks: ['s6'], at: { s6: from(270, 12, 2500, 90), s7: from(271, 10, 2500, 90) } })],
  'ppl-nontowered-midfield-crossover': [
    c172('Cessna 30P', { runway: '24', turns: 'left', then: 'taxi-clear', at: { s2: base(0.5), s4: clear() } }),
    ac('Cherokee 17J', 'Piper Cherokee', 'single', { runway: '24', turns: 'left', then: 'land', speaks: ['s5'], at: { s2: downwind(0.7), s5: downwind(1.4), s6: downwind(0.45) } })],
  'ppl-nontowered-straight-in-conflict': [ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '24', then: 'land', speaks: ['s2', 's5'], at: { s2: final(4), s5: final(2), s7: final(0.05) } })],
  'ppl-nontowered-intersecting-runways': [c172('Cessna 52B', { runway: '31', then: 'hold-short', speaks: ['s2', 's5'], at: { s2: c => ({ ...roll(0.3, 10)(c), hdg: 130 }), s5: roll(0.03) } })],
  'ppl-nontowered-shared-frequency': [c172('Cessna 52B', { turns: 'left', then: 'land', runway: '14', field: 'KDYT', speaks: ['s2', 's5'], at: { s2: base(0.8), s5: base(0.4) } })],
  'ppl-nontowered-nordo': [
    ac('Yellow Champ', 'Aeronca Champ', 'single', { runway: '27', turns: 'left', then: 'taxi-clear', at: { s1: downwind(0.75, 0.9), s4: downwind(-0.1, 0.9), s5: base(0.5), s6: roll(0.3, 15) } }),
    ac('Bonanza 9BD', 'Beechcraft Bonanza', 'single', { then: 'enroute', speaks: ['s3'], at: { s3: from(90, 6, 2500, 270, 'cruise', 120), s6: from(115, 4.5, 2400, 200, 'cruise', 110) } })],
  'ppl-nontowered-practice-approach': [ac('Seminole 4DU', 'Piper Seminole', 'twin', { runway: '3', then: 'depart', speaks: ['s1', 's4', 's7'], at: { s1: final(5.6, 100), s4: final(5, 100), s6: final(3.6, 100), s7: final(3, 100), s8: final(0.5, 100) } })],
  'ppl-nontowered-jump-plane': [ac('Twin Otter 26Z', 'Twin Otter', 'twin', { runway: '30', turns: 'left', then: 'pattern', speaks: ['s1', 's4', 's7'], at: { s1: from(120, 4, 13500, 300, 'cruise', 90), s4: from(120, 0.3, 13500, 300, 'cruise', 90), s7: from(90, 4, 6000, 180, 'descent', 140), s8: from(110, 4.5, 3000, 290, 'descent', 140) } })],
  'ppl-nontowered-wrong-airport-name': [c172('Cessna 52B', { runway: '15', turns: 'left', then: 'land', speaks: ['s4'], at: { s4: clock(5, 1.6, 1120, 290, 'pattern', 85), s5: downwind(0.4), s6: downwind(-0.5) } })],
  'ppl-nontowered-unicom-advisory': [
    ac('Glider 7SR', 'Schweizer 2-33', 'glider', { runway: '34', turns: 'right', then: 'land', speaks: ['s5'], at: { s5: base(0.7), s7: final(0.35) } }),
    ac('Glider', 'Glider', 'glider', { turns: 'left', then: 'orbit', at: { s2: from(110, 6, 9500, 340) } }),
    ac('Tow plane', 'Piper Pawnee', 'single', { turns: 'left', then: 'orbit', at: { s2: from(130, 5, 8000, 60, 'cruise', 70) } })],
  'ppl-nontowered-departing-toward-weather': [ac('Bonanza 9BD', 'Beechcraft Bonanza', 'single', { runway: '30', then: 'hold-short', speaks: ['s6'], at: { s6: holdShort(0.35, 0.08), s7: holdShort(0.02) } })],

  /* ---- pattern ---- */
  'ppl-pattern-inbound-class-d': [c172('Cessna 52B', { runway: '1', turns: 'left', then: 'land', at: { s5: final(2.2), s6: final(0.9), s7: final(0.4), s8: final(0.05) } })],
  'ppl-pattern-extend-downwind': [ac('King Air 52B', 'Beechcraft King Air', 'twin', { runway: '17', then: 'taxi-clear', at: { s1: final(4), s3: final(0.9), s5: roll(0.45, 40), s6: roll(0.6, 20) } })],
  'ppl-pattern-number-two-traffic': [ac('Cherokee 18H', 'Piper Cherokee', 'single', { runway: '16', then: 'land', at: { s1: final(1.4), s4: final(0.6), s5: final(0.25), s6: final(0.05), s7: clear() } })],
  'ppl-pattern-short-approach': [
    ac('Bonanza 9BD', 'Beechcraft Bonanza', 'single', { runway: '31', then: 'taxi-clear', at: { s1: final(3), s3: final(2.2), s4: clear(0.93) } }),
    ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '31', then: 'land', at: { s7: final(2) } })],
  'ppl-pattern-option': [ac('Citation 40F', 'Cessna Citation', 'jet', { runway: '18L', then: 'land', at: { s6: final(5) } })],
  'ppl-pattern-go-around-similar-callsign': [c172('Skyhawk 738BT', { runway: '26L', turns: 'left', then: 'pattern', speaks: ['s5'], at: { s1: base(0.6), s3: final(0.35), s5: upwind(0.15, 200), s6: upwind(0.9, 500), s8: crosswind(0.35) } })],
  'ppl-pattern-change-runway': [ac('Citation 40F', 'Cessna Citation', 'jet', { runway: '16', then: 'taxi-clear', at: { s1: final(1.4), s3: roll(0.5, 60), s4: clear(0.8) } })],
  'ppl-pattern-wake-turbulence': [ac('Allegiant 1482', 'Boeing 737', 'jet', { runway: '35', then: 'taxi-clear', at: { s1: final(3), s5: roll(0.5, 60), s7: clear(0.9) } })],
  'ppl-pattern-lahso-accept': [ac('Cherokee 18H', 'Piper Cherokee', 'single', { runway: '13', then: 'depart', at: { s2: roll(0.03), s4: upwind(2, 700) } })],
  'ppl-pattern-lahso-decline': [ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '5', then: 'taxi-clear', at: { s4: final(1.6), s8: clear(0.85) } })],
  'ppl-pattern-three-sixty': [
    ac('Learjet 45XL', 'Learjet 45', 'jet', { runway: '26L', then: 'taxi-clear', at: { s1: final(4), s3: clear(0.9) } }),
    c172('Cessna', { runway: '26L', turns: 'left', then: 'land', at: { s3: base(0.6), s5: final(0.75, 55) } })],
  'ppl-pattern-no-landing-clearance': [
    ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '3', then: 'taxi-clear', at: { s1: final(1), s3: final(0.1), s4: clear() } }),
    ac('Learjet 45XL', 'Learjet 45', 'jet', { then: 'enroute', speaks: ['s3'], at: { s3: from(90, 10, 4500, 270, 'cruise', 200) } })],
  'ppl-pattern-tower-closing': [ac('Cirrus 903KM', 'Cirrus SR22', 'single', { runway: '13', turns: 'left', then: 'pattern', speaks: ['s5'], at: { s5: from(360, 8, 1800, 175, 'cruise', 130), s6: from(5, 5.5, 1600, 170, 'cruise', 120) } })],
}
