'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RSVPPositionModal } from '@/components/matches/RSVPPositionModal'
import { RSVPSuccessCelebration } from '@/components/matches/RSVPSuccessCelebration'
import { ProfileCompleteModal } from '@/components/profile/ProfileCompleteModal'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { cancelRSVPAPI, confirmRSVPAPI } from '@/lib/api/client'
import { useAuth } from '@/lib/hooks/useAuth'
import { useIsClubAdmin } from '@/lib/hooks/useClubMemberships'
import { getUserRSVP } from '@/lib/services/rsvpService'
import { cn } from '@/lib/utils'
import { getTeamPositionOccupancy } from '@/lib/utils/pitchLayout'
import { isProfileComplete } from '@/lib/utils/profile'
import { hasMatchStarted } from '@/lib/utils/rsvpScheduler'
import { isGoalkeeper } from '@/lib/utils/teamGenerator'
import { useMatchStore } from '@/store/matchStore'
import { Match } from '@/types/match'
import { Team } from '@/types/team'
import { User } from '@/types/user'

interface RSVPButtonProps {
  match: Match
  onTeamsRegenerated?: () => void | Promise<void>
  /** Call when backend says RSVP is closed so the parent can refetch the match and update UI */
  onMatchRefetch?: () => void | Promise<void>
  /** Called after a successful RSVP confirmation */
  onRsvpSuccess?: () => void
  teams?: Team[]
  rosterUsers?: User[]
  currentUserId?: string | null
}

export function RSVPButton({
  match,
  onTeamsRegenerated,
  onMatchRefetch,
  onRsvpSuccess,
  teams = [],
  rosterUsers = [],
  currentUserId = null,
}: RSVPButtonProps) {
  const { user, userData } = useAuth()
  const { isClubAdmin: canManageMatch } = useIsClubAdmin(match.clubId)
  const profileComplete = isProfileComplete(userData)
  const { matchRSVPs, addRSVP, removeRSVP } = useMatchStore()
  const [hasRSVPed, setHasRSVPed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false)
  const [positionModalOpen, setPositionModalOpen] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false)
  const [showCelebration, setShowCelebration] = useState(false)
  const [justRsvped, setJustRsvped] = useState(false)

  const rsvpButtonRef = useRef<HTMLButtonElement>(null)

  const dismissCelebration = useCallback(() => setShowCelebration(false), [])

  const uid = currentUserId ?? user?.uid ?? null
  const userTeam = uid ? teams.find(t => t.playerIds.includes(uid)) : undefined
  const positionOccupancy = useMemo(
    () => getTeamPositionOccupancy(userTeam, rosterUsers),
    [userTeam, rosterUsers]
  )
  const goalkeeperCount = useMemo(
    () =>
      matchRSVPs.filter(
        r =>
          r.matchId === match.id &&
          r.status === 'confirmed' &&
          isGoalkeeper(r.position ?? null)
      ).length,
    [matchRSVPs, match.id]
  )
  useEffect(() => {
    if (user && matchRSVPs.length > 0) {
      const userRSVP = matchRSVPs.find(r => r.userId === user.uid)
      setHasRSVPed(!!userRSVP)
    } else {
      const checkRSVP = async () => {
        if (user) {
          const rsvp = await getUserRSVP(match.id, user.uid)
          setHasRSVPed(!!rsvp)
        }
      }
      checkRSVP()
    }
  }, [user, match.id, matchRSVPs])

  /** Resolves `false` on failure so the position modal stays open. */
  const submitConfirmRSVP = async (
    positionOverride?: string | null
  ): Promise<boolean> => {
    if (!user || !match.rsvpOpen) return false
    setLoading(true)
    setError('')
    setModalError(null)
    let regenerated = false
    try {
      const result = await confirmRSVPAPI(match.id, positionOverride)
      regenerated = result.regenerated
      const newRSVP = {
        id: result.rsvpId,
        matchId: match.id,
        userId: user.uid,
        status: 'confirmed' as const,
        position: result.position ?? null,
        jerseyNumber: result.jerseyNumber ?? userData?.jerseyNumber ?? null,
        attended: null,
        checkedInAt: null,
        checkInMethod: null,
        rsvpAt: new Date(),
        updatedAt: new Date(),
      }
      addRSVP(newRSVP)
      setHasRSVPed(true)
      setJustRsvped(true)
      setShowCelebration(true)
      // Close now so the celebration isn't hidden behind the modal while
      // teams regenerate.
      setPositionModalOpen(false)
      onRsvpSuccess?.()
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Failed to update RSVP'
      setModalError(message)
      if (message.includes('RSVP is closed') && onMatchRefetch) {
        await onMatchRefetch()
      }
      return false
    } finally {
      setLoading(false)
    }
    // Don't hold the modal's confirm promise open while teams refresh: a
    // slow refresh would let that stale promise close a newer modal.
    if (regenerated && onTeamsRegenerated) {
      void Promise.resolve(onTeamsRegenerated()).catch(err =>
        console.error('Failed to refresh teams after RSVP', err)
      )
    }
    return true
  }

  const handleRSVP = async () => {
    if (!user) {
      setError('You must be logged in to RSVP')
      return
    }

    if (!profileComplete) {
      setProfileDrawerOpen(true)
      return
    }

    if (!match.rsvpOpen) {
      setError('RSVP is currently closed for this match')
      return
    }

    if (hasRSVPed) {
      if (!canManageMatch && hasMatchStarted(match.date, match.time)) {
        setError('Cannot cancel RSVP after the match has started')
        return
      }
      setError('')
      setCancelConfirmOpen(true)
      return
    }

    openPositionModal()
  }

  const openPositionModal = () => {
    setModalError(null)
    setPositionModalOpen(true)
  }

  const handleProfileSaved = () => {
    openPositionModal()
  }

  const handleConfirmCancelRSVP = async () => {
    const rsvp = matchRSVPs.find(r => r.userId === user?.uid)
    if (!rsvp) {
      setCancelConfirmOpen(false)
      return
    }
    setLoading(true)
    setError('')
    let teamsUpdated = false
    try {
      const result = await cancelRSVPAPI(rsvp.id)
      teamsUpdated = result.teamsUpdated
      removeRSVP(rsvp.id)
      setHasRSVPed(false)
      setJustRsvped(false)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update RSVP')
      return
    } finally {
      setLoading(false)
    }
    // Close only after loading clears, so focus can land on the (enabled)
    // RSVP button instead of falling back to the page.
    setCancelConfirmOpen(false)
    if (teamsUpdated && onTeamsRegenerated) {
      await onTeamsRegenerated()
    }
  }

  if (!match.rsvpOpen) {
    return null
  }

  const matchStarted = hasMatchStarted(match.date, match.time)
  if (hasRSVPed && matchStarted && !canManageMatch) {
    return (
      <p className="text-sm text-muted-foreground">
        Match has started. RSVP can no longer be cancelled.
      </p>
    )
  }

  return (
    <div className="space-y-2">
      <RSVPSuccessCelebration
        show={showCelebration}
        match={match}
        onDone={dismissCelebration}
      />
      <AlertDialog open={cancelConfirmOpen} onOpenChange={setCancelConfirmOpen}>
        <AlertDialogContent
          onCloseAutoFocus={e => {
            e.preventDefault()
            rsvpButtonRef.current?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel RSVP?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be removed from the team. You can RSVP again while the
              poll is open, but you won&apos;t be guaranteed the same spot.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Keep RSVP</AlertDialogCancel>
            {/* Not AlertDialogAction: its default-variant classes would
                override the outlined destructive style. The dialog closes
                itself once the cancel succeeds. */}
            <Button
              variant="destructive"
              loading={loading}
              onClick={handleConfirmCancelRSVP}
            >
              Cancel RSVP
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ProfileCompleteModal
        open={profileDrawerOpen}
        onOpenChange={setProfileDrawerOpen}
        onSaved={handleProfileSaved}
      />
      <RSVPPositionModal
        open={positionModalOpen}
        onOpenChange={setPositionModalOpen}
        defaultPosition={userData?.position ?? null}
        onConfirm={pos => submitConfirmRSVP(pos)}
        returnFocusTo={rsvpButtonRef}
        loading={loading}
        error={modalError}
        goalkeeperCount={goalkeeperCount}
        occupancy={
          Object.keys(positionOccupancy).length > 0
            ? positionOccupancy
            : undefined
        }
      />
      <Button
        ref={rsvpButtonRef}
        onClick={handleRSVP}
        disabled={!user}
        variant={hasRSVPed ? 'outline' : 'default'}
        size={hasRSVPed ? 'lg' : 'hero'}
        className={cn(
          'w-full transition-all duration-300',
          hasRSVPed && 'h-12 rounded-2xl text-base',
          justRsvped && 'motion-safe:animate-rsvp-glow'
        )}
      >
        {hasRSVPed ? 'Cancel RSVP' : "I'm in"}
      </Button>
      {error && !cancelConfirmOpen && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
