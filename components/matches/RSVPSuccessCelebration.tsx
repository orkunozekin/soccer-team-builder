'use client'

import { useEffect } from 'react'
import { format } from 'date-fns'
import { SoccerBallIcon } from '@/components/icons/SoccerBallIcon'
import { cn } from '@/lib/utils'
import { locationDisplayName } from '@/lib/utils/location'
import { getMatchStart } from '@/lib/utils/rsvpScheduler'
import type { Match } from '@/types/match'

interface RSVPSuccessCelebrationProps {
  show: boolean
  match: Pick<Match, 'date' | 'time' | 'location'>
  onDone: () => void
}

const CONFETTI = [
  { left: '12%', delay: '0ms', color: 'bg-primary' },
  { left: '22%', delay: '120ms', color: 'bg-confetti' },
  { left: '35%', delay: '60ms', color: 'bg-primary/70' },
  { left: '48%', delay: '180ms', color: 'bg-primary' },
  { left: '58%', delay: '40ms', color: 'bg-confetti' },
  { left: '68%', delay: '140ms', color: 'bg-primary/80' },
  { left: '78%', delay: '90ms', color: 'bg-primary' },
  { left: '88%', delay: '200ms', color: 'bg-confetti' },
]

/** "Tue 7:00 PM · Riverside" from the match's own kickoff and venue. */
export function describeRsvpMatch(
  match: Pick<Match, 'date' | 'time' | 'location'>
): string {
  const kickoff = getMatchStart(new Date(match.date), match.time)
  const venue = match.location ? locationDisplayName(match.location) : null
  const when = format(kickoff, 'EEE h:mm a')
  return venue ? `${when} · ${venue}` : when
}

/**
 * RSVP confirmation. Under reduced motion the confetti, bounce and ring are
 * dropped and the card shows statically, so the feedback still lands.
 */
export function RSVPSuccessCelebration({
  show,
  match,
  onDone,
}: RSVPSuccessCelebrationProps) {
  useEffect(() => {
    if (!show) return
    const timer = setTimeout(onDone, 2800)
    return () => clearTimeout(timer)
  }, [show, onDone])

  if (!show) return null

  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
      role="status"
      aria-live="polite"
    >
      <div
        className="absolute inset-0 overflow-hidden motion-reduce:hidden"
        aria-hidden
        data-testid="rsvp-confetti"
      >
        {CONFETTI.map((piece, i) => (
          <span
            key={i}
            className={cn(
              'absolute top-0 h-3 w-2 rounded-sm opacity-90 motion-safe:animate-confetti-fall',
              piece.color
            )}
            style={{ left: piece.left, animationDelay: piece.delay }}
          />
        ))}
      </div>

      <div className="relative flex flex-col items-center gap-3 rounded-2xl border-2 border-primary bg-popover px-10 py-8 text-center shadow-2xl motion-safe:animate-scale-in">
        <div
          aria-hidden
          className="absolute -inset-1 rounded-2xl border-2 border-primary/40 motion-safe:animate-pulse-ring motion-reduce:hidden"
        />
        <SoccerBallIcon className="h-16 w-16 motion-safe:animate-ball-bounce" />
        <p className="font-display text-4xl font-black uppercase text-chalk">
          You&apos;re in.
        </p>
        <p className="text-sm font-medium text-muted-foreground">
          {describeRsvpMatch(match)}
        </p>
      </div>
    </div>
  )
}
