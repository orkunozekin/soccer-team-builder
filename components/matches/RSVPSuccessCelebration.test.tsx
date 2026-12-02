import { render, screen } from '@testing-library/react'
import { format } from 'date-fns'
import { describe, expect, it, vi } from 'vitest'
import {
  RSVPSuccessCelebration,
  describeRsvpMatch,
} from './RSVPSuccessCelebration'

// Kickoff is Tue 2099-06-16 7:00 PM in Chicago (00:00 UTC the next day).
// The copy is shown in the viewer's timezone, so derive the expected text
// from that instant instead of assuming the runner's timezone.
const KICKOFF = new Date('2099-06-17T00:00:00Z')
const WHEN = format(KICKOFF, 'EEE h:mm a')

const match = {
  date: KICKOFF,
  time: '19:00',
  location: { name: 'Riverside', address: '1 River Rd', lat: 30, lng: -97 },
}

describe('RSVPSuccessCelebration', () => {
  it('describes the real kickoff and venue', () => {
    expect(describeRsvpMatch(match)).toBe(`${WHEN} · Riverside`)
    expect(describeRsvpMatch({ ...match, location: null })).toBe(WHEN)
  })

  it('announces a factual confirmation', () => {
    render(<RSVPSuccessCelebration show match={match} onDone={vi.fn()} />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent("You're in.")
    expect(status).toHaveTextContent(`${WHEN} · Riverside`)
  })

  it('guards every animation with motion-safe and hides confetti under reduced motion', () => {
    const { container } = render(
      <RSVPSuccessCelebration show match={match} onDone={vi.fn()} />
    )
    const animated = container.querySelectorAll('[class*="animate-"]')
    expect(animated.length).toBeGreaterThan(0)
    animated.forEach(el => {
      el.className
        .toString()
        .split(/\s+/)
        .filter(c => c.includes('animate-'))
        .forEach(c => expect(c).toMatch(/^motion-safe:/))
    })
    expect(screen.getByTestId('rsvp-confetti').className).toContain(
      'motion-reduce:hidden'
    )
    expect(container.innerHTML).not.toMatch(/\bred-\d/)
  })

  it('renders nothing when hidden', () => {
    const { container } = render(
      <RSVPSuccessCelebration show={false} match={match} onDone={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })
})
