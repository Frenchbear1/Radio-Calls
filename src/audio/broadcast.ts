/** Shorter ways to say a weather broadcast when nobody has recorded the airport's full name. Best first. */
export function shorterBroadcasts(text: string): string[] {
  const m = /^(.+?) (information [A-Z],|automated weather observation,)/.exec(text)
  if (!m) return []
  const rest = text.slice(m[1].length + 1)
  const first = m[1].split(/\s*[/(]\s*|\s+-\s+|-(?=[A-Z])|\s+At\s+(?=[A-Z])/)[0].trim()
  const named = first && first !== m[1] ? [/\b(Airport|Field|Base)$/.test(first) ? first : `${first} Airport`] : []
  return [...named.map(n => `${n} ${rest}`), rest]
}
