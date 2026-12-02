import { DEFAULT_SKILL } from '@/lib/skill/scoring'
import { isGoalkeeper } from '@/lib/utils/teamGenerator'
import type { SkillRatings } from '@/types/skill'
import type { Team } from '@/types/team'

/** A pending lineup edit. `swap` exchanges two players; `move` is one-way. */
export type LineupChange =
  | { type: 'move'; playerId: string; fromTeamId: string; toTeamId: string }
  | {
      type: 'swap'
      playerId: string
      fromTeamId: string
      toTeamId: string
      swapWithPlayerId: string
    }

export type LineupSelection = { playerId: string; teamId: string }

export type LineupTarget =
  | { kind: 'team'; teamId: string }
  | { kind: 'player'; playerId: string; teamId: string }

export type LineupPlan =
  | { ok: true; change: LineupChange }
  | { ok: false; reason: 'same-team' | 'team-full' | 'not-found' }

export const teamLabel = (team: Pick<Team, 'name' | 'teamNumber'>): string =>
  team.name || `Team ${team.teamNumber}`

export const teamHasRoom = (team: Pick<Team, 'playerIds' | 'maxSize'>) =>
  team.playerIds.length < team.maxSize

const findTeam = (teams: Team[], teamId: string) =>
  teams.find(t => t.id === teamId)

/**
 * Turn "selected player + tapped target" into a concrete change. A one-way
 * move into a full team is refused: the server would otherwise cascade an
 * overflow player onto another team without telling anyone.
 */
export function planLineupChange(
  teams: Team[],
  selection: LineupSelection,
  target: LineupTarget
): LineupPlan {
  const from = findTeam(teams, selection.teamId)
  const to = findTeam(teams, target.teamId)
  if (!from || !to || !from.playerIds.includes(selection.playerId)) {
    return { ok: false, reason: 'not-found' }
  }
  if (from.id === to.id) return { ok: false, reason: 'same-team' }

  if (target.kind === 'player') {
    if (!to.playerIds.includes(target.playerId)) {
      return { ok: false, reason: 'not-found' }
    }
    return {
      ok: true,
      change: {
        type: 'swap',
        playerId: selection.playerId,
        fromTeamId: from.id,
        toTeamId: to.id,
        swapWithPlayerId: target.playerId,
      },
    }
  }

  if (!teamHasRoom(to)) return { ok: false, reason: 'team-full' }
  return {
    ok: true,
    change: {
      type: 'move',
      playerId: selection.playerId,
      fromTeamId: from.id,
      toTeamId: to.id,
    },
  }
}

/** The change that puts everything back the way it was. */
export function inverseLineupChange(change: LineupChange): LineupChange {
  if (change.type === 'move') {
    return {
      type: 'move',
      playerId: change.playerId,
      fromTeamId: change.toTeamId,
      toTeamId: change.fromTeamId,
    }
  }
  return {
    type: 'swap',
    playerId: change.playerId,
    fromTeamId: change.toTeamId,
    toTeamId: change.fromTeamId,
    swapWithPlayerId: change.swapWithPlayerId,
  }
}

/**
 * Re-check a change against the current teams (e.g. before Undo, after a
 * refetch). Not ok when it no longer applies cleanly.
 */
export function revalidateLineupChange(
  teams: Team[],
  change: LineupChange
): LineupPlan {
  return planLineupChange(
    teams,
    { playerId: change.playerId, teamId: change.fromTeamId },
    change.type === 'swap'
      ? {
          kind: 'player',
          playerId: change.swapWithPlayerId,
          teamId: change.toTeamId,
        }
      : { kind: 'team', teamId: change.toTeamId }
  )
}

/** Optimistic local application; mirrors what the transfer API writes. */
export function applyLineupChange(teams: Team[], change: LineupChange): Team[] {
  return teams.map(team => {
    if (team.id === change.fromTeamId) {
      const rest = team.playerIds.filter(id => id !== change.playerId)
      return {
        ...team,
        playerIds:
          change.type === 'swap' ? [...rest, change.swapWithPlayerId] : rest,
      }
    }
    if (team.id === change.toTeamId) {
      const rest =
        change.type === 'swap'
          ? team.playerIds.filter(id => id !== change.swapWithPlayerId)
          : team.playerIds.filter(id => id !== change.playerId)
      return { ...team, playerIds: [...rest, change.playerId] }
    }
    return team
  })
}

type PositionLookup = (playerId: string) => string | null | undefined

export type TeamPreview = {
  teamId: string
  label: string
  countBefore: number
  countAfter: number
  maxSize: number
  avgBefore: number | null
  avgAfter: number | null
  hasGkBefore: boolean
  hasGkAfter: boolean
}

export type LineupPreview = {
  teams: [TeamPreview, TeamPreview]
  /** Absolute average-rating gap between the two affected teams. */
  gapBefore: number | null
  gapAfter: number | null
  /** Teams that had a goalkeeper and would be left without one. */
  losesGoalkeeper: string[]
}

export function averageRating(
  playerIds: string[],
  ratings: SkillRatings
): number | null {
  if (playerIds.length === 0) return null
  const total = playerIds.reduce(
    (sum, id) => sum + (ratings[id] ?? DEFAULT_SKILL),
    0
  )
  return total / playerIds.length
}

const hasGoalkeeper = (playerIds: string[], positionOf: PositionLookup) =>
  playerIds.some(id => isGoalkeeper(positionOf(id) ?? null))

/**
 * Before/after numbers for the two teams a change touches. Pass
 * `ratings: null` when the viewer may not see ratings; averages come back
 * null and only counts and goalkeeper coverage are computed.
 */
export function previewLineupChange(
  teams: Team[],
  change: LineupChange,
  positionOf: PositionLookup,
  ratings: SkillRatings | null
): LineupPreview | null {
  const next = applyLineupChange(teams, change)
  const build = (teamId: string): TeamPreview | null => {
    const before = findTeam(teams, teamId)
    const after = findTeam(next, teamId)
    if (!before || !after) return null
    return {
      teamId,
      label: teamLabel(before),
      countBefore: before.playerIds.length,
      countAfter: after.playerIds.length,
      maxSize: before.maxSize,
      avgBefore: ratings ? averageRating(before.playerIds, ratings) : null,
      avgAfter: ratings ? averageRating(after.playerIds, ratings) : null,
      hasGkBefore: hasGoalkeeper(before.playerIds, positionOf),
      hasGkAfter: hasGoalkeeper(after.playerIds, positionOf),
    }
  }
  const from = build(change.fromTeamId)
  const to = build(change.toTeamId)
  if (!from || !to) return null

  const gap = (a: number | null, b: number | null) =>
    a == null || b == null ? null : Math.abs(a - b)

  return {
    teams: [from, to],
    gapBefore: gap(from.avgBefore, to.avgBefore),
    gapAfter: gap(from.avgAfter, to.avgAfter),
    losesGoalkeeper: [from, to]
      .filter(t => t.hasGkBefore && !t.hasGkAfter)
      .map(t => t.label),
  }
}

// --- Selection model -------------------------------------------------------

export type LineupEditorState = {
  selection: LineupSelection | null
  pending: LineupChange | null
  /** Why the last tap did nothing (e.g. tapped a full team). */
  notice: string | null
}

export const INITIAL_LINEUP_EDITOR_STATE: LineupEditorState = {
  selection: null,
  pending: null,
  notice: null,
}

export type LineupEditorAction =
  | { type: 'tapPlayer'; playerId: string; teamId: string }
  | { type: 'tapTeam'; teamId: string }
  | { type: 'back' }
  | { type: 'cancel' }
  /** Teams changed (refetch, optimistic edit): drop a preview that no longer applies. */
  | { type: 'revalidate' }

export const STALE_LINEUP_NOTICE = 'The lineup changed. Pick again.'

export const fullTeamNotice = (team: Team | undefined) =>
  `${team ? teamLabel(team) : 'That team'} is full. Pick a player on it to swap.`

/**
 * Tap-then-tap selection. Pure so it can be unit tested; the hook wraps it
 * with the current teams.
 */
export function lineupEditorReducer(
  state: LineupEditorState,
  action: LineupEditorAction,
  teams: Team[]
): LineupEditorState {
  switch (action.type) {
    case 'cancel':
      return INITIAL_LINEUP_EDITOR_STATE
    case 'back':
      return { ...state, pending: null, notice: null }
    case 'revalidate': {
      const { pending } = state
      if (!pending) return state
      const plan = revalidateLineupChange(teams, pending)
      if (plan.ok) return state
      const stillSelected = findTeam(
        teams,
        pending.fromTeamId
      )?.playerIds.includes(pending.playerId)
      if (!stillSelected) return INITIAL_LINEUP_EDITOR_STATE
      return {
        selection: state.selection,
        pending: null,
        notice:
          plan.reason === 'team-full'
            ? fullTeamNotice(findTeam(teams, pending.toTeamId))
            : STALE_LINEUP_NOTICE,
      }
    }
    case 'tapPlayer': {
      const { selection } = state
      if (state.pending) return state
      if (!selection) {
        return {
          ...INITIAL_LINEUP_EDITOR_STATE,
          selection: { playerId: action.playerId, teamId: action.teamId },
        }
      }
      if (selection.playerId === action.playerId) {
        return INITIAL_LINEUP_EDITOR_STATE
      }
      if (selection.teamId === action.teamId) {
        // Same team: switch the selection to the newly tapped player.
        return {
          ...INITIAL_LINEUP_EDITOR_STATE,
          selection: { playerId: action.playerId, teamId: action.teamId },
        }
      }
      const plan = planLineupChange(teams, selection, {
        kind: 'player',
        playerId: action.playerId,
        teamId: action.teamId,
      })
      if (!plan.ok) return INITIAL_LINEUP_EDITOR_STATE
      return { selection, pending: plan.change, notice: null }
    }
    case 'tapTeam': {
      const { selection } = state
      if (!selection || state.pending) return state
      const plan = planLineupChange(teams, selection, {
        kind: 'team',
        teamId: action.teamId,
      })
      if (plan.ok) return { selection, pending: plan.change, notice: null }
      if (plan.reason === 'team-full') {
        return {
          ...state,
          notice: fullTeamNotice(findTeam(teams, action.teamId)),
        }
      }
      if (plan.reason === 'same-team') return state
      return INITIAL_LINEUP_EDITOR_STATE
    }
  }
}

// --- Drag and drop -------------------------------------------------------------

/**
 * A drop is the same gesture as tap-then-tap: select the dragged player, then
 * tap the player or team it landed on. Dropping on the player's own team is
 * a no-op.
 */
export function lineupActionsForDrop(
  dragged: LineupSelection,
  target: LineupTarget
): LineupEditorAction[] {
  if (target.teamId === dragged.teamId) return [{ type: 'cancel' }]
  return [
    { type: 'cancel' },
    { type: 'tapPlayer', playerId: dragged.playerId, teamId: dragged.teamId },
    target.kind === 'player'
      ? { type: 'tapPlayer', playerId: target.playerId, teamId: target.teamId }
      : { type: 'tapTeam', teamId: target.teamId },
  ]
}

export const SWAP_DROP_PREFIX = 'swap:'

/** Prefer a player row (swap) over the team card (move) it sits in. */
export function preferSwapCollision<T extends { id: string | number }>(
  collisions: T[]
): T[] {
  const swap = collisions.find(c => String(c.id).startsWith(SWAP_DROP_PREFIX))
  return swap ? [swap] : collisions
}
