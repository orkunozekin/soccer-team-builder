import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  RSVPSuccessCelebration,
  describeRsvpMatch,
} from './RSVPSuccessCelebration'

const match = {
  // 2099-06-16 is a Tuesday.
  date: new Date(2099, 5, 16),
  time: '19:00',
  location: { name: 'Riverside', address: '1 River Rd', lat: 30, lng: -97 },
}

describe('RSVPSuccessCelebration', () => {
  it('describes the real kickoff and venue', () => {
    expect(describeRsvpMatch(match)).toBe('Tue 7:00 PM · Riverside')
    expect(describeRsvpMatch({ ...match, location: null })).toBe('Tue 7:00 PM')
  })

  it('announces a factual confirmation', () => {
    render(<RSVPSuccessCelebration show match={match} onDone={vi.fn()} />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent("You're in.")
    expect(status).toHaveTextContent('Tue 7:00 PM · Riverside')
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
