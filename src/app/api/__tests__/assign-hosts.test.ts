import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '../signup/assign-hosts/route'

const rows: Record<string, { id: string; status: string; host_family_id: string | null }> = {}
const update = vi.fn()
const insert = vi.fn()

vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
    from: (table: string) => {
      const filters: Record<string, string> = {}
      const written = { select: async () => ({ data: [{ id: 'w' }], error: null }) }
      const query = {
        select: () => query,
        returns: () => query,
        eq: (column: string, value: string) => { filters[column] = value; return query },
        maybeSingle: async () => ({ data: rows[filters.instance_date] ?? null, error: null }),
        update: (values: unknown) => {
          if (table !== 'event_instances') return { eq: async () => ({ error: null }) }
          update(values)
          return { eq: () => written }
        },
        insert: (values: unknown) => { insert(values); return written },
      }
      return query
    },
  })),
}))

const assign = (dates: string[]) =>
  POST(new NextRequest('https://test.example.com/api/signup/assign-hosts', {
    method: 'POST',
    body: JSON.stringify({ eventId: 'e', assignments: dates.map((date) => ({ date, familyId: 'f', responseId: 'r' })) }),
  }))

describe('POST /api/signup/assign-hosts', () => {
  beforeEach(() => vi.clearAllMocks())

  it('leaves past, cancelled and already hosted dates alone', async () => {
    rows['2099-01-02'] = { id: '1', status: 'cancelled', host_family_id: null }
    rows['2099-01-09'] = { id: '2', status: 'confirmed', host_family_id: 'manual' }

    const res = await assign(['2000-01-01', '2099-01-02', '2099-01-09', '2099-01-16'])

    expect(await res.json()).toMatchObject({ created: 1, updated: 0, skipped: 3 })
    expect(update).not.toHaveBeenCalled()
    expect(insert).toHaveBeenCalledTimes(1)
  })
})
