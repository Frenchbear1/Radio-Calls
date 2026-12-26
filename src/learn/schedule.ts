/**
 * When something comes back. An SM-2 style schedule: each clean recall multiplies the gap, a miss brings it back today.
 * Two changes from plain SM-2: recalls made early earn only part of the growth, and a call that has never gone wrong isn't tracked at all.
 */
import { DAY, type Recall } from './log.ts'

export interface Card {
  /** How fast the gap grows, 1.3 to 2.8 */
  ease: number
  /** Days. 0 = missed and not yet recalled */
  gap: number
  due: number
  last: number
  misses: number
  /** Last recall */
  recall: Recall
}
export const AGAIN = 10 * 60e3          // a miss is worth another go once other calls have been in between
export const KEEP_GAP = 60              // past two months it's learned; stop asking
const EARLY = 0.25 * DAY                // due from the evening before, so practising at a slightly earlier hour works
const at = (now: number, days: number) => now + days * DAY - EARLY
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export function review(card: Card | undefined, recall: Recall, now: number): Card | undefined {
  if (!card) {
    if (recall === 'clean') return undefined
    return recall === 'missed'
      ? { ease: 2.1, gap: 0, due: now + AGAIN, last: now, misses: 1, recall }
      : { ease: 2.3, gap: 1, due: at(now, 1), last: now, misses: 0, recall }
  }
  if (recall === 'missed') return { ...card, ease: clamp(card.ease - 0.2, 1.3, 2.8), gap: 0, due: now + AGAIN, last: now, misses: card.misses + 1, recall }
  if (card.gap === 0) return { ...card, gap: 1, due: at(now, 1), last: now, recall }
  if (recall === 'shaky') return { ...card, ease: clamp(card.ease - 0.1, 1.3, 2.8), due: at(now, card.gap), last: now, recall }
  const waited = (now - card.last) / DAY
  const grown = card.gap < 2 ? 3 : Math.max(card.gap, Math.min(waited, card.gap * 2)) * card.ease
  const share = now >= card.due ? 1 : clamp(waited / card.gap, 0, 1)
  const gap = card.gap + (grown - card.gap) * share
  // Early practice never brings the next one sooner, and barely pushes it out.
  return { ...card, ease: clamp(card.ease + 0.05 * share, 1.3, 2.8), gap, due: Math.max(card.due, at(now, gap)), last: now, recall }
}
export const learned = (c: Card) => c.gap >= KEEP_GAP
export const isDue = (c: Card, now: number) => !learned(c) && c.due <= now
/** Biggest slip first: how late it is, measured in its own gaps. A fresh miss outranks everything but the very late. */
export const urgency = (c: Card, now: number) => (now - c.due) / DAY / Math.max(0.5, c.gap) + (c.gap === 0 ? 1 : 0)
