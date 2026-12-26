import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DRILL_KINDS, fillCallsign, grade } from '../core/index.ts'
import { makeRound, EAR_RUNGS, alike } from './ear.ts'
import { RUNGS, rungFrom, topRung } from './ladder.ts'
import type { Lesson, Path } from './lessons.ts'
import { DAY, recallOf, type Outcome } from './log.ts'
import { doneItems, whereOn } from './path.ts'
import { buildCards, dueItems, spread } from './queue.ts'
import { AGAIN, isDue, learned, review, type Card } from './schedule.ts'
import { SKILLS, skillStates, weakest } from './skills.ts'
import { supportFor } from './support.ts'
import { pickFromFlight, pickGeneral } from './warmup.ts'

const json = <T>(p: string): T => JSON.parse(readFileSync(new URL(`../../content/${p}`, import.meta.url), 'utf8'))
const T0 = Date.UTC(2026, 11, 26, 18)
let clock = T0
const out = (o: Partial<Outcome> = {}): Outcome => ({ scenarioId: 'a', stepId: 's1', at: clock++, score: 100, pass: true, statuses: ['hit'], kinds: ['callsign'], support: 'none', hint: false, attempt: 1, ...o })
const miss = (o: Partial<Outcome> = {}) => out({ score: 40, pass: false, statuses: ['missing'], ...o })

describe('schedule', () => {
  it('never asks again about a call that was right first time', () => expect(review(undefined, 'clean', T0)).toBeUndefined())
  it('brings a miss back in minutes, then at growing gaps', () => {
    let c = review(undefined, 'missed', T0)!
    expect(c.due).toBe(T0 + AGAIN)
    const gaps: number[] = []
    let now = c.due
    for (let i = 0; i < 6; i++) { c = review(c, 'clean', now)!; gaps.push(c.gap); now = c.due + DAY / 4 }
    expect(gaps[0]).toBe(1); expect(gaps[1]).toBe(3)
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1])
    expect(learned(c)).toBe(true); expect(isDue(c, now + 999 * DAY)).toBe(false)
  })
  it('cramming the same call does not push it weeks out', () => {
    let c = review(undefined, 'missed', T0)!
    for (let i = 1; i <= 10; i++) c = review(c, 'clean', T0 + i * 60e3)!
    expect(c.gap).toBeLessThan(1.2); expect(c.due).toBeLessThan(T0 + 1.3 * DAY)
  })
  it('a miss after a long gap starts it over and makes later gaps grow slower', () => {
    const c: Card = { ease: 2.3, gap: 20, due: T0, last: T0 - 20 * DAY, misses: 1, recall: 'clean' }
    const m = review(c, 'missed', T0)!
    expect(m.gap).toBe(0); expect(m.ease).toBeLessThan(2.3); expect(m.misses).toBe(2)
  })
  it('passing with help repeats the same gap', () => {
    const c: Card = { ease: 2.3, gap: 7, due: T0, last: T0 - 7 * DAY, misses: 1, recall: 'clean' }
    expect(review(c, 'shaky', T0)!.gap).toBe(7)
  })
  it('ease stays in bounds', () => {
    let c = review(undefined, 'missed', T0)!
    for (let i = 0; i < 30; i++) c = review(c, 'missed', T0 + i)!
    expect(c.ease).toBe(1.3)
  })
  it('counts help on screen as shaky', () => {
    expect(recallOf(out({ support: 'letters' }))).toBe('shaky'); expect(recallOf(out({ hint: true }))).toBe('shaky')
    expect(recallOf(out({ score: 82 }))).toBe('shaky'); expect(recallOf(out())).toBe('clean'); expect(recallOf(miss())).toBe('missed')
  })
})

describe('due list', () => {
  it('ignores retries, which only show you just read the answer', () => {
    const cards = buildCards([miss(), out({ attempt: 2 }), out({ attempt: 3 })])
    expect(cards.calls.get('a/s1')!.gap).toBe(0)
  })
  it('caps the list and offers fresh drills for skills missed twice', () => {
    const log = Array.from({ length: 30 }, (_, n) => miss({ scenarioId: `x${n}`, kinds: ['altitude'] }))
    const list = dueItems(buildCards(log), clock + DAY, { limit: 8 })
    expect(list).toHaveLength(8); expect(list.filter((i) => i.type === 'skill')).toEqual([expect.objectContaining({ skill: 'altitude', drill: 'altitude' })])
  })
  it('drops deleted flights, drills and the warm-up', () => {
    const log = [miss({ scenarioId: 'gone' }), miss({ scenarioId: 'drill:taxi' }), miss({ scenarioId: 'warmup:1' }), miss({ scenarioId: 'copy:2' })]
    expect(dueItems(buildCards(log), clock + DAY, { exists: (id: string) => id !== 'gone' }).filter((i) => i.type === 'call')).toEqual([])
  })
  it('keeps neighbours apart whenever that is possible', () => {
    const s = spread(['a', 'a', 'a', 'b', 'b', 'c'], (x) => x)
    for (let i = 1; i < s.length; i++) expect(s[i]).not.toBe(s[i - 1])
    expect(spread(['a', 'a', 'a'], (x) => x)).toHaveLength(3)
  })
})

describe('skills', () => {
  it('names a skill weak only with enough tries', () => {
    const three = [miss({ kinds: ['heading'] }), miss({ kinds: ['heading'] }), miss({ kinds: ['heading'] })]
    expect(weakest(skillStates(three).values())).toEqual([])
    expect(weakest(skillStates([...three, out({ kinds: ['heading'] })]).values())[0]).toMatchObject({ skill: 'heading', asked: 4, missed: 3 })
  })
  it('forgives old misses', () => {
    const log = [...Array.from({ length: 5 }, () => miss()), ...Array.from({ length: 20 }, () => out())]
    expect(weakest(skillStates(log).values())).toEqual([])
  })
  it('files hold short runways apart from other runways', () => {
    const m = skillStates([miss({ scenarioId: 'drill:hold-short', kinds: ['runway'] })])
    expect([...m.keys()]).toEqual(['hold-short'])
  })
  it('every skill has a real drill', () => { for (const s of Object.values(SKILLS)) expect(DRILL_KINDS.map((d) => d.kind)).toContain(s.drill) })
})

describe('support', () => {
  const id = (n: number) => ({ scenarioId: 'a', stepId: `s${n}` })
  it('fades across new calls for a beginner, two at each level', () => {
    const log: Outcome[] = [], seen: string[] = []
    for (let n = 0; n < 8; n++) { const s = supportFor(`a/s${n}`, log, true); seen.push(s); log.push(out({ ...id(n), support: s })) }
    expect(seen).toEqual(['script', 'script', 'keywords', 'keywords', 'letters', 'letters', 'none', 'none'])
  })
  it('starts a certificated pilot with nothing', () => expect(supportFor('a/s1', [], false)).toBe('none'))
  it('steps back up after a miss, and to the whole call after two', () => {
    const log = [miss(id(1))]
    expect(supportFor('a/s1', log, false)).toBe('keywords')
    log.push(miss({ ...id(1), support: 'keywords' }))
    expect(supportFor('a/s1', log, false)).toBe('script')
    log.push(out({ ...id(1), support: 'script' }))
    expect(supportFor('a/s1', log, false)).toBe('keywords')
  })
  it('follows the call itself before the general trend', () => {
    const log = [miss(id(1)), out(id(2)), out(id(3)), out(id(4))]
    expect(supportFor('a/s1', log, false)).toBe('keywords'); expect(supportFor('a/s9', log, false)).toBe('none')
  })
  it('does not hand out the answer to a new call past the first few', () => {
    const log = [1, 2, 3, 4, 5].map((n) => miss({ ...id(n), support: 'script' }))
    expect(supportFor('a/s9', log, true)).toBe('keywords')
  })
  it('never covers drills, copying or ear training', () => { for (const s of ['drill:taxi', 'copy:1', 'ear:1', 'warmup:1']) expect(supportFor(`${s}/x`, [], true)).toBe('none') })
})

describe('trainers', () => {
  const at = (n: number, pass: boolean) => (pass ? out : miss)({ scenarioId: `copy:${n}` })
  it('climbs after two in a row, drops after two misses, stays in range', () => {
    expect(rungFrom([at(0, true)], 'copy', 9)).toBe(0)
    expect(rungFrom([at(0, true), at(0, true)], 'copy', 9)).toBe(1)
    expect(rungFrom([at(3, false), at(3, true), at(3, false), at(3, false)], 'copy', 9)).toBe(2)
    expect(rungFrom([at(4, true), at(4, true)], 'copy', 4)).toBe(4); expect(rungFrom([at(0, false), at(0, false)], 'copy', 9)).toBe(0)
  })
  it('keeps IFR clearances away from VFR pilots', () => { expect(RUNGS.slice(0, topRung(false) + 1).some((r) => r.ifr)).toBe(false); expect(topRung(true)).toBe(RUNGS.length - 1) })
  it('makes rounds with one right answer among three', () => {
    const cs = { callsign: 'Skyhawk 738VT', short: 'Skyhawk 8VT' }
    let none = 0
    for (let rung = 0; rung < EAR_RUNGS.length; rung++) for (let s = 0; s < 80; s++) {
      const r = makeRound(rung, s, cs)
      expect(r.lines).toHaveLength(EAR_RUNGS[rung].lines); expect(new Set(r.choices).size).toBe(3)
      if (r.mine === null) none++; else { expect(r.choices).toContain(r.answer); expect(r.lines.filter((l) => l.mine)).toHaveLength(1) }
      for (const l of r.lines) if (!l.mine) expect(l.cs.callsign).not.toBe(cs.callsign)
      for (const c of r.choices) expect(c).not.toMatch(/\{|Skyhawk/)
      expect(makeRound(rung, s, cs)).toEqual(r)
    }
    expect(none / 480).toBeGreaterThan(0.1); expect(none / 480).toBeLessThan(0.3)
  })
  it('look-alike callsigns differ by exactly one character', () => {
    let n = 0; const a = alike({ callsign: 'Skyhawk 738VT' }, () => (n = (n + 0.37) % 1)).callsign
    expect([...a].filter((c, i) => c !== 'Skyhawk 738VT'[i])).toHaveLength(1)
  })
})

describe('warm-up', () => {
  const steps = json<{ id: string; steps: never[] }[]>('scenarios/ppl-airspace.json')[0]
  it('starts with the first call and keeps flight order', () => {
    const w = pickFromFlight(steps, [])
    const order = w.map((i) => (i.type === 'call' ? steps.steps.findIndex((s: { id: string }) => s.id === i.stepId) : -1))
    expect(order).toEqual([...order].sort((a, b) => a - b)); expect(w.length).toBeGreaterThan(1); expect(w.length).toBeLessThanOrEqual(6)
  })
  it('fills five minutes with no history at all', () => expect(pickGeneral([], [])).toHaveLength(6))
})

/* ---------- content ---------- */
const lessons = json<Lesson[]>('lessons/lessons.json'), paths = json<Path[]>('lessons/paths.json')
const mixups = json<{ id: string; right: string; ref: { src: string; para: string } }[]>('lessons/mixups.json')
const scenarios = new Set(readdirSync(new URL('../../content/scenarios/', import.meta.url)).flatMap((f) => json<{ id: string }[]>(`scenarios/${f}`).map((s) => s.id)))
const known = new Map(json<{ sources: { key: string; sections: { id: string; status: string; url: string; paragraphs?: { id: string }[] }[] }[] }>('reference/sources.json').sources.map((s) => [s.key, s]))
const okRef = (r: { src: string; para: string; url?: string }) => known.get(r.src)?.sections.some((s) => s.status === 'opened' && (s.id === r.para || s.paragraphs?.some((p) => p.id === r.para)) && (!r.url || r.url === s.url))

describe('lessons', () => {
  it.each(lessons.map((l) => [l.id, l] as const))('%s', (_, l) => {
    expect(l.say.length).toBeGreaterThan(0); expect(l.cards.length).toBeLessThanOrEqual(5)
    for (const s of l.say) for (const [t, min] of [[s.ideal, 100], ...(s.alternates ?? []).map((a) => [a, 90])] as [string, number][])
      expect(grade(fillCallsign(t, l.aircraft), s, { aircraft: l.aircraft }).score, `${s.id}: ${t}`).toBeGreaterThanOrEqual(min)
    for (const c of l.cards) {
      if (c.type === 'pick') { expect(c.options.filter((o) => o.correct)).toHaveLength(1) }
      if ('ref' in c && c.ref) expect(okRef(c.ref), JSON.stringify(c.ref)).toBe(true)
    }
    for (const r of [...l.refs, ...l.say.flatMap((s) => s.refs), ...l.say.flatMap((s) => s.elements.flatMap((e) => (e.ref ? [e.ref] : [])))]) expect(okRef(r), JSON.stringify(r)).toBe(true)
  })
  it('mix-ups cite open sources', () => { for (const m of mixups) { expect(okRef(m.ref), m.id).toBe(true); expect(['a', 'b']).toContain(m.right) } })
})
describe('paths', () => {
  it('only point at things that exist', () => {
    for (const p of paths) for (const i of p.stages.flatMap((s) => s.items)) {
      if (i.type === 'lesson') expect(lessons.map((l) => l.id)).toContain(i.id)
      if (i.type === 'scenario') expect(scenarios.has(i.id), i.id).toBe(true)
      if (i.type === 'drill') expect(DRILL_KINDS.map((d) => d.kind)).toContain(i.kind)
    }
  })
  it('moves on as things are done', () => {
    const p = paths[0]
    expect(whereOn(p, new Set()).item).toEqual({ type: 'trainer', id: 'first' })
    const done = doneItems([out({ scenarioId: 'warmup:first' }), out({ scenarioId: 'lesson:key' })], new Set())
    expect(whereOn(p, done).item).toEqual({ type: 'lesson', id: 'shape' }); expect(whereOn(p, done).done).toBe(2)
  })
})
