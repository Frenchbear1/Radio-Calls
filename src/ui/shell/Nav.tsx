import { useState } from 'react'
import { Icon, Row, Sheet, type IconName } from '../kit'
import type { ScreenName } from './router'

const MAIN: { name: ScreenName; label: string; icon: IconName; href: string }[] = [
  { name: 'home', label: 'Home', icon: 'home', href: '#/' },
  { name: 'learn', label: 'Learn', icon: 'learn', href: '#/learn' },
  { name: 'scenarios', label: 'Scenarios', icon: 'scenarios', href: '#/scenarios' },
  { name: 'plan', label: 'Plan', icon: 'plan', href: '#/plan' },
]
const REST: typeof MAIN = [
  { name: 'drills', label: 'Drills', icon: 'drills', href: '#/drills' },
  { name: 'reference', label: 'Reference', icon: 'reference', href: '#/reference' },
  { name: 'progress', label: 'Progress', icon: 'progress', href: '#/progress' },
  { name: 'settings', label: 'Settings', icon: 'settings', href: '#/settings' },
]
const about: Partial<Record<ScreenName, string>> = { drills: 'Readbacks one after another', reference: 'Phraseology, light signals, and the rules behind them', progress: 'Scores and what to practice next', settings: 'Your N-number, captions, voice and theme' }

/** Tabs along the bottom on phones, a rail on the left everywhere else. */
export function Nav({ now }: { now: ScreenName }) {
  const [more, setMore] = useState(false)
  const inRest = REST.some((r) => r.name === now)
  const link = (i: (typeof MAIN)[number], cls = '') => (
    <a key={i.name} href={i.href} className={`nav-item ${cls}`} aria-current={now === i.name ? 'page' : undefined}><Icon name={i.icon} size={24} /><span>{i.label}</span></a>
  )
  return (
    <nav className="nav" aria-label="Main">
      <a className="nav-mark" href="#/" aria-label="Radio Calls home"><Wordmark /></a>
      {MAIN.map((i) => link(i))}
      {REST.map((i) => link(i, 'nav-rest'))}
      <button type="button" className="nav-item nav-more" data-on={inRest || undefined} aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="more" size={24} /><span>More</span></button>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <ul className="k-rows" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMore(false) }}>
          {REST.map((r) => <li key={r.name}><Row href={r.href} leading={<Icon name={r.icon} size={24} />} title={r.label} detail={about[r.name]} current={now === r.name} /></li>)}
        </ul>
      </Sheet>
    </nav>
  )
}

/** Microphone between their voice (blue) and yours (magenta). */
export function Wordmark() {
  return (
    <span className="wordmark">
      <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" fill="none" strokeWidth="3" strokeLinecap="round">
        <rect x="16" y="8" width="8" height="15" rx="4" fill="var(--ink)" />
        <path d="M12.500 19.500a7.500 7.500 0 0015 0M20 27v5M16 32h8" stroke="var(--ink)" strokeWidth="2.600" />
        <path d="M8 10a13 13 0 000 14" stroke="var(--them)" />
        <path d="M32 10a13 13 0 010 14" stroke="var(--you)" />
      </svg>
      <span>Radio Calls</span>
    </span>
  )
}
