import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RSVPButton } from './RSVPButton'
import type { Match } from '@/types/match'

const confirmRSVPAPIMock = vi.fn()
const cancelRSVPAPIMock = vi.fn()

vi.mock('@/lib/api/client', () => ({
  confirmRSVPAPI: (...args: unknown[]) => confirmRSVPAPIMock(...args),
  cancelRSVPAPI: (...args: unknown[]) => cancelRSVPAPIMock(...args),
}))

const useAuthMock = vi.fn()
vi.mock('@/lib/hooks/useAuth', () => ({
  useAuth: () => useAuthMock(),
}))

const useAdminMock = vi.fn()
vi.mock('@/lib/hooks/useAdmin', () => ({
  useAdmin: () => useAdminMock(),
}))

vi.mock('@/lib/hooks/useClubMemberships', () => ({
  useIsClubAdmin: () => ({
    isClubAdmin: false,
    isSuperUser: false,
    loading: false,
  }),
  useClubMemberships: () => ({
    memberships: [],
    loading: false,
    error: null,
    refresh: vi.fn(),
  }),
}))

const useMatchStoreMock = vi.fn()
vi.mock('@/store/matchStore', () => ({
  useMatchStore: () => useMatchStoreMock(),
}))

const isProfileCompleteMock = vi.fn()
vi.mock('@/lib/utils/profile', () => ({
  isProfileComplete: (...args: unknown[]) => isProfileCompleteMock(...args),
}))

vi.mock('@/lib/services/rsvpService', () => ({
  getUserRSVP: vi.fn().mockResolvedValue(null),
}))

vi.mock('@/components/profile/PositionSelector', () => ({
  PositionSelector: () => <div>PositionSelector</div>,
}))

vi.mock('@/components/profile/ProfileCompleteModal', () => ({
  ProfileCompleteModal: (props: { open: boolean }) =>
    props.open ? <div>Profile modal open</div> : null,
}))

vi.mock('@/components/matches/RSVPPositionModal', () => ({
  RSVPPositionModal: (props: {
    open: boolean
    onConfirm: (position: string | null) => void
    defaultPosition: string | null
    error?: string | null
    goalkeeperCount?: number
  }) =>
    props.open ? (
      <div>
        <span>Position modal open</span>
        <span>GK count {props.goalkeeperCount}</span>
        {props.error && <p role="alert">{props.error}</p>}
        <button
          type="button"
          onClick={() => props.onConfirm(props.defaultPosition)}
        >
          Confirm RSVP
        </button>
      </div>
    ) : null,
}))

const baseMatch: Match = {
  id: 'match1',
  date: new Date('2099-06-15T00:00:00Z'),
  time: '19:00',
  location: {
    name: 'Test field',
    address: 'Test field',
    lat: 30.0,
    lng: -97.0,
  },
  rsvpOpen: true,
  rsvpOpenAt: null,
  rsvpCloseAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

describe('RSVPButton', () => {
  it('renders primary button when RSVP is open', () => {
    useAuthMock.mockReturnValue({
      user: null,
      userData: null,
    })
    useAdminMock.mockReturnValue({ isAdmin: false })
    useMatchStoreMock.mockReturnValue({
      matchRSVPs: [],
      addRSVP: vi.fn(),
      removeRSVP: vi.fn(),
    })
    isProfileCompleteMock.mockReturnValue(false)

    render(<RSVPButton match={baseMatch} />)

    expect(screen.getByRole('button', { name: /i'm in/i })).toBeInTheDocument()
  })

  it('opens profile modal when profile is incomplete', async () => {
    const user = userEvent.setup()

    useAuthMock.mockReturnValue({
      user: { uid: 'user1' } as any,
      userData: { uid: 'user1' } as any,
    })
    useAdminMock.mockReturnValue({ isAdmin: false })
    useMatchStoreMock.mockReturnValue({
      matchRSVPs: [],
      addRSVP: vi.fn(),
      removeRSVP: vi.fn(),
    })
    isProfileCompleteMock.mockReturnValue(false)

    render(<RSVPButton match={baseMatch} />)

    await user.click(screen.getByRole('button', { name: /i'm in/i }))

    expect(screen.getByText(/profile modal open/i)).toBeInTheDocument()
  })

  it('opens position modal then confirms RSVP when profile is complete', async () => {
    const user = userEvent.setup()

    useAuthMock.mockReturnValue({
      user: { uid: 'user1' } as any,
      userData: { uid: 'user1', displayName: 'Player', position: 'ST' } as any,
    })
    useAdminMock.mockReturnValue({ isAdmin: false })
    useMatchStoreMock.mockReturnValue({
      matchRSVPs: [],
      addRSVP: vi.fn(),
      removeRSVP: vi.fn(),
    })
    isProfileCompleteMock.mockReturnValue(true)
    confirmRSVPAPIMock.mockResolvedValue({
      rsvpId: 'r1',
      regenerated: false,
      position: 'ST',
    })

    render(<RSVPButton match={baseMatch} />)

    await user.click(screen.getByRole('button', { name: /i'm in/i }))
    expect(screen.getByText(/position modal open/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm rsvp/i }))

    expect(confirmRSVPAPIMock).toHaveBeenCalledWith('match1', 'ST')
    expect(
      screen.getByRole('button', { name: /cancel rsvp/i })
    ).toBeInTheDocument()
  })

  it('keeps the modal open with the error inside it when the RSVP fails', async () => {
    const user = userEvent.setup()

    useAuthMock.mockReturnValue({
      user: { uid: 'user1' } as any,
      userData: { uid: 'user1', displayName: 'Player', position: 'GK' } as any,
    })
    useMatchStoreMock.mockReturnValue({
      matchRSVPs: [
        {
          id: 'a',
          matchId: 'match1',
          userId: 'u2',
          status: 'confirmed',
          position: 'GK',
        },
        {
          id: 'b',
          matchId: 'match1',
          userId: 'u3',
          status: 'confirmed',
          position: 'ST',
        },
        {
          id: 'c',
          matchId: 'other',
          userId: 'u4',
          status: 'confirmed',
          position: 'GK',
        },
      ],
      addRSVP: vi.fn(),
      removeRSVP: vi.fn(),
    })
    isProfileCompleteMock.mockReturnValue(true)
    confirmRSVPAPIMock.mockRejectedValue(new Error('Team update is busy'))

    render(<RSVPButton match={baseMatch} />)

    await user.click(screen.getByRole('button', { name: /i'm in/i }))
    expect(screen.getByText('GK count 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /confirm rsvp/i }))

    expect(screen.getByText(/position modal open/i)).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Team update is busy')
  })

  it('shows button-level errors as an alert', async () => {
    const user = userEvent.setup()
    useAuthMock.mockReturnValue({
      user: { uid: 'user1' } as any,
      userData: { uid: 'user1', position: 'ST' } as any,
    })
    useMatchStoreMock.mockReturnValue({
      matchRSVPs: [
        { id: 'r1', matchId: 'match1', userId: 'user1', status: 'confirmed' },
      ],
      addRSVP: vi.fn(),
      removeRSVP: vi.fn(),
    })
    isProfileCompleteMock.mockReturnValue(true)
    cancelRSVPAPIMock.mockRejectedValue(new Error('Failed to cancel'))

    render(<RSVPButton match={baseMatch} />)

    await user.click(screen.getByRole('button', { name: /cancel rsvp/i }))
    const confirmCancel = await screen.findByRole('button', {
      name: 'Cancel RSVP',
    })
    expect(confirmCancel.className).toContain('text-flare')
    expect(confirmCancel.className).not.toContain('bg-red-600')
    await user.click(confirmCancel)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to cancel'
    )
  })
})
