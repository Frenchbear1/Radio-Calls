import type React from 'react'
import { useEffect, useState } from 'react'
import type { RefTable } from '../../content'
import { isVoiced } from '../../audio'
import { RefLink, toast } from '../kit'
import { audio } from '../session/deps'
import { useStore } from '../../store'

/** What gets recorded for one key: the word for a letter, the digit itself for a digit. */
const lineOf = (t: RefTable, i: number) => ({ text: t.rows[i]?.[t.columns[t.id === 'digits' ? 0 : 1].key] ?? '', role: 'tower' as const, station: 'Reference' })

/** A column of short values keeps its words whole; the long ones share the rest. */
const short = (t: RefTable, c: RefTable['columns'][number]) => c.label.length <= 16 && t.rows.every((r) => (r[c.key] ?? '').length <= 16) ? 'rf-short' : undefined

export function TableView({ t, heading }: { t: RefTable; heading: boolean }) {
  const keys = t.id === 'phonetic-alphabet' || t.id === 'digits'
  const [heard, setHeard] = useState(false)
  useEffect(() => { if (keys) void isVoiced(lineOf(t, 1)).then(setHeard) }, [t, keys])
  return (
    <section className={`rf-table ${t.columns.length > 2 ? 'rf-wide' : ''}`}>
      {heading && <h2>{t.title}</h2>}
      <p>{t.intro}{heard ? ' Tap one to hear it.' : ''}</p>
      {keys ? <Keys t={t} heard={heard} /> : t.layout === 'steps' ? <Steps t={t} /> : (
        <table>
          <thead><tr>{t.columns.map((c) => <th key={c.key} scope="col" className={short(t, c)}>{c.label}</th>)}</tr></thead>
          <tbody>{t.rows.map((r, i) => <tr key={i}>{t.columns.map((c, n) => <td key={c.key} data-label={c.label} className={short(t, c)}>{n === 0 && t.id === 'light-gun' && <Lamp text={r[c.key]} />}{r[c.key]}</td>)}</tr>)}</tbody>
        </table>
      )}
      {t.notes && t.notes.length > 0 && <ul className="rf-notes">{t.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <div className="rf-refs">{t.refs.map((r) => <RefLink key={r.url + r.para} source={r} />)}</div>
    </section>
  )
}

function Steps({ t }: { t: RefTable }) {
  const [a, ...rest] = /^\d+$/.test(t.rows[0]?.[t.columns[0].key] ?? '') ? t.columns.slice(1) : t.columns // the list numbers itself
  // wide: one line per step, columns lined up; narrow: stacked under the name
  return <ol className="rf-steps" style={{ '--n': rest.length } as React.CSSProperties}>{t.rows.map((r, i) => <li key={i}><b>{r[a.key]}</b>{rest.map((c) => <p key={c.key} data-none={!r[c.key] || undefined} className={short(t, c)}>{rest.length > 1 && <small>{c.label}</small>}{r[c.key]}</p>)}</li>)}</ol>
}

function Lamp({ text }: { text: string }) {
  const s = text.toLowerCase()
  const c = s.includes('red') && s.includes('green') ? 'both' : s.includes('green') ? 'green' : s.includes('red') ? 'red' : s.includes('white') ? 'white' : null
  return c && <span className="rf-lamp" data-c={c} data-f={s.includes('flash') || c === 'both' ? '' : undefined} aria-hidden="true" />
}

/** Letters and digits as keys that say themselves. */
function Keys({ t, heard }: { t: RefTable; heard: boolean }) {
  const [on, setOn] = useState<number | null>(null)
  const rate = useStore((s) => s.settings.rate)
  const [a, b, c] = t.columns
  const hear = async (i: number) => {
    audio.stopSpeaking(); setOn(i)
    try {
      await audio.unlockAudio()
      const { voiced } = await audio.speak(lineOf(t, i), { rate })
      if (!voiced) toast('There’s no recording of that one yet')
    } catch { toast('The sound didn’t play. Check that your device isn’t muted.') }
    setOn((n) => (n === i ? null : n))
  }
  return <div className="rf-keys">{t.rows.map((r, i) => (
    <button key={i} type="button" className="rf-key" disabled={!heard} data-on={on === i || undefined} onClick={() => void hear(i)}><b>{r[a.key]}</b><span>{r[b.key]}{c && r[c.key] && <small>{r[c.key]}</small>}</span></button>
  ))}</div>
}
