import type { Element, ElementResult, Forbidden, GradeResult, Scenario, TalkStep } from './types.ts'
import { fillCallsign, splitCallsign } from './callsign.ts'
import { FILLERS, KNOWN, MAKE_OF, UNITS } from './lexicon.ts'
import { findMentions, sim, takeCallsign, tokenize, type CallsignHit, type Mention, type Tok } from './parse.ts'
import { clashSaid, findPhrase, oppositeSaid } from './phrase.ts'
import { toSpoken } from './speech.ts'

type Air = Pick<Scenario, 'aircraft'>
interface Heard { toks: Tok[]; raw: Tok[]; ms: Mention[]; cs: CallsignHit[]; near?: string }

function hear(text: string, callsign: string): Heard {
  const raw = tokenize(text)
  const toks = raw.map(t => ({ ...t }))
  const { hits, near } = takeCallsign(toks, callsign)
  const ms = findMentions(toks)
  promoteRunways(toks, ms)
  return { toks, raw, ms, cs: hits, near }
}

/** "20 left for weather" is a runway only if a runway is in play. In a deviation it is 20 degrees left. */
function degreesNotRunways(h: Heard, models: Heard[]): void {
  if (!models.some(m => m.toks.some(t => /^(deviat|degree)/.test(t.w)))) return
  for (const m of h.ms) {
    if (m.slot !== 'runway' || m.kw) continue
    m.slot = undefined
    m.unit = 'degree'
    m.vals = m.vals.map(v => v.replace(/[LRC]$/, ''))
    const side = h.toks[m.j - 1]
    if (m.j - m.i > 1 && side?.owner === m) { side.owner = undefined; m.j-- }
  }
}

/**
 * "Runway 17, Center" can be runway 17C, or runway 17 followed by a call to Center. It is the facility only when the
 * step has a Center to call that wasn't already said, and either the model puts it there or the pilot paused.
 */
function centerOrFacility(h: Heard, models: Heard[], elements: Element[]): void {
  const inSide = (x: Heard, i: number) => x.toks[i].owner?.slot === 'runway'
  const facilities = (x: Heard) => x.toks.filter((t, i) => t.w === 'center' && !inSide(x, i)).length
  const wanted = Math.max(0, ...models.map(facilities), elements.some(e => e.kind === 'facility' && /\bcent(er|re)\b/i.test(e.value)) ? 1 : 0)
  const modelAfterRunway = models.some(x => x.ms.some(m => m.slot === 'runway' && x.toks[m.j]?.w === 'center'))
  for (const m of h.ms) {
    if (m.slot !== 'runway') continue
    const last = h.toks[m.j - 1], next = h.toks[m.j]
    const others = facilities(h) - (next?.w === 'center' ? 1 : 0)
    const facility = wanted > others
    if (last?.w === 'center' && last.owner === m && m.vals.every(v => v.endsWith('C'))) {
      if (facility && modelAfterRunway) { m.vals = m.vals.map(v => v.slice(0, -1)); last.owner = undefined; m.j-- }
    } else if (next?.w === 'center' && !facility && m.vals.every(v => /\d$/.test(v))) { m.vals = m.vals.map(v => v + 'C'); next.owner = m; m.j++ }
  }
}

type Side = 'left' | 'right'
/** Every "left downwind", "right hand base", "left traffic" in a call. */
function patternSides(h: Heard): { side: Side; said: string }[] {
  const out: { side: Side; said: string }[] = [], t = h.toks
  t.forEach((x, i) => {
    if (x.w !== 'left' && x.w !== 'right') return
    const n = t[i + 1]?.w === 'hand' ? i + 2 : i + 1, leg = t[n]?.w ?? ''
    if (/^(downwind|base|crosswind)$/.test(leg)) out.push({ side: x.w, said: `${x.w} ${leg}` })
    // "runway five left traffic in sight" is not left traffic
    else if (/^(traffic|pattern|closed)$/.test(leg) && t[i - 1]?.owner?.slot !== 'runway') out.push({ side: x.w, said: `${x.w} ${leg}` })
    else if (t[i - 1]?.w === 'the' && t[i - 2]?.w === 'on' && /^(downwind|base|crosswind)$/.test(t[i - 3]?.w ?? '')) out.push({ side: x.w, said: `${x.w} ${t[i - 3].w}` })
  })
  return out
}
/** The wrong side of the pattern: the model calls agree on one side and only the other was said. */
function patternSide(h: Heard, models: Heard[]): { said: string; want: Side } | null {
  const want = new Set(models.flatMap(m => patternSides(m).map(p => p.side)))
  if (want.size !== 1) return null
  const [side] = want, said = patternSides(h)
  return said.length && !said.some(p => p.side === side) ? { said: said[0].said, want: side } : null
}

/** "hold short 23", "cross 14", "cleared to land 23", "taxi to 5": a runway even without the word. */
function promoteRunways(toks: Tok[], ms: Mention[]): void {
  for (const m of ms) {
    if (m.slot || m.dec || m.big || m.unit || !/^\d{1,2}$/.test(m.vals[0]) || +m.vals[0] < 1 || +m.vals[0] > 36) continue
    let k = m.i - 1
    while (k >= 0 && ['of', 'on', 'the', 'and'].includes(toks[k].w)) k--
    const w = toks[k]?.w ?? '', stray = /^[24]$/.test(toks[m.i].w)
    const taxiTo = w === 'to' && toks.slice(Math.max(0, k - 5), k).some(t => t.w === 'taxi')
    if (/^(short|cross|crossing)$/.test(w) || (!stray && (/^(land|takeoff|option|wait)$/.test(w) || taxiTo))) m.slot = 'runway'
  }
}

type RunwayRole = 'hold' | 'cross' | 'main'
/**
 * Which runways the call holds short of, which it crosses, and which it uses. Worked out for the whole call at once:
 * "hold short" and "cross" take the runway after them, or the one just before when nothing follows.
 */
function runwayRoles(h: Heard): Map<Mention, RunwayRole> {
  const out = new Map<Mention, RunwayRole>()
  const runs = h.ms.filter(m => m.slot === 'runway' || (!m.slot && !m.dec && !m.unit && !m.big && /^\d{1,2}$/.test(m.vals[0])))
  const words = h.toks.map((t, i) => ({ i, role: t.k !== 'w' ? null : /^hold(ing)?$/.test(t.w) && h.toks.slice(i + 1, i + 3).some(x => x.w === 'short') ? 'hold' as const : /^cross(ing)?$/.test(t.w) ? 'cross' as const : null })).filter(w => w.role)
  const back: typeof words = []
  words.forEach((w, n) => {
    const stop = words[n + 1]?.i ?? h.toks.length
    let o = w.i + (w.role === 'hold' ? 2 : 1)
    while (['of', 'the', 'short'].includes(h.toks[o]?.w ?? '')) o++
    if (h.toks[o]?.k === 'l') return            // holding short of a taxiway
    let next = runs.find(m => m.i > w.i && m.i < stop && m.i - w.i <= 7 && m.slot === 'runway')
    if (!next) { back.push(w); return }
    out.set(next, w.role!)
    // "hold short of runways 23 and 32"
    for (;;) {
      const at: Mention = next, more = runs.find(m => m.i > at.i)
      if (!more || !h.toks.slice(at.j, more.i).length || !h.toks.slice(at.j, more.i).every(t => ['and', 'runway'].includes(t.w)) || !h.toks.slice(at.j, more.i).some(t => t.w === 'and')) break
      out.set(more, w.role!); next = more
    }
  })
  for (const w of back) { const prev = [...runs].reverse().find(m => m.j <= w.i); if (prev && !out.has(prev)) out.set(prev, w.role!) }
  for (const m of runs) if (!out.has(m)) out.set(m, 'main')
  return out
}

/* ---------- what each kind accepts ---------- */

type NumKind = Exclude<Element['kind'], 'callsign' | 'facility' | 'phrase'>
const strip0 = (s: string) => s.replace(/^0+(?=\d)/, '')
/** Same channel? 25 kHz channels may drop the third decimal (124.67 = 124.675). Anything else must match in full. */
function sameFreq(a: string, b: string): boolean {
  const [ai, ad = ''] = a.split('.'), [bi, bd = ''] = b.split('.')
  if (ai !== bi) return false
  const x = ad.replace(/0+$/, ''), y = bd.replace(/0+$/, '')
  if (x === y) return true
  const [short, long] = ad.length < bd.length ? [ad, bd] : [bd, ad]
  return short.length === 2 && /^\d(25|75)$/.test(long) && long.startsWith(short)
}

interface Rule {
  /** Said in the right slot: decides hit and wrong. */
  sure(m: Mention, v: string): boolean
  /** Unlabelled but the right shape. */
  loose(m: Mention, v: string): boolean
  eq(val: string, v: string, m: Mention): boolean
  show(val: string, m: Mention): string
}
const plain = (m: Mention) => !m.slot && !m.dec
const fmtAlt = (n: number, fl?: boolean) => fl ? `FL${String(n / 100).padStart(3, '0')}` : n.toLocaleString('en-US')
const RULES: Record<NumKind, Rule> = {
  runway: {
    sure: m => m.slot === 'runway',
    loose: (m) => plain(m) && !m.unit && !m.big && /^\d{1,2}$/.test(m.vals[0]) && +m.vals[0] >= 1 && +m.vals[0] <= 36,
    eq: (a, v) => strip0(a) === strip0(v), show: a => `runway ${a}`,
  },
  altitude: {
    sure: m => (m.slot === 'altitude' || (!m.slot && !!m.big)) && (!m.unit || m.unit === 'feet'),
    loose: (m, v) => !m.slot && (!m.unit || m.unit === 'feet') && (m.dec ? +m.vals[0] < 18 : /^[1-9]\d{2,4}$/.test(m.vals[0]) || (+v >= 18000 && /^\d{3}$/.test(m.vals[0])) || (m.unit === 'feet')),
    eq: (a, v, m) => +a === +v || (+v >= 18000 && !m.big && +a * 100 === +v) || (!!m.dec && Math.round(+a * 1000) === +v),
    show: (a, m) => fmtAlt(+a, m.fl),
  },
  heading: {
    sure: m => m.slot === 'heading',
    loose: m => plain(m) && (!m.unit || m.unit === 'degree') && !m.big && /^\d{3}$/.test(m.vals[0]) && +m.vals[0] >= 1 && +m.vals[0] <= 360,
    eq: (a, v) => +a % 360 === +v % 360, show: a => `heading ${a.padStart(3, '0')}`,
  },
  speed: {
    sure: m => m.slot === 'speed' || m.slot === 'mach',
    loose: m => (plain(m) && !m.unit && !m.big && /^\d{2,3}$/.test(m.vals[0])) || (!!m.dec && m.vals[0].startsWith('.')),
    eq: (a, v, m) => m.slot === 'mach' || a.startsWith('.') ? a.replace(/^0?\./, '').padEnd(2, '0') === String(+v < 1 ? Math.round(+v * 100) : v) : +a === +v,
    show: (a, m) => m.slot === 'mach' ? `Mach .${a.replace(/^0?\./, '')}` : `${a} knots`,
  },
  frequency: {
    sure: m => m.slot === 'frequency',
    loose: (m, v) => !m.slot && !m.unit && (m.dec ? true : /^\d{4,6}$/.test(m.vals[0]) && (m.vals[0].startsWith(v.split('.')[0].slice(0, 2)) || '1' + m.vals[0] === v.replace('.', '') || !v.includes('.'))),
    eq: (a, v) => {
      if (!a.includes('.')) return a === v.replace('.', '') || (v.includes('.') && a.length >= 4 && sameFreq(a.slice(0, 3) + '.' + a.slice(3), v)) || (a.length === 4 && '1' + a === v.replace('.', ''))
      return sameFreq(a, v) || (a.startsWith('.') && v.startsWith('121.') && sameFreq('121' + a, v))
    },
    show: a => a,
  },
  squawk: {
    sure: m => m.slot === 'squawk',
    loose: m => !m.slot && !m.unit && !m.dec && /^[0-7]{4}$/.test(m.vals[0]) && !(m.big && !/^(1200|7[567]00)$/.test(m.vals[0])),
    eq: (a, v) => a === v, show: a => `squawk ${a}`,
  },
  altimeter: {
    sure: m => m.slot === 'altimeter',
    loose: m => !m.slot && !m.unit && !m.big && /^(2[89]|3[01])\.?\d\d$/.test(m.vals[0]),
    eq: (a, v) => a.replace('.', '') === v.replace('.', ''), show: a => a.length === 4 ? `${a.slice(0, 2)}.${a.slice(2)}` : a,
  },
  atis: {
    sure: m => m.slot === 'atis', loose: m => m.slot === 'letter' && !m.soft && m.vals.some(v => v.length === 1),
    eq: (a, v) => a[0] === v[0], show: a => `information ${a[0]}`,
  },
  taxiway: {
    sure: m => m.slot === 'letter' && !m.soft, loose: m => m.slot === 'letter' || m.slot === 'airway' || m.slot === 'atis',
    eq: (a, v) => a === v, show: a => a,
  },
  time: {
    sure: m => m.slot === 'time', loose: m => !m.slot && !m.unit && !m.dec && m.vals.some(x => /^([01]\d|2[0-4])[0-5]\d$/.test(x)),
    eq: (a, v) => a === v.replace(/\D/g, ''), show: a => a,
  },
  number: {
    sure: () => false, loose: m => !m.slot || m.slot === 'clock' || m.slot === 'speed',
    eq: (a, v) => +a === +v, show: (a, m) => `${a}${m.unit ? ' ' + (m.unit === 'dme' ? 'DME' : m.unit === 'oclock' ? "o'clock" : m.unit === 'souls' ? 'souls' : m.unit + (a === '1' ? '' : 's')) : ''}`,
  },
}
const valueOf = (e: Element): string => 'value' in e ? String(e.value).trim() : ''

/* ---------- which job a value is doing: "hold short of 23" v "cross 23" ---------- */

const GOV: Partial<Record<NumKind, [RegExp, string][]>> = {
  runway: [[/^hold(ing)?$/, 'hold'], [/^cross(ing)?$/, 'cross'], [/^land(ing)?$/, 'land'], [/^takeoff$/, 'takeoff'], [/^line$/, 'lineup'], [/^taxi$/, 'taxi'], [/^(exit|exiting|clear)$/, 'exit']],
  altitude: [[/^(leaving|through|passing|level|at)$/, 'from'], [/^(climb|climbing|descend|descending|maintain|for)$/, 'to'], [/^expect(ing)?$/, 'expect'], [/^until$/, 'until'], [/^(cross|crossing)$/, 'cross']],
  taxiway: [[/^via$/, 'via'], [/^short$/, 'hold'], [/^cross(ing)?$/, 'cross']],
  heading: [[/^(from|leaving)$/, 'from']],
}
function governor(kind: NumKind, h: Heard, m: Mention): string | undefined {
  const table = GOV[kind]
  if (!table) return undefined
  const role = (t: Tok) => t.k === 'w' ? table.find(([re]) => re.test(t.w))?.[1] : undefined
  for (let k = m.i - 1, n = 0; k >= 0 && n < 7; k--, n++) {
    const t = h.toks[k]
    if (t.owner && t.owner !== m && t.owner.slot === m.slot && !!t.owner.big === !!m.big && kind !== 'taxiway') break
    if (t.w === 'at' && h.toks[k + 1]?.w === 'or') continue
    const r = role(t)
    if (r) return r
  }
  if (kind !== 'runway') return undefined
  for (let k = m.j, n = 0; k < h.toks.length && n < 5; k++, n++) {
    const t = h.toks[k]
    if (t.owner?.slot === 'runway' && t.owner !== m) break
    const r = role(t)
    if (r) {
      // that word may be introducing the next runway instead
      const next = h.ms.find(o => o.slot === 'runway' && o.i >= k)
      return next && next.i - k <= 4 ? undefined : r
    }
  }
  return undefined
}

/* ---------- models: what the author's own calls say about each value ---------- */

const modelCalls = (step: TalkStep, cs: string, short?: string) =>
  [step.ideal, ...(step.alternates ?? [])].map(t => hear(fillCallsign(t, { callsign: cs, short }), cs))

function readable(kind: NumKind, h: Heard, v: string): { sure: Mention[]; loose: Mention[] } {
  return { sure: h.ms.filter(m => RULES[kind].sure(m, v)), loose: h.ms.filter(m => !RULES[kind].sure(m, v) && RULES[kind].loose(m, v)) }
}

export function grade(transcript: string, step: TalkStep, scenario: Air, meta: { durationMs?: number } = {}): GradeResult {
  const { callsign, short } = scenario.aircraft
  const h = hear(transcript, callsign)
  const models = modelCalls(step, callsign, short)
  const bareModels = step.ideal ? [step.ideal, ...(step.alternates ?? [])].map(t => hear(toSpoken(t, { callsign, short }).replace(/[,.;:?!]+/g, ' '), callsign)) : []
  const all = step.elements
  if (!all.some(e => e.kind === 'runway')) degreesNotRunways(h, models)
  centerOrFacility(h, models, all)
  const pattern = patternSide(h, models)
  const roles = runwayRoles(h), modelRoles = models.map(runwayRoles)
  /** What the author's calls do with this runway. */
  const wantRoles = (v: string) => new Set(modelRoles.flatMap(mr => [...mr].filter(([m]) => m.vals.some(x => RULES.runway.eq(x, v, m))).map(([, role]) => role)))
  const results: ElementResult[] = new Array(all.length)
  const claimed = new Map<Mention, NumKind>()

  // Numbers and letters, one kind at a time. Labelled slots first so loose readings only get leftovers.
  const kinds: NumKind[] = ['runway', 'altitude', 'heading', 'squawk', 'altimeter', 'frequency', 'time', 'speed', 'atis', 'taxiway', 'number']
  const wants = kinds.map(kind => ({ kind, idx: all.map((e, i) => e.kind === kind ? i : -1).filter(i => i >= 0) })).filter(w => w.idx.length)
  // Exact, properly labelled matches claim their mention before anything else looks at it.
  for (const pass of ['sure', 'loose'] as const) for (const { kind, idx } of wants) for (const i of idx) {
    if (results[i]) continue
    const r = RULES[kind], v = valueOf(all[i])
    const unitWanted = kind === 'number' ? unitIn(models, v) : undefined
    let pool = readable(kind, h, v)[pass]
    if (kind === 'number') {
      if (pass === 'sure') pool = unitWanted ? h.ms.filter(m => m.unit === unitWanted || unitBefore(h, m) === unitWanted) : []
      else pool = pool.filter(m => !m.unit || !unitWanted)
    }
    const hit = pool.find(m => (!claimed.has(m) || claimed.get(m) === kind) && [...m.vals, ...(kind === 'number' ? m.pieces ?? [] : [])].some(x => r.eq(x, v, m)))
    if (hit) { claimed.set(hit, kind); results[i] = { element: all[i], status: 'hit' }; hitBy.set(results[i], hit) }
    else if (kind === 'taxiway' && v.length === 2 && v[0] === v[1] && /[A-Z]/.test(v[1])) {
      const a = pool.findIndex((m, n) => m.vals[0] === v[0] && pool[n + 1]?.vals[0] === v[0])
      if (a >= 0) results[i] = { element: all[i], status: 'hit' }
    }
  }
  for (const { kind, idx } of wants) {
    const r = RULES[kind]
    const values = idx.map(i => valueOf(all[i]))
    const known = (m: Mention) => values.some(v => m.vals.some(x => r.eq(x, v, m))) ||
      models.some(mod => mod.ms.some(o => (r.sure(o, values[0]) || r.loose(o, values[0])) && o.vals.some(y => m.vals.some(x => x === y || r.eq(x, y, m)))))
    for (const i of idx) {
      const v = valueOf(all[i]), el = all[i]
      const unitWanted = kind === 'number' ? unitIn(models, v) : undefined
      const { sure, loose } = readable(kind, h, v)
      if (results[i]) {
        const m = hitBy.get(results[i])
        if (!m) continue
        const mine = h.ms.filter(x => (r.sure(x, v) || x === m) && x.vals.some(y => r.eq(y, v, x)))
        // Right value, wrong job: "cross runway 23, hold short runway 5" for the reverse.
        const want = new Set(models.flatMap(mod => mod.ms.filter(o => (r.sure(o, v) || r.loose(o, v)) && o.vals.some(y => r.eq(y, v, o))).map(o => governor(kind, mod, o))).filter(Boolean))
        const said = mine.map(x => governor(kind, h, x)).filter(Boolean) as string[]
        if (kind === 'runway') {
          const wr = wantRoles(v), sr = mine.map(x => roles.get(x) ?? 'main')
          const bad = sr.length && wr.size && !sr.some(x => wr.has(x)) ? sr[0] : undefined
          // The job this runway was given belongs to another one, or its own job went to another one.
          const taken = values.some(o => !r.eq(o, v, m) && ((bad && wantRoles(o).has(bad)) || [...roles].some(([x, role]) => wr.has(role) && x.vals.some(y => r.eq(y, o, x)) && !wantRoles(o).has(role))))
          if (bad && (taken || bad === 'cross' || (bad === 'hold' && wr.has('cross')))) { results[i] = { element: el, status: 'wrong', heard: `${bad === 'main' ? '' : GOVWORD[bad] + ' '}${r.show(m.vals[0], m)}` }; continue }
        }
        const uses = (x?: string) => kind !== 'runway' || (x !== 'hold' && x !== 'cross')
        if (want.size && uses(said[0]) && ![...want].some(x => !uses(x)) && said.length && said.length === mine.length && !said.some(s => want.has(s))) {
          const s = said[0]
          const swapped = values.some(o => !r.eq(o, v, m) && models.some(mod => mod.ms.some(q => q.vals.some(y => r.eq(y, o, q)) && governor(kind, mod, q) === s)))
          const target = kind === 'altitude' && s === 'from' && !want.has('from') ? sure.find(x => governor(kind, h, x) === 'to' && !x.vals.some(y => r.eq(y, v, x))) : undefined
          if (target) { results[i] = { element: el, status: 'wrong', heard: r.show(target.vals[0], target) }; continue }
          if (swapped) { results[i] = { element: el, status: 'wrong', heard: `${GOVWORD[s] ?? s} ${r.show(m.vals[0], m)}` }; continue }
        }
        // A second, different value in the same slot and never corrected: we can't tell which was meant.
        if (kind !== 'taxiway' && kind !== 'number' && kind !== 'time' && kind !== 'speed') {
          const g = governor(kind, h, m)
          const clash = sure.find(x => !known(x) && (kind !== 'runway' || roles.get(x) === roles.get(m) || !values.some(o => !r.eq(o, v, m) && wantRoles(o).has(roles.get(x) ?? 'main'))) && (kind !== 'altitude' || (g ?? 'to') === 'to' && (governor('altitude', h, x) ?? (x.i > m.i ? 'to' : '')) === 'to'))
          if (clash) results[i] = { element: el, status: 'wrong', heard: r.show(clash.vals[0], clash) }
        }
        continue
      }
      let pool = (sure.length ? sure : loose).filter(m => !claimed.has(m) && !known(m))
      // A wrong number in the hold short is that element's problem, not the taxi runway's.
      if (kind === 'runway') pool = pool.filter(m => { const x = roles.get(m) ?? 'main'; return wantRoles(v).has(x) || !values.some(o => !r.eq(o, v, m) && wantRoles(o).has(x)) })
      if (kind === 'number') {
        const sameUnit = h.ms.filter(m => unitWanted && (m.unit === unitWanted || unitBefore(h, m) === unitWanted) && !values.some(o => unitIn(models, o) === unitWanted && m.vals.some(x => +x === +o)))
        pool = sameUnit
      }
      if (kind === 'atis' && !sure.length) pool = []
      if (kind === 'altitude' && !sure.length && all.some(e => ['heading', 'speed', 'number', 'time', 'squawk'].includes(e.kind))) pool = pool.filter(m => m.unit === 'feet' || m.vals[0].length >= 4 || /^[1-9]00$/.test(m.vals[0]) || /^(maintain|climb|descend|to|at)$/.test(h.toks[m.i - 1]?.w ?? ''))
      if (kind === 'altitude' && pool.length > 1) { const g = pool.filter(m => ['to', 'until', 'cross', 'expect'].includes(governor(kind, h, m) ?? '')); if (g.length) pool = g }
      if (kind === 'speed' && !sure.length) pool = pool.filter(m => /^(maintain|to|at|knots|reduce|increase)$/.test(h.toks[m.i - 1]?.w ?? ''))
      if (kind === 'time' && !sure.length) pool = pool.filter(m => /^(at|time|over|expect|until|clearance)$/.test(h.toks[m.i - 1]?.w ?? ''))
      const best = pool.sort((a, b) => sim(b.vals[0], v) - sim(a.vals[0], v))[0]
      results[i] = best ? { element: el, status: 'wrong', heard: r.show(best.vals[0], best) } : { element: el, status: 'missing' }
    }
  }

  all.forEach((el, i) => {
    if (el.kind === 'callsign') results[i] = gradeCallsign(el, h, step, callsign)
    else if (el.kind === 'facility') results[i] = gradeFacility(el, h)
    else if (el.kind === 'phrase') results[i] = gradePhrase(el, h, models, bareModels)
  })

  if (pattern) {
    const phrases = all.map((e, i) => ({ i, any: e.kind === 'phrase' ? e.any : [] }))
    const leg = /\b(downwind|base|crosswind)\b|\b(left|right)\b.*\b(traffic|pattern)\b/
    const target = phrases.find(p => leg.test(p.any[0] ?? '')) ?? phrases.find(p => p.any.some(a => leg.test(a)))
    if (target) results[target.i] = { element: all[target.i], status: 'wrong', heard: pattern.said }
  }

  const forbidden: Forbidden[] = (step.forbidden ?? []).filter(f => f.any.some(p => findPhrase(h.toks, p, true)))
  const W = { critical: 3, standard: 2, nice: 1 }
  const total = all.reduce((n, e) => n + W[e.weight], 0) || 1
  const got = results.reduce((n, r) => n + (r.status === 'hit' ? W[r.element.weight] : 0), 0)
  let score = Math.round((100 * got) / total) - 10 * forbidden.length
  if (score >= 100 && results.some(r => r.status !== 'hit')) score = 99
  score = Math.max(0, score)
  // A wrong number is worse than a missing one, so it blocks a pass whatever its weight.
  const pass = score >= 75 && !pattern && !results.some(r => (r.element.weight === 'critical' && r.status !== 'hit') || (r.status === 'wrong' && NUMERIC.has(r.element.kind)))

  const cleaned = transcript.replace(/\s+/g, ' ').trim()
  const fillers = (cleaned.toLowerCase().match(/[a-z']+/g) ?? []).filter(w => FILLERS.has(w)).length + (cleaned.match(/\byou know\b/gi) ?? []).length
  const spokenWords = cleaned ? toSpoken(cleaned).split(/\s+/).length : 0
  const wpm = meta.durationMs && meta.durationMs >= 1000 && spokenWords >= 4 ? Math.round(spokenWords / (meta.durationMs / 60000)) : undefined
  return {
    score, pass, elements: results, forbidden, transcript: cleaned, fillers,
    ...(wpm ? { wordsPerMinute: wpm } : {}),
    notes: notesFor({ cleaned, h, step, results, spokenWords, fillers, wpm, callsign, short, models, pattern }),
  }
}
const NUMERIC = new Set<Element['kind']>(['runway', 'altitude', 'heading', 'frequency', 'squawk', 'altimeter', 'speed'])
const hitBy = new WeakMap<ElementResult, Mention>()
const GOVWORD: Record<string, string> = { hold: 'hold short', cross: 'cross', land: 'land', takeoff: 'takeoff', lineup: 'line up', taxi: 'taxi to', from: 'leaving', to: 'maintain', expect: 'expect', until: 'until', via: 'via' }

function unitBefore(h: Heard, m: Mention): string | undefined {
  if (m.unit) return undefined
  for (let k = m.i - 1; k >= Math.max(0, m.i - 3); k--) {
    const t = h.toks[k]
    if (t.owner) return undefined
    if (UNITS[t.w]) return UNITS[t.w]
    if (!['on', 'board', 'is', 'of'].includes(t.w)) return undefined
  }
}
function unitIn(models: Heard[], v: string): string | undefined {
  for (const mod of models) for (const m of mod.ms) if (m.vals.some(x => +x === +v) && (!m.slot || m.slot === 'speed')) { const u = m.unit ?? unitBefore(mod, m); if (u) return u }
  for (const mod of models) for (const m of mod.ms) if (m.slot === 'clock' && m.vals.some(x => +x === +v)) return 'oclock'
}

function gradeCallsign(el: Element, h: Heard, step: TalkStep, callsign: string): ElementResult {
  const full = h.cs.find(c => c.form === 'full'), brief = h.cs.find(c => c.form === 'short')
  if (full || (brief && step.allowShortCallsign)) return { element: el, status: 'hit' }
  if (brief) return { element: el, status: 'wrong', heard: `${splitCallsign(callsign).prefix} ${splitCallsign(callsign).suffix.slice(-3)}` }
  if (h.near) return { element: el, status: 'wrong', heard: h.near }
  return { element: el, status: 'missing' }
}

const TYPES: [RegExp, string][] = [
  [/^towers?$/, 'tower'], [/^ground$/, 'ground'], [/^(clearance|delivery)$/, 'clearance'], [/^approach$/, 'approach'], [/^departure$/, 'departure'],
  [/^center$/, 'center'], [/^radio$/, 'radio'], [/^traffic$/, 'traffic'], [/^unicom$/, 'unicom'], [/^ramp$/, 'ramp'], [/^(operations|ops)$/, 'operations'], [/^metering$/, 'metering'],
]
const typeOf = (w: string) => TYPES.find(([re]) => re.test(w))?.[1]

function gradeFacility(el: Element & { kind: 'facility' }, h: Heard): ElementResult {
  const flat = (toks: Tok[]) => toks.map(t => t.k === 'd' ? t.s : t.w).filter(Boolean)
  const want = flat(tokenize(el.value))
  let cut = want.length
  while (cut > 0 && typeOf(want[cut - 1])) cut--
  const type = want.length > cut ? typeOf(want[cut]) : undefined
  const name = want.slice(0, cut).join('')
  const heard = h.raw.map(t => t.k === 'd' ? t.s : t.w)
  const hit: ElementResult = { element: el, status: 'hit' }
  if (!type) {
    for (let i = 0; i < heard.length; i++) for (let n = 1; n <= want.length + 1; n++) if (alike(heard.slice(i, i + n).join(''), want.join(''))) return hit
    return { element: el, status: 'missing' }
  }
  const nearType = (w?: string) => !!w && (typeOf(w) === type || (!KNOWN.has(w) && w.length > 3 && sim(w, type) >= 0.75))
  let wrong: string | undefined
  for (let i = 0; i < heard.length; i++) {
    const exact = typeOf(heard[i])
    if (!name) { if (exact === type) return hit; continue }
    if (!exact && !nearType(heard[i])) continue
    for (let n = 1; n <= cut + 3 && i - n >= 0; n++) {
      if (!alike(heard.slice(i - n, i).join(''), name)) continue
      if (exact === type || nearType(heard[i])) return hit
      wrong ??= heard.slice(i - n, i + 1).join(' ')
    }
    if (exact === type && i > 0 && i <= cut + 2 && !wrong && !h.toks.slice(0, i).some(t => t.k === 'x') && !heard.slice(0, i).some(w => KNOWN.has(w))) wrong = heard.slice(0, i + 1).join(' ')
  }
  return wrong ? { element: el, status: 'wrong', heard: wrong } : { element: el, status: 'missing' }
}
const bones = (s: string) => s.replace(/ph/g, 'f').replace(/ck|c|q/g, 'k').replace(/z/g, 's').replace(/[aeiouyhw]/g, '').replace(/(.)\1+/g, '$1')
function alike(a: string, b: string): boolean {
  if (!a) return false
  if (a === b) return true
  if (b.length < 4) return false
  const s = sim(a, b)
  return s >= 0.7 || (s >= 0.4 && bones(b).length >= 2 && bones(a) === bones(b)) || (b.length >= 6 && s >= 0.5 && sim(bones(a), bones(b)) >= 0.75)
}

function gradePhrase(el: Element & { kind: 'phrase' }, h: Heard, models: Heard[], bareModels: Heard[]): ElementResult {
  // "Unable, TCAS RA": without punctuation the reason sounds negated. Accept it when the model call sounds the same.
  const soundsLikeModel = () => el.any.some(p => findPhrase(h.toks, p, false, true) && bareModels.some(m => !findPhrase(m.toks, p) && findPhrase(m.toks, p, false, true)))
  // The raw words are only for things that live inside the callsign ("Skylane"). They must not revive a refused instruction.
  if (el.any.some(p => findPhrase(h.toks, p) ?? (findPhrase(h.toks, p, false, true) ? null : findPhrase(h.raw, p)))) {
    const clash = clashSaid(h.toks, el.any)
    if (clash && !models.some(m => findPhrase(m.toks, clash)) && !h.toks.some(t => t.w === 'correction')) return { element: el, status: 'wrong', heard: clash }
    return { element: el, status: 'hit' }
  }
  if (soundsLikeModel()) return { element: el, status: 'hit' }
  const opp = oppositeSaid(h.toks, el.any)
  if (opp && !models.some(m => findPhrase(m.toks, opp))) return { element: el, status: 'wrong', heard: opp }
  return { element: el, status: 'missing' }
}

/* ---------- delivery notes ---------- */

function notesFor(a: { cleaned: string; h: Heard; step: TalkStep; results: ElementResult[]; spokenWords: number; fillers: number; wpm?: number; callsign: string; short?: string; models: Heard[]; pattern: ReturnType<typeof patternSide> }): string[] {
  const { h, step, results } = a
  const n: string[] = []
  const low = ` ${a.cleaned.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ')} `
  const ideal = ` ${step.ideal.toLowerCase()} `
  if (!a.cleaned) return ['Nothing was heard. Hold the button for the whole call.']
  const p = splitCallsign(a.callsign)
  const csWanted = results.some(r => r.element.kind === 'callsign')
  if (!h.cs.length && !h.near && csWanted) n.push(`No callsign. Say ${step.allowShortCallsign && a.short ? a.short : a.callsign} so the controller knows who is talking.`)
  if (h.cs.length && !h.cs.some(c => c.form === 'full') && !step.allowShortCallsign && csWanted) n.push('Use the full callsign until the controller shortens it.')
  else if (h.cs.length && h.cs.every(c => c.prefix === 'none') && !p.airline) n.push(`Lead the callsign with ${p.prefix}.`)
  else if (h.cs.length && h.cs.every(c => c.prefix === 'other') && !h.cs.some(c => c.prefixWord === makeOf(p.prefix))) n.push(`You are ${p.prefix}, not ${cap(h.cs[0].prefixWord ?? 'that')}.`)
  if (a.pattern) n.push(`You said ${a.pattern.said}. This is a ${a.pattern.want} pattern.`)
  const missedReadback = results.some(r => r.element.weight === 'critical' && r.status === 'missing' && r.element.kind !== 'callsign')
  if (missedReadback && /^ (roger|copy|copied|wilco|copy that|ok|okay)\b/.test(low) && a.spokenWords <= 12) n.push('An acknowledgement alone is not a readback. Repeat the instruction itself.')
  if (h.ms.some(m => m.sayTo && m.big) && !/\bto (\d|fl|flight)/.test(ideal)) n.push('Drop the "to" before an altitude. It can be heard as "two".')
  if (h.ms.some(m => m.big && m.fl === undefined && +m.vals[0] >= 18000 && m.slot !== 'speed') && results.some(r => r.element.kind === 'altitude' && r.status === 'hit' && r.element.value >= 18000)) n.push('At 18,000 and above, say "flight level" and three digits.')
  if (h.ms.some(m => m.slot === 'heading' && m.vals[0].length < 3)) n.push('Say headings with three digits, such as zero five zero.')
  if (h.ms.some(m => m.grouped && ['runway', 'heading', 'squawk', 'altimeter', 'frequency'].includes(m.slot ?? ''))) n.push('Say those numbers one digit at a time: "two three", not "twenty three".')
  if (/\d dot \d|\bdot (one|two|three|four|five|six|seven|eight|nine|zero)/.test(low)) n.push('Say "point" for the decimal in a frequency.')
  if (/ position and hold /.test(low)) n.push('"Position and hold" is retired. Say "line up and wait".')
  if (/ (any|other) traffic .{0,24}please advise /.test(low) && !results.some(() => step.forbidden?.some(f => f.any.some(x => /please advise/.test(x))))) n.push('Leave out "any traffic please advise". Listening does that job.')
  else if (/ please /.test(low) && !ideal.includes('please')) n.push('"Please" can go. Short is polite on a busy frequency.')
  if (/ with you /.test(low) && !ideal.includes('with you') && !step.forbidden?.some(f => f.any.includes('with you'))) n.push('"With you" adds nothing. Callsign and altitude are enough.')
  const idealWords = toSpoken(fillCallsign(step.ideal, { callsign: a.callsign, short: a.short })).split(/\s+/).length
  if (a.spokenWords > Math.max(24, idealWords * 1.6)) n.push(`${a.spokenWords} words. The same call fits in about ${idealWords}.`)
  if (a.fillers >= 2) n.push(`${a.fillers} fillers such as "um". Think, then key the mic.`)
  if (a.wpm && a.wpm > 210) n.push(`About ${a.wpm} words a minute. Slow down so it is caught first time.`)
  else if (a.wpm && a.wpm < 70 && a.spokenWords >= 8) n.push(`About ${a.wpm} words a minute. Plan the call first so it comes out in one go.`)
  return n
}
const cap = (s: string) => s.replace(/\b[a-z]/g, c => c.toUpperCase())
const makeOf = (t: string) => MAKE_OF[t.toLowerCase()] ?? t.toLowerCase()

/* ---------- recogniser alternatives ---------- */

const CONFUSABLE = new Set(['59', '95', '19', '91'])
function soundsClose(a: string, b: string): boolean {
  const x = a.replace(/[^0-9LRC]/g, ''), y = b.replace(/[^0-9LRC]/g, '')
  if (x.length !== y.length) return false
  const diff = [...x].map((c, i) => c === y[i] ? '' : c + y[i]).filter(Boolean)
  return diff.length === 1 && CONFUSABLE.has(diff[0])
}
/**
 * A recogniser offers several guesses. Take the best one, but never use a lower guess to wash out a wrong value
 * the top guess heard clearly, unless the two sound nearly the same (five/niner).
 */
export function gradeBest(alternatives: string[], step: TalkStep, scenario: Air, meta: { durationMs?: number } = {}): GradeResult {
  const list = [...new Set(alternatives.map(s => s.trim()).filter(Boolean))]
  if (!list.length) return grade('', step, scenario, meta)
  const graded = list.map(t => grade(t, step, scenario, meta))
  const top = graded[0]
  let best = top
  for (const g of graded.slice(1)) {
    const honest = g.elements.every((r, i) => {
      const t = top.elements[i]
      if (t.status !== 'wrong' || r.status !== 'hit') return true
      if (r.element.kind === 'facility') return true
      return 'value' in r.element && soundsClose((t.heard ?? '').replace(/,/g, ''), String(r.element.value))
    })
    if (honest && (g.score > best.score || (g.pass && !best.pass))) best = g
  }
  return best
}
