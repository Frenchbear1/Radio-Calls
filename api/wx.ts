/**
 * GET /api/wx?ids=KAPF,KSRQ  ->  { stations: [...], source, fetched }
 * Vercel function. aviationweather.gov sends no CORS headers, so the browser can't ask it directly.
 * Each station is the service's own METAR object, trimmed to the fields the planner reads.
 */
const KEEP = ['icaoId', 'reportTime', 'rawOb', 'rawTaf', 'temp', 'dewp', 'wspd', 'visib', 'wxString', 'altim', 'clouds', 'fltCat', 'name'] as const

const json = (status: number, body: unknown, cache: string) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'x-content-type-options': 'nosniff' } })

export async function GET(request: Request): Promise<Response> {
  const raw = new URL(request.url).searchParams.get('ids') ?? ''
  const ids = [...new Set(raw.toUpperCase().split(',').map(s => s.trim()).filter(Boolean))].sort()
  if (!ids.length || ids.length > 6 || ids.some(i => !/^[A-Z][A-Z0-9]{3}$/.test(i))) return json(400, { error: 'Send 1 to 6 four-letter station identifiers, like ids=KAPF,KSRQ.' }, 'no-store')
  try {
    const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${ids.join(',')}&format=json&taf=true`, { headers: { 'user-agent': 'radio-practice-weather-proxy' }, signal: AbortSignal.timeout(6000) })
    // 204 = none of these stations reports
    if (r.status !== 204 && !r.ok) throw new Error(`HTTP ${r.status}`)
    const text = r.status === 204 ? '' : await r.text()
    const list: unknown = text ? JSON.parse(text) : []
    if (!Array.isArray(list)) throw new Error('Unexpected reply')
    const stations = list.filter(m => m && ids.includes(m.icaoId)).map(m => Object.fromEntries(KEEP.filter(k => k in m).map(k => [k, m[k]])))
    return json(200, { stations, source: 'aviationweather.gov', fetched: new Date().toISOString() }, 'public, max-age=60, s-maxage=300, stale-while-revalidate=600')
  } catch {
    return json(502, { error: "Couldn't reach the weather service." }, 'no-store')
  }
}
