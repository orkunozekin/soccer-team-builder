'use client'

import { PitchSurface } from './PitchSurface'
import { type MarkerLineupProps, PlayerMarker } from './PlayerMarker'
import type { PlayerOnPitch } from '@/lib/utils/pitchLayout'
import { Team } from '@/types/team'

interface SinglePitchViewProps {
  team: Team
  players: PlayerOnPitch[]
  isMobile: boolean
  isAdmin: boolean
  /** Admin lineup edit mode for the markers. */
  lineup?: MarkerLineupProps
  flipX?: boolean
  flipY?: boolean
  currentUserId?: string | null
}

export function SinglePitchView({
  team,
  players,
  isMobile,
  isAdmin,
  lineup,
  flipX = false,
  flipY = false,
  currentUserId = null,
}: SinglePitchViewProps) {
  const scaleX = flipX ? -1 : 1
  const scaleY = flipY ? -1 : 1
  const pitchTransform =
    scaleX === 1 && scaleY === 1
      ? undefined
      : `scaleX(${scaleX}) scaleY(${scaleY})`

  // IFAB vertical pitch: width/length = 68/105 (goals top & bottom).
  // Must match PitchMarkings viewBox or lines stretch incorrectly.
  const aspectRatio = `${68 / 105}`

  return (
    // pb reserves layout space so bottom-edge name labels can overflow the
    // grass without colliding with the next section.
    <div className="relative w-full pb-5 duration-300 animate-in fade-in-0">
      <div
        className="relative w-full"
        style={{
          aspectRatio,
          transform: pitchTransform,
          transformOrigin: 'center',
        }}
      >
        <div className="relative h-full w-full overflow-visible">
          <PitchSurface />
          {players.map(({ user, position }) => (
            <PlayerMarker
              key={user.uid}
              user={user}
              position={position}
              team={team}
              isMobile={isMobile}
              isAdmin={isAdmin}
              lineup={lineup}
              counterFlipX={flipX}
              counterFlipY={flipY}
              isCurrentUser={currentUserId === user.uid}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
