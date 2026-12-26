/** The one input to everything in this folder: graded calls, oldest first. Mirrors CallResult in src/store/results.ts. */
export type SupportLevel = 'script' | 'keywords' | 'letters' | 'none'
export interface Outcome {
  scenarioId: string
  stepId: string
  at: number
  score: number
  pass: boolean
  statuses: ('hit' | 'wrong' | 'missing')[]
  kinds: string[]
  support: SupportLevel
  hint: boolean
  /** 1 = first go during this visit. Later goes come straight after seeing the answer, so they say little about memory. */
  attempt: number
  typed?: boolean
}
export const DAY = 864e5
export const callId = (o: Pick<Outcome, 'scenarioId' | 'stepId'>) => `${o.scenarioId}/${o.stepId}`
export const splitCallId = (id: string): { scenarioId: string; stepId: string } => { const n = id.lastIndexOf('/'); return { scenarioId: id.slice(0, n), stepId: id.slice(n + 1) } }

/** "drill:taxi" -> "drill". Library scenarios and planned flights have no prefix. */
export const sourceOf = (scenarioId: string): 'drill' | 'lesson' | 'copy' | 'ear' | 'warmup' | 'call' => {
  const m = /^(drill|lesson|copy|ear|warmup):/.exec(scenarioId)
  return (m?.[1] as 'drill' | undefined) ?? 'call'
}

/** missed = didn't pass. shaky = passed with help on screen or with parts left out. clean = from memory, nearly complete. */
export type Recall = 'missed' | 'shaky' | 'clean'
export const recallOf = (o: Outcome): Recall => !o.pass ? 'missed' : o.support !== 'none' || o.hint || o.score < 90 ? 'shaky' : 'clean'
