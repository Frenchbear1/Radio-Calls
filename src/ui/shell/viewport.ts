/**
 * Keeps the app inside the part of the screen you can see.
 * iOS slides the keyboard over the page without resizing it, so the app's height follows visualViewport,
 * and the field you tapped is brought into the middle of what's left. The page itself never zooms.
 */
const typing = (e: Element | null): e is HTMLElement =>
  !!e && e.matches('input:not([type=radio],[type=checkbox],[type=range],[type=file],[type=button]), textarea, [contenteditable=true]')

/** Nearest ancestor that really scrolls. */
function scroller(e: HTMLElement) {
  for (let p = e.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p
  }
  return null
}

function reveal() {
  const e = document.activeElement
  if (!typing(e)) return
  const box = scroller(e)
  if (!box) return
  const field = (e.closest('.k-field, label') ?? e).getBoundingClientRect(), b = box.getBoundingClientRect()
  // whole field in the middle; if it's taller than the space, keep the input itself in view
  const f = field.height < b.height ? field : e.getBoundingClientRect()
  const by = f.top + f.height / 2 - (b.top + b.height / 2)
  if (Math.abs(by) > 4) box.scrollTop += by
}

export function watchViewport(): () => void {
  const root = document.documentElement, vv = window.visualViewport
  let full = vv ? Math.max(innerHeight, vv.height) : innerHeight, wide = innerWidth, raf = 0
  const fit = () => {
    if (!vv) return
    if (innerWidth !== wide) { wide = innerWidth; full = Math.max(innerHeight, vv.height) }
    full = Math.max(full, innerHeight, vv.height)
    // Android resizes the window, iOS only the visual viewport: compare with the tallest seen at this width
    const kb = typing(document.activeElement) && full - vv.height > 120
    root.style.setProperty('--app-h', innerHeight - vv.height > 40 ? `${Math.round(vv.height)}px` : '100%')
    root.toggleAttribute('data-keyboard', kb)
    if (vv.offsetTop || scrollY) scrollTo(0, 0)
    cancelAnimationFrame(raf); raf = requestAnimationFrame(reveal)
  }
  let late: number[] = []
  const focus = () => { late.forEach(clearTimeout); late = [60, 350, 700].map((ms) => window.setTimeout(fit, ms)) }
  // Pinch and double-tap are for the chart only. touch-action in base.css does the work; older iPads also need this.
  const stop = (e: Event) => e.preventDefault()
  let last = 0
  const tap = (e: TouchEvent) => {
    const now = e.timeStamp, el = e.target as Element
    if (now - last < 320 && e.cancelable && !el.closest?.('button, a, input, textarea, select, label, summary, canvas, [role=button]')) e.preventDefault()
    last = now
  }
  vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit)
  document.addEventListener('focusin', focus); document.addEventListener('focusout', focus)
  document.addEventListener('gesturestart', stop, { passive: false }); document.addEventListener('gesturechange', stop, { passive: false })
  document.addEventListener('touchend', tap, { passive: false })
  fit()
  return () => {
    late.forEach(clearTimeout); cancelAnimationFrame(raf)
    vv?.removeEventListener('resize', fit); vv?.removeEventListener('scroll', fit)
    document.removeEventListener('focusin', focus); document.removeEventListener('focusout', focus)
    document.removeEventListener('gesturestart', stop); document.removeEventListener('gesturechange', stop)
    document.removeEventListener('touchend', tap)
  }
}
