import type { ReactNode } from 'react'
import { IconButton } from './controls'
import { go } from '../shell/router'

/**
 * Page frame for every screen that isn't the radio. Owns the scrolling, safe areas and measure.
 * `aside` sits beside the content from 1000px of available width and under it below that.
 */
export function Screen({ title, intro, actions, back, aside, wide, children }: {
  title: string; intro?: ReactNode; actions?: ReactNode; back?: { label: string; to: string }; aside?: ReactNode; wide?: boolean; children?: ReactNode
}) {
  return (
    <div className="k-screen">
      <div className={`k-screen-in ${wide || aside ? 'k-screen-wide' : ''}`}>
        <header className="k-screen-head">
          {back && <IconButton icon="back" label={back.label} onClick={() => go(back.to)} className="k-screen-back" />}
          <div className="k-screen-title"><h1 tabIndex={-1}>{title}</h1>{actions && <div className="k-screen-actions">{actions}</div>}</div>
          {intro && <p className="k-screen-intro">{intro}</p>}
        </header>
        {aside ? <div className="k-screen-split"><div>{children}</div><aside>{aside}</aside></div> : children}
      </div>
    </div>
  )
}

/** Nothing here yet: say what goes here and how to start. */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="k-empty"><h2>{title}</h2>{children && <p>{children}</p>}{action}</div>
}
