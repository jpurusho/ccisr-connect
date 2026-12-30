/* eslint-disable @typescript-eslint/no-explicit-any */
// A tiny in-memory stand-in for the parts of the Supabase client the email
// service uses, so send and history rules can be tested without a database.

type Row = Record<string, any>

export function fakeDb(seed: Record<string, Row[]> = {}, options: { readOnly?: boolean } = {}) {
  const tables: Record<string, Row[]> = { composed_instances: [], dispatch_queue: [], ...seed }
  let nextId = 0

  function from(table: string) {
    const filters: ((r: Row) => boolean)[] = []
    let op: "select" | "insert" | "update" | "delete" = "select"
    let payload: Row = {}
    let one = false

    const run = () => {
      const rows = (tables[table] ??= [])
      if (op === "insert") {
        if (rows.some((r) => r.id === payload.id)) return { data: null, error: { code: "23505", message: "duplicate key" } }
        const row = { id: `d${++nextId}`, ...payload }
        rows.push(row)
        return { data: one ? row : [row], error: null }
      }
      const matched = rows.filter((r) => filters.every((f) => f(r)))
      if (op !== "select" && options.readOnly) return { data: [], error: null }
      if (op === "update") matched.forEach((r) => Object.assign(r, payload))
      if (op === "delete") tables[table] = rows.filter((r) => !matched.includes(r))
      const data = matched.map((r) => ({ ...r }))
      return { data: one ? data[0] ?? null : data, error: null }
    }

    const query: any = {
      select: () => query,
      order: () => query,
      returns: () => query,
      single: () => ((one = true), query),
      insert: (row: Row) => ((op = "insert"), (payload = row), query),
      update: (row: Row) => ((op = "update"), (payload = row), query),
      delete: () => ((op = "delete"), query),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), query),
      lte: (k: string, v: string) => (filters.push((r) => r[k] <= v), query),
      limit: () => query,
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), query),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), query),
      like: (k: string, v: string) => (filters.push((r) => String(r[k]).startsWith(v.replace(/%$/, ""))), query),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    }
    return query
  }

  return { from, tables }
}
