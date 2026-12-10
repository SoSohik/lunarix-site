import type { SupabaseClient } from '@supabase/supabase-js'

/** Tiny in-memory PostgREST stand-in for the filters the launcher-shared adapters use. Tests only. */
type Row = Record<string, unknown>
type Pred = (r: Row) => boolean
const atom = (s: string): Pred => {
  const [col, op, ...rest] = s.split('.')
  const val = rest.join('.')
  if (op !== 'eq') throw new Error(`unsupported filter ${s}`)
  return (r) => String(r[col]) === val
}
function parseOr(expr: string): Pred {
  const parts: string[] = []
  let depth = 0, cur = ''
  for (const ch of expr) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { parts.push(cur); cur = '' } else cur += ch
  }
  parts.push(cur)
  const preds = parts.map((p) => p.startsWith('and(') ? parseAnd(p.slice(4, -1)) : atom(p))
  return (r) => preds.some((p) => p(r))
}
function parseAnd(expr: string): Pred {
  const preds = expr.split(',').map(atom)
  return (r) => preds.every((p) => p(r))
}
export interface FakeRest { db: SupabaseClient; tables: Record<string, Row[]>; log: string[]; failNext(code?: string): void }
export function fakeRest(tables: Record<string, Row[]> = {}): FakeRest {
  const log: string[] = []
  let fail: string | null = null
  let seq = 100
  const from = (table: string) => {
    tables[table] ??= []
    let mode: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
    let payload: Row | null = null
    const preds: Pred[] = []
    let limit = Infinity
    let order: { col: string; asc: boolean } | null = null
    const run = () => {
      log.push(`${mode} ${table}`)
      if (fail !== null) { const code = fail; fail = null; return { data: null, error: { code, message: 'fixture failure' } } }
      const rows = tables[table]
      if (mode === 'insert' || mode === 'upsert') {
        const row = { ...payload! }
        if (row.id === undefined) row.id = ++seq
        const prior = rows.findIndex((r) => r.id === row.id)
        if (prior >= 0 && mode === 'insert') return { data: null, error: { code: '23505', message: 'duplicate' } }
        if (prior >= 0) rows[prior] = { ...rows[prior], ...row }; else rows.push({ ...row, created_at: row.created_at ?? new Date().toISOString() })
        return { data: [row], error: null }
      }
      const hit = rows.filter((r) => preds.every((p) => p(r)))
      if (mode === 'update') { hit.forEach((r) => Object.assign(r, payload)); return { data: hit, error: null } }
      if (mode === 'delete') { tables[table] = rows.filter((r) => !hit.includes(r)); return { data: hit, error: null } }
      const sorted = order ? [...hit].sort((a, b) => (String(a[order!.col]) < String(b[order!.col]) ? -1 : 1) * (order!.asc ? 1 : -1)) : hit
      return { data: sorted.slice(0, limit).map((r) => ({ ...r })), error: null }
    }
    const q = {
      select() { return q },
      insert(p: Row) { mode = 'insert'; payload = p; return q },
      upsert(p: Row) { mode = 'upsert'; payload = p; return q },
      update(p: Row) { mode = 'update'; payload = p; return q },
      delete() { mode = 'delete'; return q },
      eq(col: string, v: unknown) { preds.push((r) => String(r[col]) === String(v)); return q },
      in(col: string, vs: unknown[]) { preds.push((r) => vs.map(String).includes(String(r[col]))); return q },
      ilike(col: string, pattern: string) {
        const prefix = pattern.replace(/%$/, '').replaceAll('\\_', '_').toLowerCase()
        preds.push((r) => String(r[col] ?? '').toLowerCase().startsWith(prefix)); return q
      },
      or(expr: string) { preds.push(parseOr(expr)); return q },
      order(col: string, o?: { ascending?: boolean }) { order = { col, asc: o?.ascending !== false }; return q },
      limit(n: number) { limit = n; return q },
      then<T>(resolve: (v: ReturnType<typeof run>) => T, reject?: (e: unknown) => T) { try { return Promise.resolve(resolve(run())) } catch (e) { return reject ? Promise.resolve(reject(e)) : Promise.reject(e) } },
    }
    return q
  }
  return { db: { from } as unknown as SupabaseClient, tables, log, failNext(code = 'XX000') { fail = code } }
}
