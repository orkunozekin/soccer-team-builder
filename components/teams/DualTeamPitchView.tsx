'use client'

import { PitchSurface } from './PitchSurface'
import { type MarkerLineupProps, PlayerMarker } from './PlayerMarker'
import type { PlayerOnPitch } from '@/lib/utils/pitchLayout'
import { Team } from '@/types/team'

interface DualTeamPitchViewProps {
  teamTop: Team
  teamBottom: Team
  playersTop: PlayerOnPitch[]
  playersBottom: PlayerOnPitch[]
  isMobile: boolean
  isAdmin: boolean
  /** Admin lineup edit mode for the markers. */
  lineup?: MarkerLineupProps
  currentUserId?: string | null
}

/**
 * One mirrored pitch for teams 1–2.
 * Top half attacks down; bottom half attacks up.
 */
export function DualTeamPitchView({
  teamTop,
  teamBottom,
  playersTop,
  playersBottom,
  isMobile,
  isAdmin,
  lineup,
  currentUserId = null,
}: DualTeamPitchViewProps) {
  // IFAB vertical pitch: width/length = 68/105 (goals top & bottom).
  // Must match PitchMarkings viewBox or lines stretch incorrectly.
  const aspectRatio = `${68 / 105}`

  return (
    // pb reserves layout space so bottom-edge name labels can overflow the
    // grass without colliding with the next section.
    <div className="relative w-full pb-5 duration-300 animate-in fade-in-0">
      <div className="relative w-full" style={{ aspectRatio }}>
        <div className="relative h-full w-full overflow-visible">
          <PitchSurface />
          {playersTop.map(({ user, position }) => (
            <PlayerMarker
              key={`top-${user.uid}`}
              user={user}
              position={position}
              team={teamTop}
              isMobile={isMobile}
              isAdmin={isAdmin}
              lineup={lineup}
              isCurrentUser={currentUserId === user.uid}
            />
          ))}
          {playersBottom.map(({ user, position }) => (
            <PlayerMarker
              key={`bottom-${user.uid}`}
              user={user}
              position={position}
              team={teamBottom}
              isMobile={isMobile}
              isAdmin={isAdmin}
              lineup={lineup}
              isCurrentUser={currentUserId === user.uid}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
