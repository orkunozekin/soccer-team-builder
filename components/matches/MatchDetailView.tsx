'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { ChevronDown } from 'lucide-react'
import { useParams, useRouter } from 'next/navigation'
import { EditMatchCard } from '@/components/admin/EditMatchCard'
import { ImpersonateRSVP } from '@/components/admin/ImpersonateRSVP'
import { RsvpOrderCard } from '@/components/admin/RsvpOrderCard'
import { RebalanceTeamsButton } from '@/components/admin/RebalanceTeamsButton'
import { PageLoadingSkeleton } from '@/components/LoadingSkeleton'
import { MatchDetails } from '@/components/matches/MatchDetails'
import {
  type MatchRatingPlayer,
  MatchRatingSheet,
} from '@/components/skill/MatchRatingSheet'
import { RatePlayersButton } from '@/components/skill/RatePlayersButton'
import { SkillStrengthCard } from '@/components/skill/SkillStrengthCard'
import { TeamsDisplay } from '@/components/teams/TeamsDisplay'
import { BackLink } from '@/components/ui/back-link'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { useFeatureFlag } from '@/lib/flags/useFeatureFlag'
import { useIsClubAdmin } from '@/lib/hooks/useClubMemberships'
import { useAuth } from '@/lib/hooks/useAuth'
import {
  formatUpdatedLabel,
  useNow,
  useRefetchOnFocus,
} from '@/lib/hooks/useRefetchOnFocus'
import { getMatch } from '@/lib/services/matchService'
import { getMatchRSVPs } from '@/lib/services/rsvpService'
import { getMatchTeams } from '@/lib/services/teamService'
import { getUsersByIds } from '@/lib/services/userService'
import { useClubSkillRatings } from '@/lib/skill/useClubSkillRatings'
import { cn } from '@/lib/utils'
import { hasCheckInWindowStarted } from '@/lib/utils/checkIn'
import { clubRosterPath } from '@/lib/utils/clubPaths'
import { setFlashNotice } from '@/lib/utils/flashNotice'
import { isMatchReadOnly } from '@/lib/utils/matchAccess'
import {
  buildRosterPlaceholders,
  collectMatchParticipantIds,
  mergeRosterProfiles,
} from '@/lib/utils/matchParticipants'
import { useMatchStore } from '@/store/matchStore'
import type { RebalanceStrengthSummary } from '@/types/skill'
import { Team } from '@/types/team'
import { User } from '@/types/user'

export interface MatchDetailViewProps {
  /** Used for the back link and for redirects (e.g. match not found, match deleted). */
  backLink: { href: string; label: string }
  /**
   * When set, the loaded match must belong to this club (or have no clubId for
   * pre-backfill docs). Mismatched club → treat as not found.
   */
  expectedClubId?: string | null
}

function paramToString(
  value: string | string[] | undefined
): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value
  if (Array.isArray(value) && typeof value[0] === 'string' && value[0]) {
    return value[0]
  }
  return undefined
}

const MATCH_UNAVAILABLE_NOTICE =
  'That match is no longer available. It may have been deleted.'

/**
 * Firestore rules deny reads of missing or other-club matches, so a
 * permission error means "not available", not a network failure to retry.
 */
function isMatchUnavailableError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? (err as { code: unknown }).code
      : null
  return code === 'permission-denied' || code === 'not-found'
}

/**
 * Shared match detail UI used by both /matches/[matchId] and /admin/matches/[matchId].
 * Caller must ensure user is authenticated (and admin for admin route).
 */
export function MatchDetailView({
  backLink,
  expectedClubId,
}: MatchDetailViewProps) {
  const router = useRouter()
  const params = useParams()
  const matchId = paramToString(params?.matchId)
  const clubSlug = paramToString(params?.slug)
  const { user, userData } = useAuth()
  const userId = user?.uid
  const { currentMatch, setCurrentMatch, matchRSVPs, setMatchRSVPs } =
    useMatchStore()
  const match =
    currentMatch && matchId && currentMatch.id === matchId ? currentMatch : null
  // Super users and club_admins for this match's club; not global isAdmin alone.
  const {
    isClubAdmin: canManageMatch,
    error: clubPermissionError,
    refresh: refreshClubPermissions,
  } = useIsClubAdmin(match?.clubId)
  const userRsvp = userId
    ? (matchRSVPs.find(r => r.userId === userId) ?? null)
    : null
  const userProfilePosition = userData?.position ?? null
  const [loadingMatch, setLoadingMatch] = useState(true)
  const [loadError, setLoadError] = useState(false)
  // Match loaded but its teams / RSVPs did not: the pitch would be empty.
  const [rosterError, setRosterError] = useState(false)
  // A background or post-mutation refresh failed; the last data stays shown.
  const [refreshError, setRefreshError] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const now = useNow()
  const [teams, setTeams] = useState<Team[]>([])
  const [rosterUsers, setRosterUsers] = useState<User[]>([])
  // Last skill rebalance result, keyed by match; in memory only, admins only.
  const [skillSummary, setSkillSummary] = useState<{
    matchId: string
    summary: RebalanceStrengthSummary
  } | null>(null)
  const fetchGen = useRef(0)
  const refetchGen = useRef(0)
  // Bumped whenever a load or refresh replaces the roster, so a slower
  // profile read from either path can't overwrite a newer roster.
  const rosterGen = useRef(0)
  const usersWithMatchPosition = useMemo(() => {
    const rsvpByUserId = new Map(matchRSVPs.map(r => [r.userId, r]))
    return rosterUsers.map(u => {
      const rsvp = rsvpByUserId.get(u.uid)
      const jerseyFromRsvp = rsvp?.jerseyNumber ?? null
      const jerseyFromProfile = u.jerseyNumber ?? null
      return {
        ...u,
        position: rsvp?.position ?? u.position ?? null,
        jerseyNumber:
          jerseyFromRsvp != null ? jerseyFromRsvp : jerseyFromProfile,
      }
    })
  }, [rosterUsers, matchRSVPs])

  // Admin player ratings (skill-balanced-teams): loaded only for club admins
  // of a club match. Every RSVP'd player is on a team, so teams list them.
  const skillBalancedTeams = useFeatureFlag('skill-balanced-teams')
  const ratingClubId =
    canManageMatch && skillBalancedTeams ? (match?.clubId ?? null) : null
  const clubRatings = useClubSkillRatings(ratingClubId)
  const [ratingSheetOpen, setRatingSheetOpen] = useState(false)
  const ratingPlayers = useMemo<MatchRatingPlayer[]>(() => {
    const userById = new Map(usersWithMatchPosition.map(u => [u.uid, u]))
    return [...teams]
      .sort((a, b) => a.teamNumber - b.teamNumber)
      .flatMap(team =>
        team.playerIds.map(uid => {
          const u = userById.get(uid)
          return {
            userId: uid,
            displayName: u?.displayName?.trim() || 'Player',
            position: u?.position ?? null,
            teamName: team.name || `Team ${team.teamNumber}`,
            teamColor: team.color,
          }
        })
      )
  }, [teams, usersWithMatchPosition])
  const rateablePlayers = ratingPlayers.filter(p =>
    clubRatings.memberIds.has(p.userId)
  )
  const unratedCount = rateablePlayers.filter(
    p => clubRatings.ratings[p.userId] === undefined
  ).length
  // Shown only while at least one player on this match is unrated.
  const showRatePlayers =
    !!ratingClubId && clubRatings.status === 'loaded' && unratedCount > 0

  useEffect(() => {
    if (!matchId || !userId) return

    const gen = ++fetchGen.current
    // Cancel in-flight manual refetches when the route/auth load restarts.
    refetchGen.current += 1
    setLoadingMatch(true)
    setLoadError(false)
    setRosterError(false)
    setRefreshError(false)
    setRefreshing(false)
    setTeams([])
    setRosterUsers([])
    // Clear RSVPs only while the full-page skeleton is showing so we never
    // paint "0 confirmed" / missing teams for a match that still has data.
    setMatchRSVPs([])

    const fetchMatchData = async () => {
      try {
        const nextMatch = await getMatch(matchId)
        if (gen !== fetchGen.current) return
        const matchClub =
          typeof nextMatch?.clubId === 'string' ? nextMatch.clubId.trim() : ''
        const expected =
          typeof expectedClubId === 'string' ? expectedClubId.trim() : ''
        if (!nextMatch || (expected && matchClub && matchClub !== expected)) {
          setFlashNotice(MATCH_UNAVAILABLE_NOTICE)
          router.push(backLink.href)
          return
        }

        setCurrentMatch(nextMatch)

        try {
          const [matchTeams, rsvps] = await Promise.all([
            getMatchTeams(matchId),
            getMatchRSVPs(matchId),
          ])
          if (gen !== fetchGen.current) return
          setTeams(matchTeams)
          setMatchRSVPs(rsvps)

          const participantIds = collectMatchParticipantIds(matchTeams, rsvps)
          // Placeholders keep pitch/list populated even if profile docs lag
          // or a later refetch cancels hydration mid-flight.
          const placeholders = buildRosterPlaceholders(participantIds, rsvps)
          setRosterUsers(placeholders)
          const rosterVersion = ++rosterGen.current
          setLastUpdatedAt(Date.now())
          setLoadingMatch(false)

          const profiles = await getUsersByIds(participantIds)
          if (gen !== fetchGen.current || rosterVersion !== rosterGen.current)
            return
          setRosterUsers(mergeRosterProfiles(placeholders, profiles))
        } catch {
          if (gen !== fetchGen.current) return
          console.error('Failed to load teams or players')
          setRosterError(true)
          setLoadingMatch(false)
        }
      } catch (err) {
        if (gen !== fetchGen.current) return
        if (isMatchUnavailableError(err)) {
          setFlashNotice(MATCH_UNAVAILABLE_NOTICE)
          router.push(backLink.href)
          return
        }
        console.error('Failed to load match')
        setLoadError(true)
      } finally {
        if (gen === fetchGen.current) {
          setLoadingMatch(false)
        }
      }
    }

    fetchMatchData()
    return () => {
      // A late load or focus refresh for this match must not overwrite the
      // shared store after the route moves on.
      fetchGen.current++
      refetchGen.current++
    }
  }, [
    matchId,
    userId,
    router,
    backLink.href,
    expectedClubId,
    setCurrentMatch,
    setMatchRSVPs,
    reloadKey,
  ])

  const leaveUnavailableMatch = useCallback(() => {
    // Stop any in-flight work for this match before leaving it.
    fetchGen.current++
    refetchGen.current++
    setFlashNotice(MATCH_UNAVAILABLE_NOTICE)
    router.push(backLink.href)
  }, [router, backLink.href])

  // Also used as the focus refetch, so it keeps the current data on screen
  // and only reports a failure.
  const refetchMatchRoster = useCallback(async () => {
    if (!matchId) return
    // Do not bump fetchGen here — that cancelled in-flight profile hydration
    // and left the pitch with an empty users array after teams had already
    // been shown.
    const gen = ++refetchGen.current
    setRefreshing(true)
    try {
      const [matchData, rsvpsData, teamsData] = await Promise.all([
        getMatch(matchId),
        getMatchRSVPs(matchId),
        getMatchTeams(matchId),
      ])
      if (gen !== refetchGen.current) return
      if (!matchData) {
        leaveUnavailableMatch()
        return
      }
      setCurrentMatch(matchData)
      setMatchRSVPs(rsvpsData)
      setTeams(teamsData)
      setRosterError(false)
      setRefreshError(false)
      setLastUpdatedAt(Date.now())
      setRefreshing(false)
      const participantIds = collectMatchParticipantIds(teamsData, rsvpsData)
      const placeholders = buildRosterPlaceholders(participantIds, rsvpsData)
      setRosterUsers(placeholders)
      const rosterVersion = ++rosterGen.current
      const usersData = await getUsersByIds(participantIds)
      if (gen !== refetchGen.current || rosterVersion !== rosterGen.current)
        return
      setRosterUsers(mergeRosterProfiles(placeholders, usersData))
    } catch (e) {
      console.error('refetchMatchRoster failed:', e)
      if (gen !== refetchGen.current) return
      if (isMatchUnavailableError(e)) {
        leaveUnavailableMatch()
        return
      }
      setRefreshError(true)
      setRefreshing(false)
    }
  }, [matchId, setCurrentMatch, setMatchRSVPs, leaveUnavailableMatch])

  useRefetchOnFocus(() => void refetchMatchRoster(), {
    enabled: !loadingMatch && !loadError && !!match,
    lastUpdatedAt,
  })

  // Any roster change other than the skill rebalance itself makes the strength
  // summary stale, so drop it before refetching.
  const refetchAfterRosterChange = async () => {
    setSkillSummary(null)
    await refetchMatchRoster()
  }

  if (loadError && !loadingMatch) {
    return (
      <div className="mx-auto w-full max-w-xl px-4 pb-2 pt-6">
        <BackLink href={backLink.href} label={backLink.label} />
        <EmptyState
          role="alert"
          className="mt-2"
          title="Couldn't load this match"
          description="Check your connection and try again."
          action={
            <Button type="button" onClick={() => setReloadKey(k => k + 1)}>
              Try again
            </Button>
          }
        />
      </div>
    )
  }

  if (loadingMatch || !matchId || !match) {
    return <PageLoadingSkeleton showBack variant="container" />
  }

  if (!userId) {
    return null
  }

  const hasTeamsPanel = teams.length > 0
  const confirmedRsvps = matchRSVPs.filter(r => r.status === 'confirmed')
  const checkedInCount = confirmedRsvps.filter(r => r.attended === true).length
  const showCheckInHeadcount = hasCheckInWindowStarted(match.date, match.time)

  return (
    <div className="flex w-full min-w-0 flex-col items-center overflow-x-clip">
      <div
        className={`mx-auto w-full min-w-0 px-4 pb-2 pt-6 ${
          hasTeamsPanel ? 'max-w-6xl' : 'max-w-xl'
        }`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <BackLink href={backLink.href} label={backLink.label} />
          {refreshError ? (
            <p role="alert" className="mb-4 text-xs text-muted-foreground">
              Couldn&apos;t refresh.{' '}
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void refetchMatchRoster()}
                className="font-semibold text-foreground underline underline-offset-2 disabled:opacity-60"
              >
                {refreshing ? 'Retrying…' : 'Try again'}
              </button>
            </p>
          ) : lastUpdatedAt != null ? (
            <p className="mb-4 font-mono text-xs text-fog">
              {refreshing
                ? 'Updating…'
                : formatUpdatedLabel(
                    lastUpdatedAt,
                    Math.max(now, lastUpdatedAt)
                  )}
            </p>
          ) : null}
        </div>

        <div
          className={cn(
            'mt-2 grid min-w-0 gap-10',
            // Desktop: details over admin tools on the left, teams on the
            // right. Phones stack details, teams, then admin tools.
            hasTeamsPanel &&
              'lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:gap-y-6'
          )}
        >
          <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
            <MatchDetails
              match={match}
              rsvpCount={confirmedRsvps.length}
              checkedInCount={checkedInCount}
              showCheckInHeadcount={showCheckInHeadcount}
              userRsvp={userRsvp}
              userProfilePosition={userProfilePosition}
              onTeamsRegenerated={refetchAfterRosterChange}
              onMatchRefetch={refetchAfterRosterChange}
              teams={teams}
              rosterUsers={usersWithMatchPosition}
              currentUserId={userId}
              readOnly={isMatchReadOnly(match, canManageMatch)}
            />

            {rosterError && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-border px-3 py-2.5 text-sm text-muted-foreground"
              >
                <span className="min-w-[12rem] flex-1">
                  Couldn&apos;t load the teams and RSVPs for this match.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={refreshing}
                  onClick={() => void refetchMatchRoster()}
                >
                  Try again
                </Button>
              </div>
            )}

            {match.clubId && clubPermissionError && (
              <div
                role="alert"
                className="rounded-md border border-danger-wash bg-danger-wash/20 p-4 text-sm text-alert-text-soft"
              >
                <p>
                  We couldn&apos;t verify your club permissions. Match
                  management controls may be unavailable until this reloads.
                </p>
                <button
                  type="button"
                  onClick={() => void refreshClubPermissions()}
                  className="mt-2 font-semibold underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            )}
          </div>

          {hasTeamsPanel && (
            <div className="min-w-0 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
              {showRatePlayers && (
                <RatePlayersButton
                  unratedCount={unratedCount}
                  totalCount={rateablePlayers.length}
                  onClick={() => setRatingSheetOpen(true)}
                />
              )}
              {ratingClubId && clubRatings.status === 'error' && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-border px-3 py-2.5 text-sm text-muted-foreground"
                >
                  <span className="min-w-0 flex-1">
                    Couldn&apos;t load player ratings.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={clubRatings.retry}
                  >
                    Retry
                  </Button>
                </div>
              )}
              {canManageMatch && skillSummary?.matchId === matchId && (
                <SkillStrengthCard
                  summary={skillSummary.summary}
                  rosterHref={clubSlug ? clubRosterPath(clubSlug) : null}
                  onDismiss={() => setSkillSummary(null)}
                />
              )}
              <TeamsDisplay
                matchId={matchId}
                teams={teams}
                users={usersWithMatchPosition}
                isAdmin={canManageMatch}
                onTeamsChanged={refetchAfterRosterChange}
                currentUserId={userId}
                matchRSVPs={matchRSVPs}
                matchDate={match.date}
                matchTime={match.time}
                selectedFormation={match.selectedFormation}
                headerActions={
                  canManageMatch && teams.length >= 2 ? (
                    <RebalanceTeamsButton
                      matchId={matchId}
                      onSkillBalanced={summary =>
                        setSkillSummary(summary ? { matchId, summary } : null)
                      }
                      onDone={refetchMatchRoster}
                      size="sm"
                      showError="inline"
                    />
                  ) : null
                }
              />
            </div>
          )}

          {canManageMatch && (
            // After the teams in the DOM so phones (and keyboard / screen reader
            // order) read details, teams, admin tools. Collapsed on phones,
            // always open on desktop, where the grid places it under details. forceMount keeps form state while collapsed.
            <AccordionPrimitive.Root
              type="single"
              collapsible
              className="min-w-0 lg:col-start-1 lg:row-start-2 lg:self-start"
            >
              <AccordionPrimitive.Item
                value="admin-tools"
                className="rounded-2xl border border-border lg:rounded-none lg:border-0"
              >
                <AccordionPrimitive.Header className="lg:hidden">
                  <AccordionPrimitive.Trigger className="flex min-h-[56px] w-full items-center justify-between gap-4 px-4 py-3 text-left [&[data-state=open]>svg]:rotate-180">
                    <span className="flex flex-col gap-0.5">
                      <span className="font-display text-xl font-extrabold uppercase tracking-[0.02em]">
                        Admin tools
                      </span>
                      <span className="text-sm text-muted-foreground">
                        Edit the match, RSVP for a player
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:duration-200"
                    />
                  </AccordionPrimitive.Trigger>
                </AccordionPrimitive.Header>
                <AccordionPrimitive.Content
                  forceMount
                  className="space-y-6 px-3 pb-3 data-[state=closed]:hidden lg:!block lg:p-0"
                >
                  <EditMatchCard
                    matchId={matchId}
                    match={match}
                    onSaved={refetchAfterRosterChange}
                    onDeleted={() => {
                      setFlashNotice('Match deleted.')
                      router.push(backLink.href)
                    }}
                  />
                  <ImpersonateRSVP
                    match={match}
                    matchRSVPs={matchRSVPs}
                    onDone={refetchAfterRosterChange}
                  />
                </AccordionPrimitive.Content>
              </AccordionPrimitive.Item>
            </AccordionPrimitive.Root>
          )}
        </div>

        {ratingClubId && (
          <MatchRatingSheet
            open={ratingSheetOpen}
            onOpenChange={setRatingSheetOpen}
            clubId={ratingClubId}
            players={ratingPlayers}
            ratings={clubRatings.ratings}
            memberIds={clubRatings.memberIds}
            onSaved={ranking => {
              clubRatings.applySaved(ranking)
              // Totals from an earlier rebalance no longer match the ratings.
              setSkillSummary(null)
            }}
          />
        )}

        {canManageMatch && matchId && (
          <div className="mt-4">
            <RsvpOrderCard
              matchId={matchId}
              matchRSVPs={matchRSVPs}
              users={rosterUsers}
              onRestoreComplete={refetchAfterRosterChange}
            />
          </div>
        )}
      </div>
    </div>
  )
}
