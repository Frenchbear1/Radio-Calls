import { useEffect } from 'react'
import { create } from 'zustand'

interface T { id: number; text: string; action?: { label: string; run: () => void } }
const useToasts = create<{ now: T | null }>(() => ({ now: null }))
let n = 0
/** One line about what just happened. Replaces the previous one. */
export function toast(text: string, action?: T['action']) { useToasts.setState({ now: { id: ++n, text, action } }) }

export function ToastHost() {
  const now = useToasts((s) => s.now)
  useEffect(() => {
    if (!now) return
    const t = setTimeout(() => useToasts.setState((s) => (s.now?.id === now.id ? { now: null } : s)), now.action ? 7000 : 3800)
    return () => clearTimeout(t)
  }, [now])
  return (
    <div className="k-toasts" role="status" aria-live="polite">
      {now && <div key={now.id} className="k-toast"><span>{now.text}</span>
        {now.action && <button type="button" onClick={() => { now.action!.run(); useToasts.setState({ now: null }) }}>{now.action.label}</button>}</div>}
    </div>
  )
}
