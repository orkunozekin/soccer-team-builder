import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NextMatchHero } from './NextMatchHero'
import { getRosterFill } from '@/lib/utils/rosterFill'
import type { Match } from '@/types/match'

const match: Match = {
  id: 'm1',
  date: new Date('2099-06-16T19:00:00'),
  time: '19:00',
  location: { name: 'Riverside', address: 'x', lat: 30, lng: -97 },
  rsvpOpen: true,
  rsvpOpenAt: null,
  rsvpCloseAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
}

describe('NextMatchHero', () => {
  it('includes the visible headcount in the link name', () => {
    const fill = getRosterFill(14)
    render(<NextMatchHero match={match} href="/m/m1" rsvpCount={14} />)
    expect(screen.getByRole('link').getAttribute('aria-label')).toContain(
      `${fill.confirmed} of ${fill.capacity} in.`
    )
  })

  it('uses the primary token, not legacy red classes', () => {
    const { container } = render(
      <NextMatchHero match={match} href="/m/m1" rsvpCount={3} />
    )
    expect(container.innerHTML).toContain('bg-primary')
    expect(container.innerHTML).not.toMatch(/\bred-\d/)
  })
})
