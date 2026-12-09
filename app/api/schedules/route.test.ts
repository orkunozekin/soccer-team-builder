import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'
import { verifyClubAdmin } from '@/lib/api/auth'
import { getAdminDb } from '@/lib/firebase/admin'

vi.mock('@/lib/api/auth', () => ({
  verifyClubAdmin: vi.fn(),
  resolveClubIdForWrite: vi.fn(),
}))

vi.mock('@/lib/firebase/admin', () => ({
  getAdminDb: vi.fn(),
}))

vi.mock('@/lib/schedules/materializeSchedule', () => ({
  materializeSchedule: vi.fn(),
  mapScheduleDoc: (id: string, data: Record<string, unknown>) => ({
    id,
    ...data,
  }),
}))

function scheduleDocs(
  rows: Array<{ id: string; name: string; clubId: string }>
) {
  return {
    docs: rows.map(({ id, ...data }) => ({ id, data: () => data })),
  }
}

function mockDb() {
  const where = vi.fn(() => ({
    get: vi
      .fn()
      .mockResolvedValue(
        scheduleDocs([{ id: 's2', name: 'Zeta', clubId: 'club1' }])
      ),
  }))
  const get = vi.fn().mockResolvedValue(
    scheduleDocs([
      { id: 's1', name: 'Other club', clubId: 'club2' },
      { id: 's2', name: 'Zeta', clubId: 'club1' },
    ])
  )
  const collection = vi.fn(() => ({ where, get }))
  vi.mocked(getAdminDb).mockReturnValue({ collection } as never)
  return { where, get }
}

function adminResult(
  overrides: Partial<{ isClubAdmin: boolean; isSuperUser: boolean }>
) {
  return {
    uid: 'u1',
    isClubAdmin: false,
    isSuperUser: false,
    membership: null,
    error: null,
    ...overrides,
  }
}

describe('GET /api/schedules', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists only the requested club for a club admin', async () => {
    const { where, get } = mockDb()
    vi.mocked(verifyClubAdmin).mockResolvedValue(
      adminResult({ isClubAdmin: true })
    )

    const res = await GET(
      new NextRequest('http://localhost/api/schedules?clubId=club1')
    )

    expect(res.status).toBe(200)
    expect(verifyClubAdmin).toHaveBeenCalledWith(expect.anything(), 'club1')
    expect(where).toHaveBeenCalledWith('clubId', '==', 'club1')
    expect(get).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.schedules.map((s: { id: string }) => s.id)).toEqual(['s2'])
  })

  it('returns 403 for a player of the club', async () => {
    const { where } = mockDb()
    vi.mocked(verifyClubAdmin).mockResolvedValue(adminResult({}))

    const res = await GET(
      new NextRequest('http://localhost/api/schedules?clubId=club1')
    )

    expect(res.status).toBe(403)
    expect(where).not.toHaveBeenCalled()
  })

  it('returns 403 without clubId unless the caller is a super user', async () => {
    const { get } = mockDb()
    vi.mocked(verifyClubAdmin).mockResolvedValue(adminResult({}))

    const res = await GET(new NextRequest('http://localhost/api/schedules'))

    expect(res.status).toBe(403)
    expect(verifyClubAdmin).toHaveBeenCalledWith(expect.anything(), null)
    expect(get).not.toHaveBeenCalled()
  })

  it('lists every club for a super user without clubId', async () => {
    const { get } = mockDb()
    vi.mocked(verifyClubAdmin).mockResolvedValue(
      adminResult({ isClubAdmin: true, isSuperUser: true })
    )

    const res = await GET(new NextRequest('http://localhost/api/schedules'))

    expect(res.status).toBe(200)
    expect(get).toHaveBeenCalled()
    const body = await res.json()
    expect(body.schedules).toHaveLength(2)
  })
})
