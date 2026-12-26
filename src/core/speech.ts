import { AIRLINES, DIGIT_NAMES, DIGIT_SERVICES, GA_TYPES, PHONETIC, TEENS } from './lexicon.ts'
import { fillCallsign, sayChars, sayDigits, sayGroup, speakCallsign, type Callsign } from './callsign.ts'

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const alt = (a: string[]) => [...a].sort((x, y) => y.length - x.length).map(esc).join('|')
const RE_AIRLINE = new RegExp(`\\b(${alt(AIRLINES)}) (\\d{1,4})\\b(?![.,]\\d)`, 'g')
const RE_GA = new RegExp(`\\b(${alt([...GA_TYPES, ...DIGIT_SERVICES])}) (\\d{1,5})\\b(?![.,]\\d)`, 'g')
const SIDE: Record<string, string> = { L: 'left', R: 'right', C: 'center' }

/** "3000" -> "three thousand", "12500" -> "one two thousand five hundred" (AIM 4-2-9). */
export function sayAltitude(n: number): string {
  if (n >= 18000 && n % 100 === 0) return `flight level ${sayDigits(String(n / 100).padStart(3, '0'))}`
  return sayThousands(n)
}
function sayThousands(n: number): string {
  const th = Math.floor(n / 1000), rest = n % 1000, hun = Math.floor(rest / 100), low = rest % 100
  const out: string[] = []
  if (th) out.push(sayDigits(String(th)), 'thousand')
  if (hun) out.push(DIGIT_NAMES[hun], 'hundred')
  if (low) out.push(hun || !th ? sayDigits(String(low)) : sayDigits(String(low).padStart(3, '0')))
  return out.join(' ') || 'zero'
}
const sayRunway = (r: string) => {
  const m = /^0?(\d{1,2})([LRC])?$/.exec(r)
  return m ? sayDigits(m[1]) + (m[2] ? ' ' + SIDE[m[2]] : '') : r
}
/** Digits past the second decimal are dropped (7110.65 2-4-17). 8.33 kHz channels need all three to be unambiguous. */
const sayFreq = (a: string, b: string) => `${sayDigits(a)} point ${sayDigits(/^\d(?:25|75|\d0)$/.test(b) ? b.slice(0, 2) : b)}`
const ROMAN: Record<string, string> = { I: 'one', II: 'two', III: 'three', IV: 'four' }
const cardinal = (n: number): string => n >= 100 ? `${DIGIT_NAMES[Math.floor(n / 100)]} hundred${n % 100 ? ' ' + cardinal(n % 100) : ''}` : sayGroup(String(n))
const hour = (h: string) => { const n = +h; return n < 10 ? DIGIT_NAMES[n] : TEENS[n - 10] }

/** Written radio text -> words a voice can read and a pilot would say. Unaffected words keep their spelling and punctuation. */
export function toSpoken(text: string, cs?: Callsign): string {
  // Finished pieces are parked so later rules can't touch them.
  const done: string[] = []
  const park = (s: string) => { done.push(s); return `\u0001${String.fromCharCode(0xe000 + done.length - 1)}\u0002` }
  let s = text.replace(/&#0?39;|&apos;|&rsquo;|[\u2018\u2019\u201b\u02bb\u02bc\u00b4\u2032\uff07`]/g, "'")
    // O'Hare written with a stray space, or with the apostrophe lost
    .replace(/\bO ?' ?(?=[A-Z][A-Za-z]{2})/g, "O'").replace(/\bO (?=(?:Hare|Neill|Neal|Brien|Connor|Fallon|Dell|Malley|Leary)\b)/g, "O'").replace(/\u00a0/g, ' ')
  if (cs) {
    const f = { callsign: fillCallsign('{CS}', cs), short: fillCallsign('{cs}', cs) }
    s = s.replace(/\{CS\}/g, () => park(speakCallsign(f.callsign))).replace(/\{cs\}/g, () => park(speakCallsign(f.short)))
  }
  const R = (re: RegExp, fn: (...m: string[]) => string) => { s = s.replace(re, (...m) => park(fn(...(m as string[])))) }

  s = s.replace(/\bType (IV|I{1,3})\b/g, (_, n: string) => `Type ${ROMAN[n]}`).replace(/\bCAT (IV|I{1,3})\b/g, (_, n: string) => `Cat ${ROMAN[n]}`)
  // Letters spelled with hyphens (U-A-S) are read as letters, not phonetics
  R(/\b[A-Z](?:-[A-Z])+\b/g, m => m.replace(/-/g, ' '))

  // Callsigns in plain text
  R(/\bN(\d{1,5}[A-Z]{0,2})\b/g, (_, a) => `November ${sayChars(a)}`)
  s = s.replace(/\b([A-Z][a-zA-Z]+) (\d{1,4}[A-Z]{1,2})\b/g, (m, a, b) =>
    /^(Runway|RWY|Rwy|Runways|Taxiway|Gate|Spot|Stand|ILS|LOC|RNAV|VOR|Exit|Pad)$/.test(a) ? m : `${a} ${park(sayChars(b))}`)
  R(RE_AIRLINE, (_, a, b) => `${a} ${sayGroup(b)}`)
  R(/\b(Cessna|Citation|Bonanza|Baron|King Air|Boeing|Airbus) (\d{3})\b(?=[,. ]|$)/g, (_, a, b) => `${a} ${sayGroup(b)}`)
  R(RE_GA, (_, a, b) => `${a} ${sayDigits(b)}`)

  R(/\bPA-?(\d{2})\b/g, (_, a) => `P A ${sayGroup(a)}`)

  R(/\b([A-Z]{1,2})-(\d{1,3})(s?)\b/g, (_, a, b, c) => `${[...a].join(' ')} ${sayGroup(b)}${c}`)

  // Slots with a keyword in front
  R(/\b([Rr]unways?|RWY|Rwy) (\d{1,2}[LRC]?)((?:(?: and |, and | or |\/)\d{1,2}[LRC]?(?![\d.,]*\d| (?:miles?|knots|DME|o'clock|minutes)))*)\b/g, (_, k, a, more) =>
    `${k.replace(/RWY|Rwy/, 'runway')} ${sayRunway(a)}${(more || '').replace(/\d{1,2}[LRC]?/g, x => sayRunway(x)).replace(/\//g, ' and ')}`)
  R(/\bFL ?(\d{2,3})\b/g, (_, a) => `flight level ${sayDigits(a)}`)
  R(/\b([Ff]light levels?) (\d{2,3})\b/g, (_, k, a) => `${k} ${sayDigits(a)}`)
  R(/\b([Ww]inds?) (\d{3})(?: ?° ?)?(?: at |\/|@)(\d{1,3})/g, (_, k, d, v) => `${k} ${sayDigits(d)} at ${sayDigits(v)}`)
  R(/\b([Gg]ust(?:s|ing)?(?: to)?) (\d{1,3})\b/g, (_, k, v) => `${k} ${sayDigits(v)}`)
  R(/\b([Ww]inds?|[Hh]eadings?|[Rr]adial|[Cc]ourse|[Bb]earing|[Tt]rack) (\d{1,3})\b(?!,\d)/g, (_, k, d) => `${k} ${sayDigits(d.length === 2 && /head/i.test(k) ? '0' + d : d)}`)
  R(/\b([Ss]quawk(?:ing)?|[Cc]ode|[Tt]ransponder|[Ss]quawk VFR,?) (\d{4})\b/g, (_, k, d) => `${k} ${sayDigits(d)}`)
  R(/\b([Aa]ltimeter|QNH) (\d{2})\.?(\d{2})\b/g, (_, k, a, b) => `${k} ${sayDigits(a + b)}`)
  R(/\bM(?:ach )?(?:0?\.|point )(\d{2,3})\b|\bmach (?:0?\.)(\d{2,3})\b/g, (_, a, b) => `mach point ${sayDigits(a || b)}`)
  R(/\b(\d{4}) ?(?:Z|Zulu|zulu)\b/g, (_, a) => `${sayDigits(a)} zulu`)
  R(/\b(EDCT|[Tt]ime|[Aa]t|[Aa]fter|[Bb]efore|[Uu]ntil|[Vv]oid|by|[Ee]stimat(?:e|ing)|[Ee]xpires?) (\d{4})\b(?! ?(?:feet|ft))/g, (_, k, a) => `${k} ${sayDigits(a)}`)
  R(/\b(\d{1,2}):(\d{2})\b/g, (_, a, b) => sayDigits(a + b))
  R(/\b(\d{1,2}) o'clock/g, (_, a) => `${hour(a)} o'clock`)

  R(/\b([Ss]peed|[Aa]irspeed) (\d{2,3})\b/g, (_, k, d) => `${k} ${sayDigits(d)}`)
  R(/\b(\d{2,3})(?= (?:knots|kts|degrees)\b)/g, (_, d) => sayDigits(d))

  // Counts and ages are ordinary English
  R(/(?<![\d.,])(\d{1,3})(?=(?: |-)(?:years?|weeks?|percent|seconds?|people|persons|passengers?|souls|on board|gallons?|jumpers?)\b)/g, (_, a) => cardinal(+a))
  R(/\b([Tt]he|[Ee]ntering|[Aa]) 45\b(?! (?:miles?|degrees?|knots|minutes?))/g, (_, a) => `${a} forty five`)
  R(/\bA(220|3[0-8]0|3[12][89]|321|350)\b/g, (_, a) => `A ${sayGroup(a)}`)
  R(/\b7([1-8])7(?=s?\b)(?! (?:knots|feet|miles))/g, (_, a) => `seven ${sayGroup(a + '7')}`)

  // A middle initial in a place name (Laurence G. Hanscom Field) is said as the letter
  R(/\b(?!(?:Runway|Taxiway|Taxilane|Class|Gate|Spot|Stand|Ramp|Pad|Exit|Terminal|Concourse|Information|Via|Cross|On|At|With)\b)([A-Z][a-z]+) ([A-Z])\.? (?=(?:[A-Z][\w'.-]+ ){1,4}(?:Field|Airport|Airfield|Airpark|International|Regional|Municipal|Memorial|Executive)\b)/g, (_, a, l) => `${a} ${l} `)

  // Airways, taxiways with numbers, lone letters
  R(/\bV-?(\d{1,3})\b(?!')/g, (_, a) => a.length === 1 ? `Victor ${sayDigits(a)}` : `Victor ${sayGroup(a)}`)
  R(/\b([JQT])-?(\d{2,3})\b/g, (_, l, a) => `${l === 'T' ? 'tango' : l} ${sayGroup(a)}`)
  s = s.replace(/\bRNAV\b/g, 'R nav')
  R(/\b(\d{1,2})([LRC])\b/g, (_, a, b) => sayRunway(a + b))
  R(/\b([A-Z]{1,2})(\d{1,2})\b/g, (_, a, b) => `${sayChars(a)} ${sayDigits(b)}`)
  R(/\b([A-HJ-Z])\1\b/g, (_, a) => `${PHONETIC[a]} ${PHONETIC[a]}`)
  s = s.replace(/(^|[^\w'.])([A-Z])(?![\w'’]|\. ?[a-z]|&)/g, (m, pre: string, l: string, at: number, all: string) => {
    if (l === 'R' && all.slice(at + m.length).startsWith(' nav')) return m
    const before = all.slice(0, at + pre.length), after = all.slice(at + m.length)
    if (l === 'I') {
      // The pronoun, unless it sits where a taxiway, ATIS letter or spelled ident would
      const cued = /\b(?:via|at|on|information|with|taxiway|class|cross|short of|intersection) $|\b[A-Z],? $/.test(before)
      if (!cued || /^ (?!(?:and|hold|cross|to|short|then)\b)[a-z]/.test(after) || /^'/.test(after)) return m
    }
    // The article only ever has a capital at the start of a sentence, with a word straight after it
    if (l === 'A' && /(?:^|[.!?:"] ?|\u0002, )$/.test(before) && /^ [A-Za-z]{2,}/.test(after)) return m
    return pre + park(PHONETIC[l])
  })

  // Numbers by shape
  R(/\b(\d{1,3}),(\d{3})\b/g, (_, a, b) => sayThousands(+(a + b)))
  R(/\b(\d{4})(?= (?:feet|ft)\b)/g, (_, a) => sayThousands(+a))
  R(/\b(\d{1,4}[A-Z]{1,2})\b/g, (_, a) => sayChars(a))
  R(/\b(\d{3})\.(\d{1,3})\b/g, (_, a, b) => sayFreq(a, b))
  R(/\b(2[89]|3[01])\.(\d{2})\b/g, (_, a, b) => sayDigits(a + b))
  R(/\b(\d+)\.(\d+)\b/g, (_, a, b) => `${sayDigits(a)} point ${sayDigits(b)}`)
  R(/(^|[^\w])\.(\d+)\b/g, (_, p, b) => `${p}point ${sayDigits(b)}`)
  s = s.replace(/\b(\d+)-(?=[A-Za-z])/g, '$1 ')
  R(/\b\d+\b/g, a => {
    const n = +a
    if (/^[1-9]\d?000$/.test(a) && a !== '7000') return sayThousands(n)
    if (a.length === 3 && a.endsWith('00') && !/^0/.test(a)) return `${DIGIT_NAMES[n / 100]} hundred`
    return sayDigits(a)
  })
  s = s.replace(/°/g, ' degrees')
  // Unpark (speed "210 knots" etc. were handled digit by digit above)
  for (let k = 0; k < 4 && s.includes('\u0001'); k++) s = s.replace(/\u0001(.)\u0002/g, (_, c: string) => done[c.charCodeAt(0) - 0xe000])
  return s.replace(/ {2,}/g, ' ').trim()
}
