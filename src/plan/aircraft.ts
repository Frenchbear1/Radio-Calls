import type { Scenario } from '../core/types'
interface Kind { say: string; type: string; icon: Scenario['aircraft']['icon']; tas: number; climbFpm: number }
const k = (say: string, type: string, icon: Kind['icon'], tas: number, climbFpm: number): Kind => ({ say, type, icon, tas, climbFpm })
const TYPES: Record<string, Kind> = {
  C150: k('Cessna', 'Cessna 150', 'single', 95, 500), C152: k('Cessna', 'Cessna 152', 'single', 100, 500),
  C162: k('Skycatcher', 'Cessna 162', 'single', 105, 600), C172: k('Skyhawk', 'Cessna 172', 'single', 115, 600),
  C182: k('Skylane', 'Cessna 182', 'single', 140, 800), C206: k('Stationair', 'Cessna 206', 'single', 145, 800),
  C210: k('Centurion', 'Cessna 210', 'single', 165, 850), P28A: k('Cherokee', 'Piper Cherokee', 'single', 118, 600),
  P28R: k('Arrow', 'Piper Arrow', 'single', 135, 700), PA38: k('Tomahawk', 'Piper Tomahawk', 'single', 100, 550),
  SR20: k('Cirrus', 'Cirrus SR20', 'single', 145, 700), SR22: k('Cirrus', 'Cirrus SR22', 'single', 170, 1000),
  DA40: k('Diamond Star', 'Diamond DA40', 'single', 135, 800), DA20: k('Katana', 'Diamond DA20', 'single', 120, 700),
  DA42: k('Twin Star', 'Diamond DA42', 'twin', 160, 1000), BE35: k('Bonanza', 'Beechcraft Bonanza', 'single', 160, 900),
  BE36: k('Bonanza', 'Beechcraft Bonanza', 'single', 165, 900), M20P: k('Mooney', 'Mooney M20', 'single', 160, 900),
  PA34: k('Seneca', 'Piper Seneca', 'twin', 165, 1100), PA44: k('Seminole', 'Piper Seminole', 'twin', 150, 1000),
  BE58: k('Baron', 'Beechcraft Baron', 'twin', 185, 1300), BE76: k('Duchess', 'Beechcraft Duchess', 'twin', 150, 1000),
  BE9L: k('King Air', 'Beechcraft King Air', 'twin', 225, 1800), BE20: k('King Air', 'Beechcraft King Air', 'twin', 270, 2000),
  PC12: k('Pilatus', 'Pilatus PC-12', 'single', 260, 1500), TBM9: k('TBM', 'Daher TBM', 'single', 310, 1800),
  C25A: k('Citation', 'Cessna Citation CJ2', 'jet', 390, 2500), C525: k('Citation', 'Cessna Citation', 'jet', 370, 2500), C510: k('Citation', 'Cessna Citation Mustang', 'jet', 330, 2300),
}
const NAMES: [RegExp, string][] = [
  [/150/, 'C150'], [/152/, 'C152'], [/172|SKYHAWK/, 'C172'], [/182|SKYLANE/, 'C182'], [/206|STATIONAIR/, 'C206'], [/210|CENTURION/, 'C210'],
  [/ARROW|P28R/, 'P28R'], [/CHEROKEE|WARRIOR|ARCHER|PILOT 100|P28A|PA-?28/, 'P28A'], [/SR-?20/, 'SR20'], [/SR-?22|CIRRUS/, 'SR22'],
  [/DA-?42|TWIN STAR/, 'DA42'], [/DA-?40|DIAMOND/, 'DA40'], [/BONANZA/, 'BE36'], [/MOONEY|M20/, 'M20P'], [/SENECA/, 'PA34'], [/SEMINOLE/, 'PA44'],
  [/BARON/, 'BE58'], [/DUCHESS/, 'BE76'], [/KING AIR/, 'BE20'], [/PC-?12|PILATUS/, 'PC12'], [/TBM/, 'TBM9'], [/CITATION/, 'C525'],
]

export interface Craft { aircraft: Scenario['aircraft']; tas: number; climbFpm: number; descentFpm: number; known: boolean }

/** N738VT + C172 -> "Skyhawk 738VT" / "Skyhawk 8VT" (AIM 4-2-4: type, then the last three after ATC shortens it). */
export function makeCraft(callsign: string | undefined, typeText: string | undefined, tas: number | undefined): Craft {
  const t = (typeText ?? '').toUpperCase().trim()
  const key = TYPES[t] ? t : NAMES.find(([re]) => re.test(t))?.[1] ?? NAMES.find(([re]) => callsign && re.test(callsign.toUpperCase().replace(/\bN?\d.*$/, '')))?.[1]
  const kind = key ? TYPES[key] : undefined
  const raw = (callsign ?? '').trim(), reg = /\bN?([1-9]\d{0,4}[A-Z]{0,2})$/i.exec(raw)
  const spokenType = /^([A-Za-z][A-Za-z ]*?)\s+N?\d/.exec(raw)?.[1]
  let full: string, short: string | undefined
  if (!raw) { full = `${kind?.say ?? 'Skyhawk'} 738VT`; short = `${kind?.say ?? 'Skyhawk'} 8VT` }
  else if (/^[A-Z]{3}\d/.test(raw.toUpperCase()) || !reg) full = raw
  else {
    const tail = reg[1].toUpperCase(), who = spokenType ?? kind?.say
    full = who ? `${who} ${tail}` : `N${tail}`
    if (tail.length > 3) short = who ? `${who} ${tail.slice(-3)}` : `N${tail.slice(-3)}`
  }
  const base = kind ?? TYPES.C172, speed = tas && tas >= 40 && tas <= 600 ? tas : base.tas
  const jet = base.icon === 'jet' || speed > 280
  return {
    aircraft: { callsign: full, ...(short ? { short } : {}), type: kind?.type ?? (t || 'Cessna 172'), icon: base.icon, customisable: true, ktas: speed },
    tas: speed, climbFpm: base.climbFpm, descentFpm: jet ? 1800 : speed > 200 ? 1200 : 500, known: !!kind,
  }
}
