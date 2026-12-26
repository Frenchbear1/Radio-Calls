import { Component, lazy, Suspense, useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { useRoute, type ScreenName } from './ui/shell/router'
import { useApplyTheme } from './ui/shell/theme'
import { Nav } from './ui/shell/Nav'
import { UpdatePrompt } from './ui/shell/Update'
import Missing from './ui/shell/Missing'
import { Button, toast, ToastHost } from './ui/kit'
import { useStore } from './store'

export interface ScreenProps { params: string[] }
type Mod = { default: ComponentType<ScreenProps> }

/* A glob instead of import(): a screen that doesn't exist yet falls back instead of breaking the build. */
const files = import.meta.glob<Mod>('./ui/*/index.tsx')
const screen = (folder: string, title: string) => lazy(async (): Promise<Mod> => {
  const load = files[`./ui/${folder}/index.tsx`]
  return load ? load() : { default: () => <Missing what={title} /> }
})
const Home = screen('home', 'Home')
const Welcome = screen('welcome', 'Welcome')
const Fly = lazy(() => import('./ui/session/Fly'))
const Drills = lazy(() => import('./ui/session/Drills'))
const screens: Record<Exclude<ScreenName, 'home' | 'fly' | 'drills'>, ComponentType<ScreenProps>> = {
  scenarios: screen('library', 'The scenario list'), learn: screen('learn', 'Learn'), plan: screen('plan', 'Flight planning'), reference: screen('reference', 'The reference'),
  progress: screen('progress', 'Progress'), settings: screen('settings', 'Settings'),
}
const titles: Record<ScreenName, string> = { home: 'Radio Calls', scenarios: 'Scenarios', fly: 'Flight', drills: 'Drills', learn: 'Learn', plan: 'Plan', reference: 'Reference', progress: 'Progress', settings: 'Settings' }

export default function App() {
  useApplyTheme()
  const route = useRoute()
  const onboarded = useStore((s) => s.onboarded)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)

  useEffect(() => {
    document.title = route.name === 'home' ? 'Radio Calls' : `${titles[route.name]} | Radio Calls`
    if (first.current) { first.current = false; return }
    main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }, [route.name])
  useEffect(() => {
    const f = () => toast('This browser won’t save your progress. Private browsing or full storage can cause that.')
    addEventListener('radiocalls:unsaved', f)
    return () => removeEventListener('radiocalls:unsaved', f)
  }, [])

  // iOS lays the keyboard over the page instead of resizing it. Follow what's really visible.
  useEffect(() => {
    const vv = visualViewport
    if (!vv) return
    const f = () => {
      const kb = innerHeight - vv.height > 120 && vv.scale < 1.05
      document.documentElement.style.setProperty('--app-h', kb ? `${Math.round(vv.height)}px` : '100%')
      document.documentElement.toggleAttribute('data-keyboard', kb)
      if (kb) scrollTo(0, 0)
    }
    vv.addEventListener('resize', f); vv.addEventListener('scroll', f)
    return () => { vv.removeEventListener('resize', f); vv.removeEventListener('scroll', f) }
  }, [])

  const welcome = route.name === 'home' && !onboarded
  const full = route.name === 'fly' || welcome || ((route.name === 'drills' || route.name === 'learn') && route.params.length > 0)
  const Body = welcome ? Welcome : route.name === 'home' ? Home : route.name === 'fly' ? Fly : route.name === 'drills' ? Drills : screens[route.name]
  return (
    <div className={full ? 'app app-full' : 'app'}>
      <main ref={main} className="app-main">
        <Guard key={route.name + route.params[0]}>
          <Suspense fallback={<div className="wait" aria-busy="true" />}><Body params={route.params} /></Suspense>
        </Guard>
      </main>
      {!full && <Nav now={route.name} />}
      <ToastHost />
      <UpdatePrompt />
    </div>
  )
}

/** One broken screen never takes the app down. */
class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  componentDidCatch(e: unknown) { console.error(e) }
  render() {
    if (!this.state.bad) return this.props.children
    return (
      <div className="wait"><h1>This page didn’t open</h1><p>{navigator.onLine ? 'Your progress is safe. Reload to try again.' : 'You’re offline and this part hasn’t been saved on this device yet. Connect once to open it.'}</p>
        <Button look="primary" onClick={() => location.reload()}>Reload</Button></div>
    )
  }
}
