import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatInTimeZone } from 'date-fns-tz'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CheckInButton } from './CheckInButton'
import type { Match } from '@/types/match'
import type { RSVP } from '@/types/rsvp'

const checkInAPIMock = vi.fn()
vi.mock('@/lib/api/client', () => ({
  checkInAPI: (...args: unknown[]) => checkInAPIMock(...args),
}))

// Kickoff 10 minutes from now, expressed in Central Time like real matches,
// so the check-in window is open whatever the runner's timezone.
const CT = 'America/Chicago'
const kickoff = new Date(Date.now() + 10 * 60 * 1000)
const ctDay = formatInTimeZone(kickoff, CT, 'yyyy-MM-dd')
const ctOffset = formatInTimeZone(kickoff, CT, 'xxx')

const match: Match = {
  id: 'match1',
  date: new Date(`${ctDay}T12:00:00${ctOffset}`),
  time: formatInTimeZone(kickoff, CT, 'HH:mm'),
  location: { name: 'Field', address: 'Field', lat: 30, lng: -97 },
  rsvpOpen: true,
  rsvpOpenAt: null,
  rsvpCloseAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

const rsvp = {
  id: 'r1',
  matchId: 'match1',
  userId: 'u1',
  status: 'confirmed',
  attended: null,
} as unknown as RSVP

function mockGeolocationError(code: number) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (_ok: unknown, fail: (e: unknown) => void) =>
        fail({ code, message: 'denied' }),
    },
  })
}

describe('CheckInButton', () => {
  beforeEach(() => checkInAPIMock.mockReset())

  it('after a location error, relabels to Try again and announces the error', async () => {
    const user = userEvent.setup()
    mockGeolocationError(1)
    render(<CheckInButton match={match} userRsvp={rsvp} />)

    await user.click(
      screen.getByRole('button', { name: 'Check in at the field' })
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Location permission denied'
    )
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
    expect(checkInAPIMock).not.toHaveBeenCalled()
  })

  it('without a pinned venue, tells the player the host can mark them present', () => {
    render(
      <CheckInButton match={{ ...match, location: null }} userRsvp={rsvp} />
    )
    expect(screen.getByText(/they can mark you present/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Check in at the field' })
    ).toBeDisabled()
  })
})
