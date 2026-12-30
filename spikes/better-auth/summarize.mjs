import { readFileSync } from 'node:fs'
const [tailPath, loadPath] = process.argv.slice(2)
const read = path => readFileSync(path, 'utf8')

// Wrangler can concatenate pretty-printed objects. Ignore braces inside strings.
function* events(text) {
  let start = 0, depth = 0, string = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (string && ch === '\\') { i++; continue }
    if (ch === '"') string = !string
    if (string) continue
    if (ch === '{') depth++
    if (ch === '}' && --depth === 0) {
      yield JSON.parse(text.slice(start, i + 1))
      start = i + 1
    }
  }
  if (text.slice(start).trim()) throw Error('Incomplete or invalid tail')
}

const traces = new Map()
for (const t of events(read(tailPath))) {
  const h = new Headers(t.event?.request?.headers)
  const id = h.get('x-spike-id')
  if (!id) continue
  if (!traces.has(id)) traces.set(id, [])
  traces.get(id).push({ kind: h.get('x-spike-kind'), outcome: t.outcome,
    cpu: t.cpuTime ?? t.cpuTimeMs, status: t.event?.response?.status })
}

const seen = new Set(), groups = new Map()
for (const line of read(loadPath).trim().split(/\r?\n/)) {
  const { id, kind, error, status } = JSON.parse(line)
  if (!id || !kind || seen.has(id)) throw Error('Invalid or duplicate load ID')
  seen.add(id)
  if (!groups.has(kind)) groups.set(kind, { cpu: [], missing: 0, invalid: 0, outcomes: Object.create(null) })
  const g = groups.get(kind)
  const matches = traces.get(id)
  if (!matches) { g.missing++; continue }
  if (matches.length !== 1) { g.invalid++; continue }
  const t = matches[0]
  const outcome = t.outcome ?? 'unknown'
  g.outcomes[outcome] = (g.outcomes[outcome] ?? 0) + 1
  const expected = kind === 'signup' ? 201 : kind.startsWith('login') ? 200 : 204
  if (error !== null || status !== expected || t.kind !== kind || outcome !== 'ok' ||
      (t.status != null && t.status !== status) || !Number.isFinite(t.cpu) || t.cpu < 0) {
    g.invalid++
    continue
  }
  g.cpu.push(t.cpu)
}
const rows = []
for (const [kind, { cpu, missing, invalid, outcomes }] of groups) {
  if (missing || invalid) process.exitCode = 1
  cpu.sort((a, b) => a - b)
  const n = cpu.length
  rows.push({ kind, n, min: cpu[0], median: n ? (cpu[(n-1)>>1] + cpu[n>>1]) / 2 : undefined,
    p95: cpu[Math.ceil(n * .95) - 1], max: cpu.at(-1), missing, invalid, outcomes: JSON.stringify(outcomes) })
}
console.table(rows)
