/** Wording and number helpers. */
const UPPER = new Set(['AFB', 'NAS', 'MCAS', 'AAF', 'II', 'III', 'USA', 'DC', 'MOA', 'NSA'])
export const title = (s: string) => s.toLowerCase().replace(/[a-z][a-z']*/g, (w, i: number) => {
  const u = w.toUpperCase()
  if (UPPER.has(u)) return u
  if (i > 0 && (w === 'of' || w === 'the' || w === 'in')) return w
  if (/^mc[a-z]{3,}/.test(w)) return 'Mc' + w[2].toUpperCase() + w.slice(3)
  return w[0].toUpperCase() + w.slice(1)
})
const ABBR: [RegExp, string][] = [
  [/\bEXEC\b/g, 'EXECUTIVE'], [/\bINTL\b/g, 'INTERNATIONAL'], [/\bMUNI\b/g, 'MUNICIPAL'], [/\bRGNL\b/g, 'REGIONAL'],
  [/\bFLD\b/g, 'FIELD'], [/\bCO\b/g, 'COUNTY'], [/\bMEML\b/g, 'MEMORIAL'], [/\bCOMM?\b/g, 'COMMUNITY'],
  [/\bNATL\b/g, 'NATIONAL'], [/\bMETRO\b/g, 'METROPOLITAN'], [/\bARPT\b/g, 'AIRPORT'], [/\bST\b(?=[ .])/g, 'SAINT'], [/\bMT\b(?= )/g, 'MOUNT'], [/\bFT\b(?= )/g, 'FORT'],
]
export const expand = (s: string) => ABBR.reduce((t, [a, b]) => t.replace(a, b), s.toUpperCase())
export const airportName = (raw: string) => title(expand(raw)).replace(/\bMc (?=[A-Z])/g, 'Mc').replace(/\s+/g, ' ').trim()
/** What people say on the CTAF: "MARCO ISLAND EXEC" -> "Marco Island". */
export function ctafName(raw: string, city = ''): string {
  // Lone letters ("Flying W", "B & H") read badly aloud, so use the town
  if (city && /(^|\s)[A-Z](\s|$)|&/.test(raw)) return title(expand(city))
  const s = expand(raw).split(/[/(]/)[0].trim()
  const t = s.replace(/[\s-]+(EXECUTIVE|INTERNATIONAL|MUNICIPAL|REGIONAL|FIELD|COUNTY|MEMORIAL|COMMUNITY|NATIONAL|METROPOLITAN|AIRPORT|AIRPARK|AIRFIELD|JETPORT|STATE|CITY-COUNTY)(?=\s|$).*$/, '')
  return title(t || s).replace(/ (?:Nr )?\d+$/i, '').replace(/\bMc (?=[A-Z])/g, 'Mc')
}

export const feet = (n: number) => (n >= 18000 ? 'FL' + String(Math.round(n / 100)).padStart(3, '0') : Math.round(n).toLocaleString('en-US'))
export const round100 = (n: number) => Math.round(n / 100) * 100
export const hdg3 = (n: number) => String(Math.round(n) === 0 ? 360 : Math.round(n)).padStart(3, '0')
/** 119.7, 134.75, 134.425, 118.0 */
export const mhz = (n: number) => { const s = n.toFixed(3).replace(/0{1,2}$/, ''); return s }
/** US practice: "runway 5", not "runway 05". */
export const rwy = (id: string) => id.replace(/^0/, '')
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function seeded(seedText: string) {
  let h = 2166136261
  for (const c of seedText) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}
