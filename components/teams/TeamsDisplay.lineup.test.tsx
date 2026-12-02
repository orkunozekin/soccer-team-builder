import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TeamsDisplay } from './TeamsDisplay'
import { FeatureFlagContext } from '@/components/flags/FeatureFlagContext'
import {
  hostCheckInAPI,
  hostCheckInAllAPI,
  transferPlayerAPI,
} from '@/lib/api/client'
import type { RSVP } from '@/types/rsvp'
import type { Team } from '@/types/team'
import type { User } from '@/types/user'

vi.mock('@/lib/api/client', () => ({
  cancelRSVPAPI: vi.fn(),
  hostCheckInAllAPI: vi.fn(),
  hostCheckInAPI: vi.fn(),
  transferPlayerAPI: vi.fn(),
}))

vi.mock('@/store/matchStore', () => ({
  useMatchStore: () => ({
    updateRSVPAttendance: vi.fn(),
    bulkUpdateRSVPAttendance: vi.fn(),
    currentMatch: null,
  }),
}))

vi.mock('@/lib/hooks/useWindowWidth', () => ({
  useWindowWidth: () => 1024,
}))

const transferMock = vi.mocked(transferPlayerAPI)

function makeUser(id: string, position: string): User {
  return {
    uid: id,
    email: `${id}@example.com`,
    displayName: id,
    jerseyNumber: 7,
    position,
    role: 'user',
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function makeTeam(
  id: string,
  teamNumber: number,
  playerIds: string[],
  maxSize = 2
): Team {
  return {
    id,
    matchId: 'm1',
    teamNumber,
    name: `Team ${teamNumber}`,
    color: '#1e40af',
    playerIds,
    maxSize,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

const users = [
  makeUser('u1', 'ST'),
  makeUser('u2', 'GK'),
  makeUser('u3', 'CB'),
  makeUser('u4', 'GK'),
  makeUser('u5', 'CM'),
]
// Teams 1 and 2 are full (2/2); Team 3 has room and sits on page two.
const teams = [
  makeTeam('t1', 1, ['u1', 'u2']),
  makeTeam('t2', 2, ['u3', 'u4']),
  makeTeam('t3', 3, ['u5']),
]

function renderTeams({
  pitch = true,
  isAdmin = true,
  matchRSVPs = [] as RSVP[],
} = {}) {
  return render(
    <FeatureFlagContext.Provider value={{ 'pitch-lineup-view': pitch }}>
      <TeamsDisplay
        matchId="m1"
        teams={teams}
        users={users}
        isAdmin={isAdmin}
        onTeamsChanged={vi.fn()}
        matchRSVPs={matchRSVPs}
      />
    </FeatureFlagContext.Provider>
  )
}

const marker = (name: RegExp) => screen.getByRole('button', { name })

describe('TeamsDisplay lineup editor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    transferMock.mockResolvedValue({ success: true })
  })

  it('is admin-only and read-only until Edit lineup is on', async () => {
    const { unmount } = renderTeams({ isAdmin: false })
    expect(screen.queryByRole('button', { name: 'Edit lineup' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^u1, number 7/ })).toBeNull()
    unmount()

    renderTeams()
    expect(screen.queryByRole('button', { name: /^u1, number 7/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Edit lineup' }))
    expect(marker(/^u1, number 7, ST, Team 1$/)).toBeInTheDocument()
  })

  it('swaps on the pitch with tap then tap, then undoes', async () => {
    const user = userEvent.setup()
    renderTeams()
    await user.click(screen.getByRole('button', { name: 'Edit lineup' }))

    await user.click(marker(/^u1, number 7, ST, Team 1$/))
    expect(marker(/^u1, number 7/)).toHaveAttribute('aria-pressed', 'true')
    const bar = screen.getByRole('region', { name: 'Lineup editor' })
    expect(bar.textContent?.replace(/\u200B/g, '')).toContain(
      'Moving 7 u1 · ST from Team 1'
    )

    await user.click(marker(/^u3, .*Swap with selected player$/))
    expect(
      screen.getByRole('heading', { name: 'Swap u1 ⇄ u3' })
    ).toBeInTheDocument()
    expect(transferMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Swap players' }))
    expect(transferMock).toHaveBeenCalledWith(
      'm1',
      'u1',
      't2',
      't1',
      false,
      'u3'
    )
    expect(screen.getByRole('status')).toHaveTextContent('Swapped u1 and u3')

    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(transferMock).toHaveBeenLastCalledWith(
      'm1',
      'u1',
      't1',
      't2',
      false,
      'u3'
    )
  })

  it('never sends a one-way move into a full team', async () => {
    const user = userEvent.setup()
    renderTeams()
    await user.click(screen.getByRole('button', { name: 'Edit lineup' }))
    await user.click(marker(/^u1, number 7, ST, Team 1$/))

    const chips = within(screen.getByRole('group', { name: 'Move to team' }))
    await user.click(chips.getByRole('button', { name: /^Team 2, 2 of 2/ }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Team 2 is full. Pick a player on it to swap.'
    )
    expect(transferMock).not.toHaveBeenCalled()

    // Team 3 is on another page but still a target.
    await user.click(chips.getByRole('button', { name: /^Team 3, 1 of 2/ }))
    expect(
      screen.getByRole('heading', { name: 'Move u1 to Team 3' })
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Move player' }))
    expect(transferMock).toHaveBeenCalledWith(
      'm1',
      'u1',
      't3',
      't1',
      false,
      undefined
    )
    expect(screen.getByRole('status')).toHaveTextContent('Moved u1 to Team 3')
  })

  it('warns when a move leaves a team without a goalkeeper', async () => {
    const user = userEvent.setup()
    renderTeams()
    await user.click(screen.getByRole('button', { name: 'Edit lineup' }))
    await user.click(marker(/^u2, number 7, GK, Team 1$/))
    await user.click(
      within(screen.getByRole('group', { name: 'Move to team' })).getByRole(
        'button',
        { name: /^Team 3/ }
      )
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Team 1 would have no goalkeeper.'
    )
  })

  it('cancels with Escape or a second tap, and works from the keyboard', async () => {
    const user = userEvent.setup()
    renderTeams()
    await user.click(screen.getByRole('button', { name: 'Edit lineup' }))

    marker(/^u1, number 7/).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('region', { name: 'Lineup editor' })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Lineup editor' })).toBeNull()

    await user.keyboard(' ')
    expect(marker(/^u1, number 7/)).toHaveAttribute('aria-pressed', 'true')
    await user.keyboard(' ')
    expect(marker(/^u1, number 7/)).toHaveAttribute('aria-pressed', 'false')
  })

  it('swaps from list rows and shows the API error, rolling back', async () => {
    const user = userEvent.setup()
    transferMock.mockRejectedValueOnce(
      new Error('Swap player not found on target team')
    )
    renderTeams({ pitch: false })
    await user.click(screen.getByRole('button', { name: 'Edit lineup' }))
    expect(
      screen.getAllByRole('button', { name: /^Drag u1 / })[0]
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: /^u1, number 7, ST, Team 1$/ })
    )
    await user.click(
      screen.getByRole('button', { name: /^u3, .*Swap with selected player$/ })
    )
    await user.click(screen.getByRole('button', { name: 'Swap players' }))

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Swap player not found on target team'
    )
    expect(screen.queryByText(/^Swapped/)).toBeNull()
    // Rolled back: u1 is still listed on Team 1.
    expect(
      screen.getByRole('button', { name: /^u1, number 7, ST, Team 1$/ })
    ).toBeInTheDocument()
  })

  it('closes a preview whose target filled up after a refetch', async () => {
    const user = userEvent.setup()
    const onTeamsChanged = vi.fn()
    const view = (current: Team[]) => (
      <FeatureFlagContext.Provider value={{ 'pitch-lineup-view': true }}>
        <TeamsDisplay
          matchId="m1"
          teams={current}
          users={users}
          isAdmin
          onTeamsChanged={onTeamsChanged}
        />
      </FeatureFlagContext.Provider>
    )
    const { rerender } = render(view(teams))
    await user.click(screen.getByRole('button', { name: 'Edit lineup' }))
    await user.click(marker(/^u1, number 7, ST, Team 1$/))
    await user.click(
      within(screen.getByRole('group', { name: 'Move to team' })).getByRole(
        'button',
        { name: /^Team 3/ }
      )
    )
    expect(screen.getByRole('button', { name: 'Move player' })).toBeVisible()

    // Refetch: someone else filled Team 3.
    rerender(view([teams[0], teams[1], makeTeam('t3', 3, ['u5', 'u6'])]))
    expect(screen.queryByRole('button', { name: 'Move player' })).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Team 3 is full. Pick a player on it to swap.'
    )
    expect(transferMock).not.toHaveBeenCalled()
  })

  it('offers Undo after Mark all present', async () => {
    const user = userEvent.setup()
    vi.mocked(hostCheckInAllAPI).mockResolvedValue({
      success: true,
      updated: [{ rsvpId: 'r1', userId: 'u1' }],
    })
    vi.mocked(hostCheckInAPI).mockResolvedValue({
      success: true,
      rsvpId: 'r1',
      attended: false,
    })
    renderTeams({
      matchRSVPs: [
        {
          id: 'r1',
          matchId: 'm1',
          userId: 'u1',
          status: 'confirmed',
        } as RSVP,
      ],
    })

    await user.click(
      screen.getByRole('button', { name: 'Mark all present (1)' })
    )
    expect(screen.getByRole('status')).toHaveTextContent('Marked 1 present')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(hostCheckInAPI).toHaveBeenCalledWith('m1', 'u1', false)
  })
})
