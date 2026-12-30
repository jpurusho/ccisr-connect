import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import { DELETE } from '../users/[id]/route'
import { verifyAuthFromCookies } from '@/lib/auth-checks'

const deleteUser = vi.fn()

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: vi.fn(() => ({ auth: { admin: { deleteUser } } })),
}))
vi.mock('@/lib/auth-checks', () => ({ verifyAuthFromCookies: vi.fn() }))
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }))

const remove = (id: string): Promise<NextResponse> =>
  DELETE(new NextRequest(`https://test.example.com/api/users/${id}`, { method: 'DELETE' }), {
    params: Promise.resolve({ id }),
  })

const signedInAs = (role: string) =>
  vi.mocked(verifyAuthFromCookies).mockResolvedValue({ authorized: true, userId: 'me', role })

describe('DELETE /api/users/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    deleteUser.mockResolvedValue({ error: null })
  })

  it('lets a super admin remove another user', async () => {
    signedInAs('super_admin')
    expect((await remove('them')).status).toBe(200)
    expect(deleteUser).toHaveBeenCalledWith('them')
  })

  it('refuses an admin', async () => {
    signedInAs('admin')
    expect((await remove('them')).status).toBe(403)
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('refuses removing yourself', async () => {
    signedInAs('super_admin')
    expect((await remove('me')).status).toBe(400)
    expect(deleteUser).not.toHaveBeenCalled()
  })
})
