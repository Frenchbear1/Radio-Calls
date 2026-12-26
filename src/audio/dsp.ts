/** Sample-level helpers. Plain arrays in and out. */

/** Where the sound starts and stops, ignoring encoder padding. The floor is low so the "t" of "eight" survives. */
export function edges(x: Float32Array, rate: number, floor = 0.005, pad = 0.008): [number, number] {
  let peak = 0
  for (let i = 0; i < x.length; i += 2) { const v = Math.abs(x[i]); if (v > peak) peak = v }
  const t = peak * floor + 1e-5, p = Math.round(pad * rate)
  let a = 0, b = x.length - 1
  while (a < b && Math.abs(x[a]) < t) a++
  while (b > a && Math.abs(x[b]) < t) b--
  return [Math.max(0, a - p), Math.min(x.length, b + p * 3)]
}

/** Put pieces end to end with the given silences (ms) after each. */
export function join(parts: { data: Float32Array; gap: number }[], rate: number): Float32Array {
  const cut = parts.map(p => { const [a, b] = edges(p.data, rate); return p.data.subarray(a, b) })
  const gaps = parts.map(p => Math.round(p.gap / 1000 * rate))
  const out = new Float32Array(cut.reduce((n, c, i) => n + c.length + gaps[i], 0))
  const f = Math.max(1, Math.round(0.004 * rate))
  let at = 0
  cut.forEach((c, i) => {
    out.set(c, at)
    for (let k = 0; k < f && k < c.length; k++) { out[at + k] *= k / f; out[at + c.length - 1 - k] *= k / f }
    at += c.length + gaps[i]
  })
  return out
}

/** Slower or faster without changing pitch (WSOLA). speed 0.8 = slower. */
export function stretch(x: Float32Array, rate: number, speed: number): Float32Array {
  if (Math.abs(speed - 1) < 0.02) return x
  const win = Math.round(0.03 * rate) & ~1, hop = win / 2, seek = Math.round(0.009 * rate), step = 4
  if (x.length < win * 3) return x
  const n = Math.floor(x.length / speed), out = new Float32Array(n + win), w = new Float32Array(win)
  for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win)
  let prev = 0
  for (let o = 0; o + win < out.length; o += hop) {
    const ideal = Math.round(o * speed)
    let pick = ideal
    if (o > 0) {
      const target = prev + hop
      let bestScore = -Infinity
      for (let d = -seek; d <= seek; d += step) {
        const c = ideal + d
        if (c < 0 || c + hop >= x.length || target + hop >= x.length) continue
        let s = 0
        for (let i = 0; i < hop; i += step) s += x[c + i] * x[target + i]
        if (s > bestScore) { bestScore = s; pick = c }
      }
    }
    if (pick + win >= x.length) break
    for (let i = 0; i < win; i++) out[o + i] += x[pick + i] * (o === 0 && i < hop ? 1 : w[i])
    prev = pick
  }
  return out.subarray(0, n)
}

/** Bring a home recording to the same loudness as everything else. */
export function level(x: Float32Array, target = 0.11): Float32Array {
  let peak = 0
  for (const v of x) if (Math.abs(v) > peak) peak = Math.abs(v)
  if (peak < 1e-4) return x
  let s = 0, n = 0
  for (const v of x) if (Math.abs(v) > peak * 0.03) { s += v * v; n++ }
  const g = Math.min(20, target / (Math.sqrt(s / Math.max(1, n)) || 1))
  const out = new Float32Array(x.length)
  for (let i = 0; i < x.length; i++) out[i] = Math.tanh(x[i] * g * 1.05) / 1.05
  return out
}
