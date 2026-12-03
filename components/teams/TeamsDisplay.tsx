'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  CheckInStatusLegend,
  type DragData,
  DroppableTeamCard,
  PlayerTile,
  type SwapDropData,
  type TeamCardLineupProps,
} from './DroppableTeamCard'
import { FormationSelect } from './FormationSelect'
import { LineupTargetBar, shortName } from './LineupTargetBar'
import { type MarkerLineupProps, playerAriaLabel } from './PlayerMarker'
import { SoccerPitch } from './SoccerPitch'
import { type UndoEntry, UndoSnackbar } from './UndoSnackbar'
import { useLineupEditor } from './useLineupEditor'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  cancelRSVPAPI,
  hostCheckInAPI,
  hostCheckInAllAPI,
  transferPlayerAPI,
} from '@/lib/api/client'
import { useFeatureFlag } from '@/lib/flags/useFeatureFlag'
import {
  type LineupChange,
  applyLineupChange,
  inverseLineupChange,
  lineupActionsForDrop,
  preferSwapCollision,
  previewLineupChange,
  revalidateLineupChange,
  teamLabel,
} from '@/lib/lineup/lineupEditor'
import { useClubSkillRatings } from '@/lib/skill/useClubSkillRatings'
import {
  type AttendanceLabel,
  getAttendanceLabel,
  hasCheckInWindowStarted,
  isCheckInWindowEnded,
} from '@/lib/utils/checkIn'
import { useAuthStore } from '@/store/authStore'
import { useMatchStore } from '@/store/matchStore'
import { RSVP } from '@/types/rsvp'
import { Team } from '@/types/team'
import { User } from '@/types/user'

type TeamsViewMode = 'pitch' | 'list'

interface TeamsDisplayProps {
  matchId?: string
  teams: Team[]
  users: User[]
  isAdmin?: boolean
  onTeamsChanged?: () => void
  headerActions?: React.ReactNode
  /** When set, the current user's row is highlighted on team cards */
  currentUserId?: string | null
  /** When set (and isAdmin), admins can cancel a player's RSVP from the team card menu */
  matchRSVPs?: RSVP[]
  /** Match kickoff date/time — used to show check-in icons once the window starts */
  matchDate?: Date | null
  matchTime?: string | null
  /** When false, hide admin cancel-RSVP actions (e.g. after kickoff) */
  allowCancelRsvp?: boolean
  /** Last applied formation id (e.g. 4-4-2), shown in the admin dropdown */
  selectedFormation?: string | null
}

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback

const preferSwapTargets: CollisionDetection = args => {
  const hits = pointerWithin(args)
  return preferSwapCollision(hits.length > 0 ? hits : rectIntersection(args))
}

export function TeamsDisplay({
  matchId,
  teams,
  users,
  isAdmin = false,
  onTeamsChanged,
  headerActions,
  currentUserId,
  matchRSVPs = [],
  matchDate = null,
  matchTime = null,
  allowCancelRsvp = true,
  selectedFormation = null,
}: TeamsDisplayProps) {
  const showPitchFlag = useFeatureFlag('pitch-lineup-view')
  const skillBalancedTeams = useFeatureFlag('skill-balanced-teams')
  const canEditLineup = Boolean(isAdmin && matchId && onTeamsChanged)
  const { updateRSVPAttendance, bulkUpdateRSVPAttendance, currentMatch } =
    useMatchStore()
  const [editing, setEditing] = useState(false)
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null)
  const [pageIndex, setPageIndex] = useState(0)
  const [viewMode, setViewMode] = useState<TeamsViewMode>('pitch')
  const [transferError, setTransferError] = useState('')
  const [transferring, setTransferring] = useState<string | null>(null)
  const [hostCheckInBusy, setHostCheckInBusy] = useState<string | null>(null)
  const [markAllPresentBusy, setMarkAllPresentBusy] = useState(false)
  const [activeDrag, setActiveDrag] = useState<{
    user: User
    teamColor: string | null
    attendanceLabel: AttendanceLabel | null
  } | null>(null)
  const [localTeams, setLocalTeams] = useState(teams)
  const [pendingCancel, setPendingCancel] = useState<{
    userId: string
    displayName: string
  } | null>(null)
  const [cancelling, setCancelling] = useState(false)

  // Bumped whenever server teams arrive, so a late rollback can't clobber them.
  const teamsGenRef = useRef(0)
  useEffect(() => {
    teamsGenRef.current++
    setLocalTeams(teams)
  }, [teams])
  const localTeamsRef = useRef(localTeams)
  localTeamsRef.current = localTeams

  // When the flag turns on, show pitch by default (List remains available for DnD).
  useEffect(() => {
    if (!showPitchFlag) return
    setViewMode('pitch')
  }, [showPitchFlag])

  const showPitchView = showPitchFlag && viewMode === 'pitch'

  const attendanceByUserId = useMemo(() => {
    const map = new Map<string, AttendanceLabel>()
    if (!matchDate || !hasCheckInWindowStarted(matchDate, matchTime)) {
      return map
    }
    const windowEnded = isCheckInWindowEnded(matchDate, matchTime)
    for (const rsvp of matchRSVPs) {
      if (rsvp.status !== 'confirmed') continue
      map.set(rsvp.userId, getAttendanceLabel(rsvp, windowEnded))
    }
    return map
  }, [matchDate, matchTime, matchRSVPs])

  const unmarkedConfirmedCount = useMemo(
    () =>
      matchRSVPs.filter(r => r.status === 'confirmed' && r.attended !== true)
        .length,
    [matchRSVPs]
  )

  const showMarkAllPresent =
    isAdmin && Boolean(matchId) && unmarkedConfirmedCount > 0

  // Check-in writes land in the shared match store. Each request remembers the
  // match and signed-in user it started for, and is dropped after unmount.
  const checkInGenRef = useRef(0)
  useEffect(() => {
    const gen = ++checkInGenRef.current
    return () => {
      if (checkInGenRef.current === gen) checkInGenRef.current++
    }
  }, [matchId])
  const hostCheckInBusyRef = useRef(hostCheckInBusy)
  hostCheckInBusyRef.current = hostCheckInBusy
  const checkInGuard = useCallback(() => {
    const gen = checkInGenRef.current
    const uid = useAuthStore.getState().user?.uid ?? null
    return () =>
      gen === checkInGenRef.current &&
      (useAuthStore.getState().user?.uid ?? null) === uid
  }, [])

  const handleHostCheckIn = useCallback(
    async (userId: string, attended: boolean) => {
      // Never overlap the bulk mark or its Undo: an older clear could land
      // after a newer single change.
      if (!matchId || hostCheckInBusy || markAllPresentBusy) return
      setHostCheckInBusy(userId)
      setTransferError('')
      const isCurrent = checkInGuard()
      try {
        const res = await hostCheckInAPI(matchId, userId, attended)
        if (!isCurrent()) return
        updateRSVPAttendance(res.rsvpId, {
          attended: attended ? true : null,
          checkedInAt: attended ? new Date() : null,
          checkInMethod: attended ? 'host' : null,
        })
        onTeamsChanged?.()
      } catch (err) {
        if (isCurrent()) {
          setTransferError(errorMessage(err, 'Failed to update check-in'))
        }
      } finally {
        setHostCheckInBusy(null)
      }
    },
    [
      matchId,
      hostCheckInBusy,
      markAllPresentBusy,
      checkInGuard,
      updateRSVPAttendance,
      onTeamsChanged,
    ]
  )

  /** Clears the host check-ins that "Mark all present" just added. */
  const undoMarkAllPresent = useCallback(
    async (marked: Array<{ rsvpId: string; userId: string }>) => {
      // The snackbar disables Undo while a single check-in saves; this
      // re-checks in case the click raced that.
      if (!matchId || hostCheckInBusyRef.current) return
      setUndoEntry(null)
      setMarkAllPresentBusy(true)
      setTransferError('')
      const isCurrent = checkInGuard()
      try {
        const results = await Promise.allSettled(
          marked.map(item => hostCheckInAPI(matchId, item.userId, false))
        )
        if (!isCurrent()) return
        let failed = 0
        results.forEach(result => {
          if (result.status === 'rejected') {
            failed++
            return
          }
          updateRSVPAttendance(result.value.rsvpId, {
            attended: null,
            checkedInAt: null,
            checkInMethod: null,
          })
        })
        if (failed > 0) {
          setTransferError(
            `Couldn't undo check-in for ${failed} ${
              failed === 1 ? 'player' : 'players'
            }. Try clearing them from the player menu.`
          )
        }
        onTeamsChanged?.()
      } finally {
        setMarkAllPresentBusy(false)
      }
    },
    [matchId, checkInGuard, updateRSVPAttendance, onTeamsChanged]
  )

  const handleMarkAllPresent = useCallback(async () => {
    if (!matchId || markAllPresentBusy || hostCheckInBusy) return
    setMarkAllPresentBusy(true)
    setTransferError('')
    const isCurrent = checkInGuard()
    try {
      const res = await hostCheckInAllAPI(matchId)
      if (!isCurrent()) return
      const now = new Date()
      bulkUpdateRSVPAttendance(
        res.updated.map(item => ({
          rsvpId: item.rsvpId,
          attended: true,
          checkedInAt: now,
          checkInMethod: 'host',
        }))
      )
      onTeamsChanged?.()
      const marked = res.updated
      if (marked.length > 0) {
        setUndoEntry({
          id: Date.now(),
          message: `Marked ${marked.length} present`,
          undo: () => void undoMarkAllPresent(marked),
        })
      }
    } catch (err) {
      if (isCurrent()) {
        setTransferError(errorMessage(err, 'Failed to mark everyone present'))
      }
    } finally {
      setMarkAllPresentBusy(false)
    }
  }, [
    matchId,
    markAllPresentBusy,
    hostCheckInBusy,
    checkInGuard,
    bulkUpdateRSVPAttendance,
    onTeamsChanged,
    undoMarkAllPresent,
  ])

  const onRequestCancelRSVP = useCallback(
    (userId: string, displayName: string) => {
      setPendingCancel({ userId, displayName })
    },
    []
  )

  const handleConfirmCancelRSVP = useCallback(async () => {
    if (!pendingCancel) return
    const rsvp = matchRSVPs.find(
      r => r.userId === pendingCancel.userId && r.status === 'confirmed'
    )
    if (!rsvp) {
      setPendingCancel(null)
      return
    }
    setCancelling(true)
    try {
      await cancelRSVPAPI(rsvp.id)
      setPendingCancel(null)
      onTeamsChanged?.()
    } catch (err) {
      setTransferError(errorMessage(err, 'Failed to cancel RSVP'))
    } finally {
      setCancelling(false)
    }
  }, [pendingCancel, matchRSVPs, onTeamsChanged])

  const teamsSorted = useMemo(() => {
    return [...localTeams].sort(
      (a, b) => (a.teamNumber ?? 0) - (b.teamNumber ?? 0)
    )
  }, [localTeams])

  const pages = useMemo(() => {
    const out: { start: number; end: number; label: string }[] = []
    for (let start = 0; start < teamsSorted.length; start += 2) {
      const end = Math.min(teamsSorted.length, start + 2)
      const teamStart = start + 1
      const teamEnd = end
      const label =
        teamStart === teamEnd
          ? `Team ${teamStart}`
          : `Teams ${teamStart}–${teamEnd}`
      out.push({ start, end, label })
    }
    return out
  }, [teamsSorted])

  const safePageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1))
  const page = pages[safePageIndex]
  const visibleTeams = page
    ? teamsSorted.slice(page.start, page.end)
    : teamsSorted.slice(0, 2)

  const usersById = useMemo(() => {
    const map = new Map(users.map(u => [u.uid, u]))
    return map
  }, [users])

  const editMode = canEditLineup && editing && teamsSorted.length >= 2
  const editor = useLineupEditor(teamsSorted, editMode)

  // Ratings are admin-only: editMode requires isAdmin, and the hook skips
  // loading when given null.
  const ratingClubId =
    editMode && skillBalancedTeams && currentMatch?.id === matchId
      ? (currentMatch?.clubId ?? null)
      : null
  const clubRatings = useClubSkillRatings(ratingClubId)
  const ratings = clubRatings.status === 'loaded' ? clubRatings.ratings : null

  const preview = useMemo(
    () =>
      editor.pending
        ? previewLineupChange(
            teamsSorted,
            editor.pending,
            id => usersById.get(id)?.position,
            ratings
          )
        : null,
    [editor.pending, teamsSorted, usersById, ratings]
  )

  const nameOf = useCallback(
    (playerId: string) => shortName(usersById.get(playerId)),
    [usersById]
  )

  const describeChange = useCallback(
    (change: LineupChange) => {
      if (change.type === 'swap') {
        return `Swapped ${nameOf(change.playerId)} and ${nameOf(change.swapWithPlayerId)}`
      }
      const to = localTeamsRef.current.find(t => t.id === change.toTeamId)
      return `Moved ${nameOf(change.playerId)} to ${to ? teamLabel(to) : 'another team'}`
    },
    [nameOf]
  )

  /** Optimistic apply, then the transfer API; rolls back on failure. */
  const commitLineupChange = useCallback(
    async (change: LineupChange): Promise<boolean> => {
      if (!matchId) return false
      const gen = teamsGenRef.current
      setLocalTeams(current => applyLineupChange(current, change))
      setTransferError('')
      setTransferring(change.playerId)
      try {
        await transferPlayerAPI(
          matchId,
          change.playerId,
          change.toTeamId,
          change.fromTeamId,
          false,
          change.type === 'swap' ? change.swapWithPlayerId : undefined
        )
        onTeamsChanged?.()
        return true
      } catch (err) {
        if (gen === teamsGenRef.current) {
          setLocalTeams(current =>
            applyLineupChange(current, inverseLineupChange(change))
          )
        }
        setTransferError(errorMessage(err, 'Failed to transfer player'))
        return false
      } finally {
        setTransferring(null)
      }
    },
    [matchId, onTeamsChanged]
  )

  const undoLineupChange = useCallback(
    async (change: LineupChange) => {
      setUndoEntry(null)
      const inverse = inverseLineupChange(change)
      const plan = revalidateLineupChange(localTeamsRef.current, inverse)
      if (!plan.ok) {
        const from = localTeamsRef.current.find(t => t.id === inverse.toTeamId)
        setTransferError(
          plan.reason === 'team-full' && from
            ? `Can't undo: ${teamLabel(from)} is full now. Swap instead.`
            : "Can't undo: the lineup changed since."
        )
        return
      }
      await commitLineupChange(inverse)
    },
    [commitLineupChange]
  )

  const confirmPending = useCallback(async () => {
    const change = editor.pending
    if (!change || transferring) return
    // The preview may predate a refetch that filled the target team.
    if (!revalidateLineupChange(localTeamsRef.current, change).ok) {
      editor.revalidate()
      return
    }
    editor.cancel()
    const ok = await commitLineupChange(change)
    if (ok) {
      setUndoEntry({
        id: Date.now(),
        message: describeChange(change),
        undo: () => void undoLineupChange(change),
      })
    }
  }, [
    editor,
    transferring,
    commitLineupChange,
    describeChange,
    undoLineupChange,
  ])

  const dismissUndo = useCallback(() => setUndoEntry(null), [])

  const busy = transferring != null
  const markerLineup: MarkerLineupProps | undefined = editMode
    ? {
        selectedPlayerId: editor.selection?.playerId ?? null,
        selectedTeamId: editor.selection?.teamId ?? null,
        disabled: busy,
        onTapPlayer: editor.tapPlayer,
      }
    : undefined
  const cardLineup: TeamCardLineupProps | undefined = editMode
    ? {
        selectedPlayerId: editor.selection?.playerId ?? null,
        selectedTeamId: editor.selection?.teamId ?? null,
        busy,
        onTapPlayer: editor.tapPlayer,
        onTapTeam: editor.tapTeam,
        playerLabel: playerAriaLabel,
      }
    : undefined

  // Mouse and touch are separate so a long-press on the handle drags while a
  // normal swipe still scrolls the page.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 6 },
    }),
    useSensor(KeyboardSensor)
  )

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DragData | undefined
    if (!data?.playerId) {
      setActiveDrag(null)
      return
    }
    const user = usersById.get(data.playerId)
    const fromTeam = localTeams.find(t => t.id === data.fromTeamId)
    if (!user) {
      setActiveDrag(null)
      return
    }
    setActiveDrag({
      user,
      teamColor: fromTeam?.color ?? null,
      attendanceLabel: attendanceByUserId.get(data.playerId) ?? null,
    })
  }

  const handleDragCancel = () => {
    setActiveDrag(null)
  }

  // Drag is a shortcut into the same flow as tap-then-tap: dropping on a
  // player proposes a swap, dropping on a team proposes a move, and both go
  // through the preview.
  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null)
    const { active, over } = event
    if (!editMode || !over || busy) return
    const data = active.data.current as DragData | undefined
    if (!data?.playerId || !data.fromTeamId) return
    const swapTarget = over.data.current as SwapDropData | undefined
    const targetTeamId =
      swapTarget?.kind === 'swap' ? swapTarget.teamId : String(over.id)

    editor.run(
      lineupActionsForDrop(
        { playerId: data.playerId, teamId: data.fromTeamId },
        swapTarget?.kind === 'swap'
          ? {
              kind: 'player',
              playerId: swapTarget.playerId,
              teamId: swapTarget.teamId,
            }
          : { kind: 'team', teamId: targetTeamId }
      )
    )
  }

  const listContent = (
    <div
      // Side by side only when each card gets ~17rem; the teams column is
      // narrow next to the match details on desktop.
      className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-4"
    >
      {visibleTeams.map(team => {
        const teamUsers = team.playerIds
          .map(userId => usersById.get(userId))
          .filter((u): u is User => !!u)

        return (
          <div key={team.id} className="min-w-0">
            <DroppableTeamCard
              team={team}
              teamUsers={teamUsers}
              transferring={transferring}
              lineup={cardLineup}
              currentUserId={currentUserId}
              isAdmin={isAdmin}
              attendanceByUserId={attendanceByUserId}
              onHostCheckIn={
                isAdmin && attendanceByUserId.size > 0
                  ? handleHostCheckIn
                  : undefined
              }
              onCancelRSVP={
                isAdmin && allowCancelRsvp && matchRSVPs.length > 0
                  ? onRequestCancelRSVP
                  : undefined
              }
            />
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="min-w-0 space-y-2 overflow-x-clip">
      <AlertDialog
        open={!!pendingCancel}
        onOpenChange={open => !open && setPendingCancel(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel RSVP?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingCancel ? (
                <>
                  Cancel RSVP for{' '}
                  <strong>{pendingCancel.displayName || 'this player'}</strong>?
                  They will be removed from the team.
                </>
              ) : (
                'They will be removed from the team.'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>
              Keep RSVP
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={e => {
                e.preventDefault()
                handleConfirmCancelRSVP()
              }}
              disabled={cancelling}
              className={buttonVariants({ variant: 'destructive' })}
            >
              {cancelling ? 'Cancelling…' : 'Cancel RSVP'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h2 className="min-w-0 truncate font-display text-3xl font-extrabold uppercase tracking-[0.02em]">
          Teams
        </h2>
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {pages.length > 1
            ? pages.map((p, i) => (
                <Button
                  key={`${p.start}-${p.end}`}
                  size="sm"
                  className="h-9"
                  variant={i === safePageIndex ? 'default' : 'outline'}
                  onClick={() => setPageIndex(i)}
                >
                  {p.label}
                </Button>
              ))
            : null}
          {canEditLineup && teamsSorted.length >= 2 ? (
            <Button
              type="button"
              size="sm"
              className="h-9"
              variant={editMode ? 'default' : 'outline'}
              aria-pressed={editMode}
              onClick={() => setEditing(on => !on)}
            >
              {editMode ? 'Done editing' : 'Edit lineup'}
            </Button>
          ) : null}
          {showMarkAllPresent ? (
            <Button
              size="sm"
              variant="outline"
              disabled={markAllPresentBusy || hostCheckInBusy != null}
              onClick={handleMarkAllPresent}
            >
              {markAllPresentBusy
                ? 'Marking present…'
                : `Mark all present (${unmarkedConfirmedCount})`}
            </Button>
          ) : null}
          {headerActions ? headerActions : null}
        </div>
      </div>

      {showPitchFlag || (isAdmin && matchId && teamsSorted.length > 0) ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          {showPitchFlag ? (
            <div
              className="inline-flex rounded-md border border-input p-0.5"
              role="group"
              aria-label="Teams view"
            >
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                className="h-8 px-3"
                onClick={() => setViewMode('list')}
              >
                List
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'pitch' ? 'default' : 'ghost'}
                className="h-8 px-3"
                onClick={() => setViewMode('pitch')}
              >
                Pitch
              </Button>
            </div>
          ) : null}
          {isAdmin && matchId && teamsSorted.length > 0 ? (
            <FormationSelect
              matchId={matchId}
              value={selectedFormation}
              onApplied={() => onTeamsChanged?.()}
            />
          ) : null}
        </div>
      ) : null}

      {!showPitchView && attendanceByUserId.size > 0 ? (
        <CheckInStatusLegend />
      ) : null}

      {transferError && (
        <div
          role="alert"
          className="rounded-md border border-danger-wash/60 bg-alert-bg/40 p-3 text-sm font-medium text-alert-text"
        >
          {transferError}
        </div>
      )}

      {showPitchView ? (
        <SoccerPitch
          teams={visibleTeams}
          users={users}
          matchRSVPs={matchRSVPs}
          isAdmin={isAdmin}
          currentUserId={currentUserId}
          lineup={markerLineup}
        />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={preferSwapTargets}
          onDragStart={handleDragStart}
          onDragCancel={handleDragCancel}
          onDragEnd={handleDragEnd}
        >
          {listContent}
          <DragOverlay dropAnimation={null}>
            {activeDrag ? (
              <div className="min-w-[220px] rounded-md border border-input bg-card shadow-lg">
                <PlayerTile
                  user={activeDrag.user}
                  teamColor={activeDrag.teamColor}
                  showGrip
                  attendanceLabel={activeDrag.attendanceLabel}
                  className="cursor-grabbing"
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {(editMode && editor.selection) || undoEntry ? (
        // Sit above the phone club tab bar when it shows (AppShell sets
        // --club-tab-bar-offset); the bar already clears the safe area.
        <div className="sticky bottom-[var(--club-tab-bar-offset,0px)] z-30 space-y-2 pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-var(--club-tab-bar-offset,0px)))] pt-2">
          {undoEntry ? (
            <UndoSnackbar
              entry={undoEntry}
              busy={busy || markAllPresentBusy || hostCheckInBusy != null}
              onDismiss={dismissUndo}
            />
          ) : null}
          {editMode && editor.selection ? (
            <LineupTargetBar
              teams={teamsSorted}
              usersById={usersById}
              selection={editor.selection}
              pending={editor.pending}
              preview={preview}
              notice={editor.notice}
              busy={busy}
              onTapTeam={editor.tapTeam}
              onBack={editor.back}
              onCancel={editor.cancel}
              onConfirm={() => void confirmPending()}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
