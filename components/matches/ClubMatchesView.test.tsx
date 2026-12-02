import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClubMatchesView } from './ClubMatchesView'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

const useAuthMock = vi.fn()
vi.mock('@/lib/hooks/useAuth', () => ({
  useAuth: () => useAuthMock(),
}))

const useAdminMock = vi.fn()
vi.mock('@/lib/hooks/useAdmin', () => ({
  useAdmin: () => useAdminMock(),
}))

const useClubMembershipsMock = vi.fn()
vi.mock('@/lib/hooks/useClubMemberships', () => ({
  useClubMemberships: () => useClubMembershipsMock(),
  useIsClubAdmin: () => ({
    isClubAdmin: false,
    isSuperUser: false,
    loading: false,
  }),
}))

const matchStoreState = {
  matches: [] as any[],
  setMatches: vi.fn((matches: any[]) => {
    matchStoreState.matches = matches
  }),
}

vi.mock('@/store/matchStore', () => ({
  useMatchStore: () => matchStoreState,
}))

const listMatchesForViewerMock = vi.fn()
const getMatchRsvpCountMock = vi.fn()

vi.mock('@/lib/services/matchService', () => ({
  listMatchesForViewer: (...args: unknown[]) =>
    listMatchesForViewerMock(...args),
}))
vi.mock('@/lib/services/rsvpService', () => ({
  getMatchRsvpCount: (...args: unknown[]) => getMatchRsvpCountMock(...args),
}))

vi.mock('@/components/matches/MatchesList', () => ({
  MatchesList: ({
    matches,
    hrefFor,
    rsvpCounts,
    includePast,
    matchActions,
  }: {
    matches: { id: string }[]
    hrefFor: (id: string) => string
    rsvpCounts: Record<string, number>
    includePast?: boolean
    matchActions?: (match: { id: string }) => unknown
  }) => (
    <>
      <div>includePast:{String(!!includePast)}</div>
      {matches.map(m => (
        <div
          key={m.id}
          data-rsvp-count={rsvpCounts[m.id]}
          data-delete={String(Boolean(matchActions?.(m)))}
        >
          Row:{m.id}:{hrefFor(m.id)}
        </div>
      ))}
    </>
  ),
}))

vi.mock('@/components/admin/DeleteMatchButton', () => ({
  DeleteMatchButton: () => <button>DeleteMock</button>,
}))

const useMyMatchRsvpsMock = vi.fn()
vi.mock('@/lib/hooks/useMyMatchRsvps', () => ({
  useMyMatchRsvps: (...args: unknown[]) => useMyMatchRsvpsMock(...args),
}))

vi.mock('@/components/admin/CreateMatchCard', () => ({
  CreateMatchCard: ({
    onMatchCreated,
    expanded,
  }: {
    onMatchCreated?: () => void
    expanded?: boolean
  }) => (
    <div>
      CreateMatchCardMock
      <span>createExpanded:{String(!!expanded)}</span>
      <button type="button" onClick={() => onMatchCreated?.()}>
        CreateMock
      </button>
    </div>
  ),
}))

function clubAdminOf(clubId: string, slug: string) {
  return {
    memberships: [
      {
        id: 'mem-admin',
        clubId,
        userId: 'user1',
        role: 'club_admin',
        status: 'active',
        joinedAt: new Date(),
        updatedAt: new Date(),
        club: {
          id: clubId,
          name: 'Club',
          slug,
          settings: { allowPlayerInvites: false },
        },
      },
    ],
    loading: false,
    error: null,
    refresh: vi.fn(),
  }
}

function mockMatch(id: string, hoursFromNow = 24) {
  const date = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000)
  return {
    id,
    date,
    time: '19:00',
    location: null,
    rsvpOpen: true,
    rsvpOpenAt: null,
    rsvpCloseAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function renderView(clubId = 'club-a', clubSlug = 'alpha') {
  return render(<ClubMatchesView clubId={clubId} clubSlug={clubSlug} />)
}

describe('ClubMatchesView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    matchStoreState.matches = []
    useAuthMock.mockReturnValue({
      user: { uid: 'user1' },
      userData: { uid: 'user1', activeClubId: 'club-a' },
      loading: false,
    })
    useAdminMock.mockReturnValue({ isAdmin: false })
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        {
          id: 'mem1',
          clubId: 'club-a',
          userId: 'user1',
          role: 'player',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-a',
            name: 'A',
            slug: 'alpha',
            settings: { allowPlayerInvites: false },
          },
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    getMatchRsvpCountMock.mockResolvedValue(0)
    useMyMatchRsvpsMock.mockReturnValue({
      status: 'ready',
      byMatchId: new Map(),
      retry: vi.fn(),
    })
  })

  it("loads the viewer's RSVPs for the list", async () => {
    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m1')])
    renderView()
    await screen.findByText('Row:m1:/c/alpha/matches/m1')
    expect(useMyMatchRsvpsMock).toHaveBeenLastCalledWith('user1', true)
  })

  it('renders upcoming matches after a successful fetch', async () => {
    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m1')])

    renderView()

    expect(
      await screen.findByText('Row:m1:/c/alpha/matches/m1')
    ).toBeInTheDocument()
    expect(screen.queryByText('No games on the board')).not.toBeInTheDocument()
  })

  it('does not show the empty state while a fetch is still in flight', async () => {
    let resolveMatches: (value: unknown) => void = () => {}
    listMatchesForViewerMock.mockReturnValueOnce(
      new Promise(resolve => {
        resolveMatches = resolve
      })
    )

    renderView()

    expect(screen.queryByText('No games on the board')).not.toBeInTheDocument()
    expect(screen.queryByText(/Row:m1/)).not.toBeInTheDocument()

    resolveMatches([mockMatch('m1')])
    expect(
      await screen.findByText('Row:m1:/c/alpha/matches/m1')
    ).toBeInTheDocument()
  })

  it('does not treat a superseded fetch failure as an empty list', async () => {
    let rejectFirst: (error: Error) => void = () => {}
    let resolveSecond: (value: unknown) => void = () => {}

    listMatchesForViewerMock
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveSecond = resolve
          })
      )

    const { rerender } = renderView()

    useAuthMock.mockReturnValue({
      user: { uid: 'user2' },
      userData: { uid: 'user2', activeClubId: 'club-a' },
      loading: false,
    })
    rerender(<ClubMatchesView clubId="club-a" clubSlug="alpha" />)

    rejectFirst(new Error('stale failure'))
    await Promise.resolve()

    expect(screen.queryByText('No games on the board')).not.toBeInTheDocument()

    resolveSecond([mockMatch('m2')])
    expect(
      await screen.findByText('Row:m2:/c/alpha/matches/m2')
    ).toBeInTheDocument()
  })

  it('shows an error retry state when the only fetch fails', async () => {
    listMatchesForViewerMock.mockRejectedValueOnce(new Error('network'))

    renderView()

    expect(
      await screen.findByText("Couldn't load the fixtures")
    ).toBeInTheDocument()
    expect(screen.queryByText('No games on the board')).not.toBeInTheDocument()

    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m3')])
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => {
      expect(screen.getByText('Row:m3:/c/alpha/matches/m3')).toBeInTheDocument()
    })
  })

  it('still shows matches when RSVP count fetch fails', async () => {
    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m-ok')])
    getMatchRsvpCountMock.mockRejectedValueOnce(new Error('index missing'))

    renderView()

    expect(
      await screen.findByText('Row:m-ok:/c/alpha/matches/m-ok')
    ).toBeInTheDocument()
    expect(
      screen.queryByText("Couldn't load the fixtures")
    ).not.toBeInTheDocument()
  })

  it('filters matches to the club from the URL', async () => {
    listMatchesForViewerMock.mockResolvedValueOnce([
      { ...mockMatch('m-a'), clubId: 'club-a' },
      { ...mockMatch('m-b'), clubId: 'club-b' },
      { ...mockMatch('m-null'), clubId: null },
    ])

    renderView('club-a', 'alpha')

    expect(
      await screen.findByText('Row:m-a:/c/alpha/matches/m-a')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Row:m-null:/c/alpha/matches/m-null')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Row:m-b/)).not.toBeInTheDocument()
  })

  it('links all-clubs cards back to the admin list', async () => {
    useAdminMock.mockReturnValue({ isAdmin: true })
    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m-all')])

    render(<ClubMatchesView clubId={null} clubSlug={null} />)

    expect(
      await screen.findByText('Row:m-all:/admin/matches/m-all')
    ).toBeInTheDocument()
  })

  it('hides create match on the all-clubs list when clubId is null', async () => {
    useAdminMock.mockReturnValue({ isAdmin: true })
    listMatchesForViewerMock.mockResolvedValueOnce([])

    render(<ClubMatchesView clubId={null} clubSlug={null} />)

    expect(await screen.findByText('No games on the board')).toBeInTheDocument()
    expect(screen.queryByText('CreateMatchCardMock')).not.toBeInTheDocument()

    expect(
      screen.getByText('Your club admin posts games here.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Create a match using the form above.')
    ).not.toBeInTheDocument()
  })

  it('hides create match when the user is only a player on this club', async () => {
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        {
          id: 'mem1',
          clubId: 'club-a',
          userId: 'user1',
          role: 'player',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-a',
            name: 'A',
            slug: 'alpha',
            settings: { allowPlayerInvites: false },
          },
        },
        {
          id: 'mem2',
          clubId: 'club-b',
          userId: 'user1',
          role: 'club_admin',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-b',
            name: 'B',
            slug: 'beta',
            settings: { allowPlayerInvites: false },
          },
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    listMatchesForViewerMock.mockResolvedValueOnce([])

    renderView('club-a', 'alpha')

    expect(await screen.findByText('No games on the board')).toBeInTheDocument()
    expect(screen.queryByText('CreateMatchCardMock')).not.toBeInTheDocument()
  })

  it('keeps delete off unstamped matches for a club admin', async () => {
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        {
          id: 'mem1',
          clubId: 'club-a',
          userId: 'user1',
          role: 'club_admin',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-a',
            name: 'A',
            slug: 'alpha',
            settings: { allowPlayerInvites: false },
          },
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    listMatchesForViewerMock.mockResolvedValueOnce([
      { ...mockMatch('owned'), clubId: 'club-a' },
      { ...mockMatch('legacy'), clubId: null },
    ])

    renderView('club-a', 'alpha')

    expect(
      await screen.findByText('Row:owned:/c/alpha/matches/owned')
    ).toHaveAttribute('data-delete', 'true')
    expect(
      screen.getByText('Row:legacy:/c/alpha/matches/legacy')
    ).toHaveAttribute('data-delete', 'false')
  })

  it('shows create match when the user is club_admin of this club', async () => {
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        {
          id: 'mem1',
          clubId: 'club-a',
          userId: 'user1',
          role: 'player',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-a',
            name: 'A',
            slug: 'alpha',
            settings: { allowPlayerInvites: false },
          },
        },
        {
          id: 'mem2',
          clubId: 'club-b',
          userId: 'user1',
          role: 'club_admin',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-b',
            name: 'B',
            slug: 'beta',
            settings: { allowPlayerInvites: false },
          },
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    listMatchesForViewerMock.mockResolvedValueOnce([])

    renderView('club-b', 'beta')

    expect(await screen.findByText('CreateMatchCardMock')).toBeInTheDocument()
    // Admins get the same list, so their own RSVPs load too.
    expect(useMyMatchRsvpsMock).toHaveBeenLastCalledWith('user1', true)
  })

  it('shows past matches on the admin list for club admins', async () => {
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        {
          id: 'mem1',
          clubId: 'club-a',
          userId: 'user1',
          role: 'club_admin',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-a',
            name: 'A',
            slug: 'alpha',
            settings: { allowPlayerInvites: false },
          },
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    listMatchesForViewerMock.mockResolvedValueOnce([
      { ...mockMatch('upcoming', 24), clubId: 'club-a' },
      { ...mockMatch('past', -48), clubId: 'club-a' },
    ])

    renderView('club-a', 'alpha')

    // The list itself splits upcoming vs Past (see MatchesList tests).
    expect(
      await screen.findByText('Row:upcoming:/c/alpha/matches/upcoming')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Row:past:/c/alpha/matches/past')
    ).toBeInTheDocument()
    expect(screen.getByText('includePast:true')).toBeInTheDocument()
  })

  it('counts only upcoming matches for an admin', async () => {
    useClubMembershipsMock.mockReturnValue({
      memberships: [
        {
          id: 'mem1',
          clubId: 'club-a',
          userId: 'user1',
          role: 'club_admin',
          status: 'active',
          joinedAt: new Date(),
          updatedAt: new Date(),
          club: {
            id: 'club-a',
            name: 'A',
            slug: 'alpha',
            settings: { allowPlayerInvites: false },
          },
        },
      ],
      loading: false,
      error: null,
      refresh: vi.fn(),
    })
    listMatchesForViewerMock.mockResolvedValueOnce([
      { ...mockMatch('upcoming', 24), clubId: 'club-a' },
      { ...mockMatch('past', -48), clubId: 'club-a' },
    ])

    renderView('club-a', 'alpha')

    await screen.findByText('Row:upcoming:/c/alpha/matches/upcoming')
    await waitFor(() => {
      expect(getMatchRsvpCountMock).toHaveBeenCalledWith('upcoming')
    })
    expect(getMatchRsvpCountMock).not.toHaveBeenCalledWith('past')
  })

  it('never gives players past matches or the Past filter', async () => {
    listMatchesForViewerMock.mockResolvedValueOnce([
      mockMatch('soon', 24),
      mockMatch('gone', -48),
    ])

    renderView()

    expect(
      await screen.findByText('Row:soon:/c/alpha/matches/soon')
    ).toHaveAttribute('data-delete', 'false')
    expect(screen.queryByText(/Row:gone/)).not.toBeInTheDocument()
    expect(screen.getByText('includePast:false')).toBeInTheDocument()
  })

  it('uses denormalized rsvpConfirmedCount without querying RSVPs', async () => {
    listMatchesForViewerMock.mockResolvedValueOnce([
      { ...mockMatch('m-denorm'), rsvpConfirmedCount: 12 },
    ])

    renderView()

    expect(
      await screen.findByText('Row:m-denorm:/c/alpha/matches/m-denorm')
    ).toBeInTheDocument()
    expect(getMatchRsvpCountMock).not.toHaveBeenCalled()
  })

  it('keeps the rows on screen while refreshing after a create', async () => {
    useClubMembershipsMock.mockReturnValue(clubAdminOf('club-a', 'alpha'))
    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m1')])
    let resolveRefresh: (value: unknown[]) => void = () => {}
    listMatchesForViewerMock.mockReturnValueOnce(
      new Promise(resolve => {
        resolveRefresh = resolve
      })
    )

    renderView()
    await screen.findByText('Row:m1:/c/alpha/matches/m1')
    fireEvent.click(screen.getByRole('button', { name: 'CreateMock' }))

    expect(screen.getByText('Row:m1:/c/alpha/matches/m1')).toBeInTheDocument()
    expect(
      screen.getByText('Row:m1:/c/alpha/matches/m1').closest('[aria-busy]')
    ).toHaveAttribute('aria-busy', 'true')

    await act(async () => {
      resolveRefresh([mockMatch('m1'), mockMatch('m2', 48)])
    })
    expect(
      await screen.findByText('Row:m2:/c/alpha/matches/m2')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Row:m2:/c/alpha/matches/m2').closest('[aria-busy]')
    ).toHaveAttribute('aria-busy', 'false')
  })

  it('keeps the rows and offers a retry when the refresh after a create fails', async () => {
    useClubMembershipsMock.mockReturnValue(clubAdminOf('club-a', 'alpha'))
    listMatchesForViewerMock
      .mockResolvedValueOnce([mockMatch('m1')])
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([mockMatch('m1'), mockMatch('m2', 48)])

    renderView()
    await screen.findByText('Row:m1:/c/alpha/matches/m1')
    fireEvent.click(screen.getByRole('button', { name: 'CreateMock' }))

    const alert = await screen.findByText(/Couldn't refresh the fixtures/)
    expect(screen.getByText('Row:m1:/c/alpha/matches/m1')).toBeInTheDocument()

    fireEvent.click(
      within(alert.closest('[role="alert"]') as HTMLElement).getByRole(
        'button',
        { name: 'Try again' }
      )
    )
    expect(
      await screen.findByText('Row:m2:/c/alpha/matches/m2')
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/Couldn't refresh the fixtures/)
    ).not.toBeInTheDocument()
  })

  it('gives admins a Post a game action that opens the create form', async () => {
    useClubMembershipsMock.mockReturnValue(clubAdminOf('club-a', 'alpha'))
    listMatchesForViewerMock.mockResolvedValueOnce([])

    renderView()
    expect(await screen.findByText('No games on the board')).toBeInTheDocument()
    expect(screen.getByText('createExpanded:false')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Post a game' }))
    expect(screen.getByText('createExpanded:true')).toBeInTheDocument()
  })

  it('shows the message left by a match page redirect once', async () => {
    window.sessionStorage.setItem(
      'soccerville:flash-notice',
      'That match is no longer available. It may have been deleted.'
    )
    listMatchesForViewerMock.mockResolvedValueOnce([mockMatch('m1')])

    renderView()
    expect(
      await screen.findByText(
        'That match is no longer available. It may have been deleted.'
      )
    ).toBeInTheDocument()
    expect(window.sessionStorage.getItem('soccerville:flash-notice')).toBeNull()
  })
})
