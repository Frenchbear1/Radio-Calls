import type { AircraftState, HearStep, Level, Ref, TalkStep } from '../core/types.ts'

export type Part = 'who' | 'you' | 'where' | 'want' | 'info' | 'what'
export interface Segment { text: string; part: Part; /** Shown when tapped */ note: string }
/** One idea per screen. */
export type Card =
  | { type: 'idea'; title: string; body: string; /** Memory hook */ hook?: string; example?: { by: 'them' | 'you'; station: string; text: string }[]; ref?: Ref }
  | { type: 'shape'; title: string; body: string; to: string; segments: Segment[]; ref?: Ref }
  | { type: 'order'; title: string; segments: { text: string; part: Part }[]; why: string }
  | { type: 'pick'; title: string; situation?: string; hear?: { station: string; text: string }; options: { text: string; correct: boolean; why: string }[]; ref?: Ref }
/** The end of every lesson: the same thing, out loud, on the radio. */
export type Say = TalkStep & { hear?: Omit<HearStep, 'type' | 'id'>[] }
export interface Lesson {
  id: string; title: string; summary: string; level: Level
  aircraft: { callsign: string; short?: string; type: string; icon: 'single' | 'twin' | 'jet'; customisable: boolean }
  place: { airport: string; name: string; zoom: number; chart: 'sectional' | 'ifr-low'; state: AircraftState }
  cards: Card[]; say: Say[]; refs: Ref[]
}
export type PathItem =
  | { type: 'lesson'; id: string } | { type: 'scenario'; id: string } | { type: 'drill'; kind: string }
  | { type: 'trainer'; id: 'first' | 'copy' | 'ear' | 'mixups' }
export interface Stage { id: string; title: string; aim: string; items: PathItem[] }
export interface Path { level: Level; title: string; intro: string; stages: Stage[] }

export const itemKey = (i: PathItem) => `${i.type}:${i.type === 'drill' ? i.kind : i.id}`
export const itemHref = (i: PathItem) =>
  i.type === 'lesson' ? `#/learn/lesson/${i.id}` : i.type === 'scenario' ? `#/fly/${i.id}` : i.type === 'drill' ? `#/drills/${i.kind}` : `#/learn/${i.id}`
