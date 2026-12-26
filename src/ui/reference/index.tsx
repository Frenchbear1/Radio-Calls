import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { loadPhrases, loadSources, loadTables, type Phrase, type PhraseGroup, type RefTable, type Source } from '../../content'
import { Button, Empty, Icon, RefLink, Row, Screen, SearchField, TextButton } from '../kit'
import { useRoute } from '../shell/router'
import { GROUPS, TOPICS } from './topics'
import { TableView } from './Tables'
import '../library/library.css'
import './reference.css'

function useLoad<T>(get: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => { setFailed(false); get().then(setData, () => setFailed(true)) }
  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps
  return { data, failed, load }
}
const Failed = ({ retry }: { retry: () => void }) => <Empty title="This page didn’t download" action={<Button look="primary" onClick={retry}>Try again</Button>}>{navigator.onLine ? 'Something interrupted it.' : 'You’re offline. Connect once and it will be saved on this device.'}</Empty>
const back = { label: 'Reference', to: '/reference' }

export default function Reference({ params }: { params: string[] }) {
  if (!params[0]) return <Index />
  if (params[0] === 'phrases') return <Phrases />
  if (params[0] === 'sources') return <Sources />
  const topic = TOPICS.find((t) => t.id === params[0])
  if (!topic) return <Screen title="No page by that name" back={back}><Empty title="It may have moved" action={<Button href="#/reference">Open the reference</Button>} /></Screen>
  return <Tables title={topic.title} ids={topic.tables} />
}

/* ---------- index and search ---------- */
const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean)
const has = (hay: string, w: string[]) => { const h = hay.toLowerCase(); return w.every((x) => h.includes(x)) }

function rankPhrases(list: Phrase[], q: string) {
  const w = words(q), s = q.toLowerCase().trim()
  return list.filter((p) => has(`${p.phrase} ${p.meaning} ${p.when} ${p.example.text}`, w))
    .sort((a, b) => score(b) - score(a))
  function score(p: Phrase) { const t = p.phrase.toLowerCase(); return t === s ? 4 : t.startsWith(s) ? 3 : t.includes(s) ? 2 : has(t, w) ? 1 : 0 }
}

function Index() {
  const [q, setQ] = useState('')
  const query = useDeferredValue(q.trim())
  const phrases = useLoad(loadPhrases), tables = useLoad(loadTables), sources = useLoad(loadSources)
  const hits = useMemo(() => {
    if (!query) return null
    const w = words(query)
    return {
      phrases: rankPhrases(phrases.data ?? [], query).slice(0, 25),
      rows: (tables.data ?? []).flatMap((t) => t.rows.filter((r) => has(Object.values(r).join(' '), w)).map((r) => ({ t, r }))).slice(0, 15),
      pages: (sources.data ?? []).flatMap((s) => [
        ...(s.status !== 'unavailable' && has(`${s.title} ${s.short} ${s.goodFor}`, w) ? [{ title: s.title, detail: s.edition, url: s.url }] : []),
        ...s.sections.filter((x) => x.status !== 'unavailable' && has(`${s.short} ${x.id} ${x.title} ${x.paragraphs?.map((p) => `${p.id} ${p.title}`).join(' ') ?? ''}`, w)).map((x) => ({ title: `${s.short} ${x.id}`, detail: x.title, url: x.url })),
      ]).slice(0, 15),
    }
  }, [query, phrases.data, tables.data, sources.data])
  const none = hits && !hits.phrases.length && !hits.rows.length && !hits.pages.length
  const busy = !!hits && [phrases, tables, sources].some((x) => !x.data && !x.failed)
  const topicOf = (t: RefTable) => TOPICS.find((x) => x.tables.includes(t.id))
  return (
    <Screen title="Reference">
      <div className="rf-find"><SearchField label="Search the reference" placeholder="Line up and wait, 7600, 91.185" value={q} onChange={setQ} /></div>
      {!hits ? GROUPS.map((g) => (
        <section key={g.title} className="rf-group"><h2>{g.title}</h2>
          <ul className="k-rows">{g.topics.map((t) => <li key={t.id}><Row href={`#/reference/${t.id}`} title={t.title} detail={t.detail} trailing={<Icon name="forward" />} /></li>)}</ul>
        </section>
      )) : none && !busy ? <Empty title={`Nothing matches “${query}”`} action={<Button onClick={() => setQ('')}>Clear search</Button>}>Try a phrase, a code, or a rule number like 91.123.</Empty> : <>
        {hits.phrases.length > 0 && <section className="rf-group"><h2>Phrases</h2>{hits.phrases.map((p) => <PhraseItem key={p.id} p={p} />)}</section>}
        {hits.rows.length > 0 && <section className="rf-group"><h2>Tables</h2><ul className="k-rows">{hits.rows.map(({ t, r }, i) => {
          const [a, ...rest] = t.columns.map((c) => r[c.key]).filter(Boolean)
          return <li key={i}><Row href={`#/reference/${topicOf(t)?.id ?? ''}`} title={a} detail={<>{t.title}: {rest.join(', ')}</>} /></li>
        })}</ul></section>}
        {hits.pages.length > 0 && <section className="rf-group"><h2>FAA pages</h2><div className="rf-secs">{hits.pages.map((p, i) => <a key={i} href={p.url} target="_blank" rel="noreferrer"><b>{p.title}</b><span>{p.detail}<span className="sr-only">, opens in a new tab</span></span></a>)}</div></section>}
      </>}
    </Screen>
  )
}

/* ---------- phrases ---------- */
const GROUP_NAMES: Record<PhraseGroup, string> = {
  basics: 'Basics', ground: 'On the ground', 'takeoff-landing': 'Takeoff and landing', 'pattern-ctaf': 'Pattern and CTAF', 'altitude-speed': 'Altitude and speed', 'heading-route': 'Heading and route',
  clearance: 'Clearances', 'radar-traffic': 'Radar and traffic', 'airspace-vfr': 'Airspace and VFR', approach: 'Approach', holding: 'Holding', weather: 'Weather', emergency: 'Emergency', 'airline-oceanic': 'Airline and oceanic',
}
const BY = { pilot: 'Pilot says', atc: 'Controller says', both: 'Either says' }

function PhraseItem({ p, open, names }: { p: Phrase; open?: boolean; names?: Map<string, string> }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => { if (open && ref.current) { ref.current.open = true; ref.current.scrollIntoView({ block: 'center' }) } }, [open])
  return (
    <details className="rf-ph" ref={ref}>
      <summary><b>{p.phrase}</b><span className="rf-by">{!p.standard && <span className="rf-not">Not standard</span>}{BY[p.saidBy]}</span><p>{p.meaning}</p></summary>
      <div className="rf-in">
        <p className="rf-say" data-by={p.example.by}><small>{p.example.by === 'pilot' ? 'Pilot' : 'Controller'}</small>{p.example.text}</p>
        <dl><div><dt>When</dt><dd>{p.when}</dd></div>{p.mistake && <div><dt>Common mistake</dt><dd>{p.mistake}</dd></div>}</dl>
        <div className="rf-foot"><RefLink source={p.ref} />{names && p.seeAlso?.filter((id) => names.has(id)).map((id) => <a key={id} href={`#/reference/phrases?open=${id}`}>{names.get(id)}</a>)}</div>
      </div>
    </details>
  )
}

function Phrases() {
  const { data, failed, load } = useLoad(loadPhrases)
  const want = useRoute().query.get('open')
  const [q, setQ] = useState('')
  const [by, setBy] = useState<'' | 'pilot' | 'atc'>('')
  const query = useDeferredValue(q.trim())
  useEffect(() => { if (want) { setQ(''); setBy('') } }, [want])
  const names = useMemo(() => new Map(data?.map((p) => [p.id, p.phrase])), [data])
  const list = useMemo(() => { const l = (data ?? []).filter((p) => !by || p.saidBy === by || p.saidBy === 'both'); return query ? rankPhrases(l, query) : l }, [data, by, query])
  const item = (p: Phrase) => <PhraseItem key={p.id} p={p} names={names} open={p.id === want} />
  return (
    <Screen title="Phrases" back={back}>
      {failed ? <Failed retry={load} /> : <>
        <div className="rf-find"><SearchField label="Search phrases" placeholder="Unable, minimum fuel" value={q} onChange={setQ} />
          <div className="lib-narrow"><label className="lib-select"><span className="sr-only">Who says it</span><select value={by} onChange={(e) => setBy(e.target.value as '' | 'pilot' | 'atc')}><option value="">Everyone</option><option value="pilot">Pilots say</option><option value="atc">Controllers say</option></select><Icon name="down" size={18} /></label></div>
        </div>
        {!data ? <div aria-busy="true" style={{ minHeight: 400 }} /> : list.length === 0 ? <Empty title={`Nothing matches “${query}”`} action={<Button onClick={() => { setQ(''); setBy('') }}>Clear search</Button>} />
          : query ? list.map(item) : (Object.keys(GROUP_NAMES) as PhraseGroup[]).map((g) => {
            const items = list.filter((p) => p.group === g)
            return items.length > 0 && <section key={g} className="rf-phrases" style={want && items.some((p) => p.id === want) ? { contentVisibility: 'visible' } : undefined}><h2>{GROUP_NAMES[g]}</h2>{items.map(item)}</section>
          })}
      </>}
    </Screen>
  )
}

/* ---------- tables and sources ---------- */
function Tables({ title, ids }: { title: string; ids: string[] }) {
  const { data, failed, load } = useLoad(loadTables)
  const list = ids.map((id) => data?.find((t) => t.id === id)).filter((t): t is RefTable => !!t)
  let body: ReactNode = <div aria-busy="true" style={{ minHeight: 400 }} />
  if (failed) body = <Failed retry={load} />
  else if (data) body = list.length ? list.map((t) => <TableView key={t.id} t={t} heading={list.length > 1} />) : <Empty title="This page isn’t written yet" action={<TextButton href="#/reference">Back to the reference</TextButton>} />
  return <Screen title={title} back={back}>{body}</Screen>
}

const KINDS: { title: string; kinds: Source['kind'][] }[] = [
  { title: 'Manuals and orders', kinds: ['manual', 'order'] }, { title: 'Regulations', kinds: ['regulation'] }, { title: 'Advisory circulars', kinds: ['advisory-circular'] },
  { title: 'Handbooks', kinds: ['handbook', 'guide'] }, { title: 'Test standards', kinds: ['standard'] }, { title: 'Tools, video and newsletters', kinds: ['tool', 'web', 'video', 'newsletter'] },
]
function Sources() {
  const { data, failed, load } = useLoad(loadSources)
  return (
    <Screen title="Sources" back={back} intro="Every scenario cites these. Links open the page itself in a new tab.">
      {failed ? <Failed retry={load} /> : !data ? <div aria-busy="true" style={{ minHeight: 400 }} /> : KINDS.map((k) => {
        const list = data.filter((s) => k.kinds.includes(s.kind))
        return list.length > 0 && <section key={k.title} className="rf-group"><h2>{k.title}</h2><div className="rf-srcs">{list.map((s) => <SourceItem key={s.key} s={s} />)}</div></section>
      })}
    </Screen>
  )
}
function SourceItem({ s }: { s: Source }) {
  const secs = s.sections.filter((x) => x.status !== 'unavailable')
  return (
    <article className="rf-src">
      <h3>{s.status === 'unavailable' ? s.title : <a href={s.url} target="_blank" rel="noreferrer">{s.title}<Icon name="link" size={16} /><span className="sr-only">, opens in a new tab</span></a>}</h3>
      <p>{s.goodFor}</p>
      {!/^not stated/i.test(s.edition) && <p className="rf-ed">{s.edition}</p>}
      {s.usOnly === false && <p className="rf-ed">International or oceanic. Not US domestic phraseology.</p>}
      {s.status === 'unavailable' && <p className="rf-ed">We couldn’t open this page to check it, so it isn’t linked.</p>}
      {secs.length > 0 && <details><summary>{secs.length === 1 ? 'Open the section' : `Open one of ${secs.length} sections`}</summary>
        <div className="rf-secs">{secs.map((x) => <a key={x.id + x.url} href={x.url} target="_blank" rel="noreferrer"><b>{x.id}</b><span>{x.title}<span className="sr-only">, opens in a new tab</span></span></a>)}</div></details>}
    </article>
  )
}
