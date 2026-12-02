'use client'

import type { HTMLAttributes } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import {
  CheckCircle2,
  CircleDashed,
  GripVertical,
  MoreVertical,
  XCircle,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { resolveTeamColor, teamTextColor } from '@/lib/constants/teamColors'
import {
  SWAP_DROP_PREFIX,
  teamHasRoom,
  teamLabel,
} from '@/lib/lineup/lineupEditor'
import { cn } from '@/lib/utils'
import type { AttendanceLabel } from '@/lib/utils/checkIn'
import {
  formatJerseyDisplay,
  formatPositionDisplay,
} from '@/lib/utils/jerseyNumber'
import { isGoalkeeper } from '@/lib/utils/teamGenerator'
import { Team } from '@/types/team'
import { User } from '@/types/user'

export type DragData = { playerId: string; fromTeamId: string }
export type SwapDropData = { kind: 'swap'; playerId: string; teamId: string }

/** Lineup edit-mode wiring for a list row. */
export type RowSelectProps = {
  label: string
  selected: boolean
  swapTarget: boolean
  disabled?: boolean
  onSelect: () => void
}

export function CheckInStatusIcon({
  label,
  className,
}: {
  label: AttendanceLabel
  className?: string
}) {
  const statusText = label === 'Pending' ? 'Pending check-in' : label
  const icon =
    label === 'Present' ? (
      <CheckCircle2
        className={cn('h-4 w-4 shrink-0 text-success', className)}
        aria-hidden
      />
    ) : label === 'No-show' ? (
      <XCircle
        className={cn('h-4 w-4 shrink-0 text-danger', className)}
        aria-hidden
      />
    ) : (
      <CircleDashed
        className={cn('h-4 w-4 shrink-0 text-warning-icon', className)}
        aria-hidden
      />
    )

  return (
    <span
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center"
      title={statusText}
      aria-label={statusText}
    >
      {icon}
    </span>
  )
}

export function CheckInStatusLegend({ className }: { className?: string }) {
  return (
    <ul
      className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground',
        className
      )}
      aria-label="Check-in status legend"
    >
      <li className="inline-flex items-center gap-1.5">
        <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden />
        Present
      </li>
      <li className="inline-flex items-center gap-1.5">
        <CircleDashed className="h-3.5 w-3.5 text-warning-icon" aria-hidden />
        Pending
      </li>
      <li className="inline-flex items-center gap-1.5">
        <XCircle className="h-3.5 w-3.5 text-danger" aria-hidden />
        No-show
      </li>
    </ul>
  )
}

/** Presentational player row used in team lists and the drag overlay. */
export function PlayerTile({
  user,
  teamColor,
  showGrip = false,
  gripProps,
  isCurrentUser = false,
  isAdmin = false,
  onCancelRSVP,
  attendanceLabel,
  onHostCheckIn,
  select,
  className,
}: {
  user: User
  teamColor?: string | null
  showGrip?: boolean
  gripProps?: HTMLAttributes<HTMLSpanElement>
  /** Lineup edit mode: the jersey and name become a select button. */
  select?: RowSelectProps
  isCurrentUser?: boolean
  isAdmin?: boolean
  onCancelRSVP?: (userId: string, displayName: string) => void
  /** When set, shows a colored check-in status icon at the trailing edge. */
  attendanceLabel?: AttendanceLabel | null
  /** Admin host override: mark present / clear check-in */
  onHostCheckIn?: (userId: string, attended: boolean) => void
  className?: string
}) {
  const displayName = user.displayName || user.email || ''
  const showMenu = Boolean(
    isAdmin && (onCancelRSVP || (onHostCheckIn && attendanceLabel))
  )
  const isPresent = attendanceLabel === 'Present'

  const identity = (
    <>
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
        style={{
          backgroundColor: resolveTeamColor(teamColor),
          color: teamTextColor(teamColor),
        }}
      >
        {formatJerseyDisplay(user.jerseyNumber)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate leading-tight" title={displayName}>
          {displayName}
        </span>
        {user.position ? (
          <span
            className={cn(
              'block truncate text-xs leading-tight text-muted-foreground',
              isGoalkeeper(user.position) && 'font-medium text-warning'
            )}
          >
            {formatPositionDisplay(user.position)}
          </span>
        ) : null}
      </span>
    </>
  )

  return (
    <div
      className={cn(
        '-mx-1 flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1.5 text-sm sm:gap-2 sm:px-2',
        isCurrentUser && 'bg-primary/20 font-medium ring-1 ring-primary/50',
        select?.selected && 'bg-primary/15 ring-2 ring-primary',
        select?.swapTarget &&
          !select.selected &&
          'outline-dashed outline-1 -outline-offset-1 outline-fog/70',
        className
      )}
      // WebKit: do not turn jersey + name + position into a Maps link.
      {...{ 'x-apple-data-detectors': 'false' }}
    >
      {showGrip && (
        <span
          {...gripProps}
          className="-my-1.5 flex h-11 w-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          title="Drag to another team or onto a player"
          aria-label={`Drag ${displayName} to another team or onto a player`}
        >
          <GripVertical className="h-5 w-5" />
        </span>
      )}
      {select ? (
        <button
          type="button"
          className="-my-1.5 flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed sm:gap-2"
          aria-label={
            select.swapTarget
              ? `${select.label}. Swap with selected player`
              : select.label
          }
          aria-pressed={select.selected}
          disabled={select.disabled}
          onClick={select.onSelect}
        >
          {identity}
        </button>
      ) : (
        identity
      )}
      {(attendanceLabel || showMenu) && (
        <div className="flex shrink-0 items-center gap-0.5">
          {attendanceLabel ? (
            <CheckInStatusIcon label={attendanceLabel} />
          ) : null}
          {showMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  aria-label="Player actions"
                  onClick={e => e.stopPropagation()}
                >
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onHostCheckIn && attendanceLabel ? (
                  <DropdownMenuItem
                    onClick={() => onHostCheckIn(user.uid, !isPresent)}
                  >
                    {isPresent ? 'Clear check-in' : 'Mark present'}
                  </DropdownMenuItem>
                ) : null}
                {onCancelRSVP ? (
                  <DropdownMenuItem
                    className="text-danger focus:text-danger"
                    onClick={() => onCancelRSVP(user.uid, displayName)}
                  >
                    Cancel RSVP
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      )}
    </div>
  )
}

function DraggablePlayerRow({
  user,
  team,
  editing,
  transferring,
  isCurrentUser,
  isAdmin,
  onCancelRSVP,
  attendanceLabel,
  onHostCheckIn,
  select,
}: {
  user: User
  team: Team
  editing: boolean
  transferring: string | null
  isCurrentUser: boolean
  isAdmin: boolean
  onCancelRSVP?: (userId: string, displayName: string) => void
  attendanceLabel?: AttendanceLabel | null
  onHostCheckIn?: (userId: string, attended: boolean) => void
  select?: RowSelectProps
}) {
  const id = `player:${user.uid}:${team.id}`
  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id,
    data: { playerId: user.uid, fromTeamId: team.id } satisfies DragData,
    disabled: !editing,
  })
  // Dropping a dragged player onto this row swaps the two.
  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `${SWAP_DROP_PREFIX}${user.uid}:${team.id}`,
    data: {
      kind: 'swap',
      playerId: user.uid,
      teamId: team.id,
    } satisfies SwapDropData,
    disabled: !editing,
  })

  return (
    <div
      ref={node => {
        setDragRef(node)
        setDropRef(node)
      }}
      className={cn(
        'rounded-md',
        (isDragging || transferring === user.uid) && 'opacity-40',
        isOver && !isDragging && 'ring-2 ring-ring'
      )}
    >
      <PlayerTile
        user={user}
        teamColor={team.color}
        showGrip={editing}
        gripProps={{ ...listeners, ...attributes }}
        isCurrentUser={isCurrentUser}
        isAdmin={isAdmin}
        onCancelRSVP={onCancelRSVP}
        attendanceLabel={attendanceLabel}
        onHostCheckIn={onHostCheckIn}
        select={select}
      />
    </div>
  )
}

/** Lineup edit mode wiring for a whole team card. */
export type TeamCardLineupProps = {
  selectedPlayerId: string | null
  selectedTeamId: string | null
  busy: boolean
  onTapPlayer: (playerId: string, teamId: string) => void
  onTapTeam: (teamId: string) => void
  playerLabel: (user: User, team: Team) => string
}

export interface DroppableTeamCardProps {
  team: Team
  teamUsers: User[]
  transferring: string | null
  currentUserId?: string | null
  isAdmin?: boolean
  onCancelRSVP?: (userId: string, displayName: string) => void
  onHostCheckIn?: (userId: string, attended: boolean) => void
  /** userId → check-in status; omit/empty to hide icons */
  attendanceByUserId?: Map<string, AttendanceLabel>
  /** Present only while an admin has "Edit lineup" on. */
  lineup?: TeamCardLineupProps
}

export function DroppableTeamCard({
  team,
  teamUsers,
  transferring,
  currentUserId,
  isAdmin = false,
  onCancelRSVP,
  onHostCheckIn,
  attendanceByUserId,
  lineup,
}: DroppableTeamCardProps) {
  const editing = Boolean(lineup)
  const { isOver, setNodeRef } = useDroppable({
    id: team.id,
    disabled: !editing,
  })
  const selectingFromOtherTeam = Boolean(
    lineup?.selectedPlayerId && lineup.selectedTeamId !== team.id
  )
  const hasRoom = teamHasRoom(team)

  return (
    <Card
      ref={setNodeRef}
      className={cn(
        'min-w-0 overflow-hidden',
        editing && 'outline outline-1 outline-transparent hover:outline-border',
        isOver && editing && 'outline-2 outline-ring ring-2 ring-ring',
        selectingFromOtherTeam && 'outline-dashed outline-fog/70'
      )}
    >
      <CardHeader>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <CardTitle className="min-w-0">{teamLabel(team)}</CardTitle>
          <Badge
            style={{
              backgroundColor: resolveTeamColor(team.color),
              color: teamTextColor(team.color),
            }}
            className="shrink-0"
          >
            {team.playerIds.length}/{team.maxSize}
          </Badge>
        </div>
        {lineup && selectingFromOtherTeam ? (
          hasRoom ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 min-h-11 w-full"
              disabled={lineup.busy}
              onClick={() => lineup.onTapTeam(team.id)}
            >
              Move here
            </Button>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              Full. Tap a player below to swap.
            </p>
          )
        ) : null}
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {teamUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground">No players assigned</p>
          ) : (
            teamUsers.map(user => (
              <DraggablePlayerRow
                key={user.uid}
                user={user}
                team={team}
                editing={editing}
                transferring={transferring}
                isCurrentUser={
                  currentUserId != null && user.uid === currentUserId
                }
                isAdmin={isAdmin}
                onCancelRSVP={onCancelRSVP}
                onHostCheckIn={onHostCheckIn}
                attendanceLabel={attendanceByUserId?.get(user.uid) ?? null}
                select={
                  lineup
                    ? {
                        label: lineup.playerLabel(user, team),
                        selected: lineup.selectedPlayerId === user.uid,
                        swapTarget: selectingFromOtherTeam,
                        disabled: lineup.busy,
                        onSelect: () => lineup.onTapPlayer(user.uid, team.id),
                      }
                    : undefined
                }
              />
            ))
          )}
        </div>
      </CardContent>
    </Card>
  )
}
