'use client'

import { resolveTeamColor, teamTextColor } from '@/lib/constants/teamColors'
import { teamLabel } from '@/lib/lineup/lineupEditor'
import { cn } from '@/lib/utils'
import { formatPitchDisplayName } from '@/lib/utils/displayName'
import { formatJerseyDisplay } from '@/lib/utils/jerseyNumber'
import { PitchPosition } from '@/lib/utils/pitchLayout'
import { isGoalkeeper } from '@/lib/utils/teamGenerator'
import { Team } from '@/types/team'
import { User } from '@/types/user'

const GOALKEEPER_DISC_COLOR = '#f5d76e'

/** Lineup edit mode: the marker becomes a selectable button. */
export type MarkerLineupProps = {
  selectedPlayerId: string | null
  selectedTeamId: string | null
  disabled?: boolean
  onTapPlayer: (playerId: string, teamId: string) => void
}

/** "Alex Keeper, number 10, GK, Team 1" for screen readers. */
export function playerAriaLabel(user: User, team: Team): string {
  const parts = [user.displayName || user.email || 'Player']
  if (user.jerseyNumber != null) parts.push(`number ${user.jerseyNumber}`)
  if (user.position) parts.push(user.position)
  parts.push(teamLabel(team))
  return parts.join(', ')
}

interface PlayerMarkerProps {
  user: User
  position: PitchPosition
  team: Team
  isMobile: boolean
  isAdmin: boolean
  /** Admin-only lineup editing; ignored for non-admins. */
  lineup?: MarkerLineupProps
  /** Counter-flip the icon/label so text reads correctly on a flipped pitch */
  counterFlipX?: boolean
  counterFlipY?: boolean
  isCurrentUser?: boolean
}

export function PlayerMarker({
  user,
  position,
  team,
  isMobile,
  isAdmin,
  lineup,
  counterFlipX = false,
  counterFlipY = false,
  isCurrentUser = false,
}: PlayerMarkerProps) {
  const isGK = isGoalkeeper(user.position)
  const discColor = isGK ? GOALKEEPER_DISC_COLOR : resolveTeamColor(team.color)
  const editable = isAdmin && lineup ? lineup : null
  const size = isMobile ? 30 : 40
  const selected = editable?.selectedPlayerId === user.uid
  const swapTarget = Boolean(
    editable?.selectedPlayerId &&
    editable.selectedTeamId &&
    editable.selectedTeamId !== team.id
  )

  const content = (
    <>
      <div
        className={cn(
          'relative flex items-center justify-center rounded-full border shadow-sm',
          isCurrentUser
            ? 'border-on-bright ring-2 ring-pitch-chalk motion-safe:animate-headcount-bump'
            : 'border-white/90',
          selected &&
            'ring-4 ring-primary ring-offset-2 ring-offset-black/40 motion-safe:scale-110',
          swapTarget &&
            'outline-dashed outline-2 outline-offset-2 outline-white/80'
        )}
        style={{
          width: size,
          height: size,
          minWidth: size,
          minHeight: size,
          backgroundColor: discColor,
        }}
      >
        {/* Silhouette ring — denser pro-lineup look without requiring photos */}
        <span
          className="pointer-events-none absolute inset-[2px] rounded-full bg-black/10"
          aria-hidden
        />
        <span
          className={`relative z-[1] font-mono font-bold tabular-nums leading-none ${
            isMobile ? 'text-xs' : 'text-base'
          }`}
          style={{ color: teamTextColor(discColor) }}
        >
          {formatJerseyDisplay(user.jerseyNumber)}
        </span>
      </div>
      {/* Always below the disc — bottom GKs may overflow the pitch edge. */}
      <div
        className={`absolute left-1/2 top-full mt-0 flex -translate-x-1/2 flex-col items-center text-center ${
          isMobile ? 'w-[5.75rem]' : 'w-[7.5rem]'
        }`}
      >
        <span
          className={`block max-w-full whitespace-nowrap font-bold ${
            isGK
              ? // Solid black on a light pill — readable on grass. Avoid
                // leading-none + truncate which clips glyph descenders.
                'rounded-sm bg-white/90 px-1.5 py-0.5 leading-tight text-black shadow-sm'
              : 'truncate leading-none text-white drop-shadow-[0_1px_3px_rgba(0,0,0,1)]'
          } ${isMobile ? 'text-[11px]' : 'text-xs'}`}
          title={user.displayName}
        >
          {formatPitchDisplayName(user.displayName, isMobile ? 14 : 18)}
        </span>
      </div>
    </>
  )

  const placed =
    'absolute z-10 -translate-x-1/2 -translate-y-1/2 transform transition-transform duration-200 ease-out'
  const style = { left: `${position.x}%`, top: `${position.y}%` }
  // Always a positioned box sized to the disc, so the name label sits under
  // the disc whether or not the pitch is counter-flipped.
  const body = (
    <div
      className="relative inline-block"
      style={
        counterFlipX || counterFlipY
          ? {
              transform: `scaleX(${counterFlipX ? -1 : 1}) scaleY(${counterFlipY ? -1 : 1})`,
            }
          : undefined
      }
    >
      {content}
    </div>
  )

  if (!editable) {
    return (
      <div className={placed} style={style}>
        {body}
      </div>
    )
  }

  const label = playerAriaLabel(user, team)
  return (
    <button
      type="button"
      className={cn(
        placed,
        // 44px hit area around the 30/40px disc.
        'flex rounded-full outline-none hover:z-20 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black/40 disabled:cursor-not-allowed',
        isMobile ? 'p-[7px]' : 'p-0.5',
        selected && 'z-20'
      )}
      style={style}
      aria-label={swapTarget ? `${label}. Swap with selected player` : label}
      aria-pressed={selected}
      disabled={editable.disabled}
      onClick={() => editable.onTapPlayer(user.uid, team.id)}
    >
      {body}
    </button>
  )
}
