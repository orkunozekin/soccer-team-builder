import { describe, expect, it } from 'vitest'
import {
  INITIAL_LINEUP_EDITOR_STATE,
  type LineupChange,
  type LineupEditorState,
  applyLineupChange,
  averageRating,
  inverseLineupChange,
  lineupActionsForDrop,
  lineupEditorReducer,
  planLineupChange,
  preferSwapCollision,
  previewLineupChange,
  revalidateLineupChange,
} from './lineupEditor'
import type { Team } from '@/types/team'

const team = (
  id: string,
  teamNumber: number,
  playerIds: string[],
  maxSize = 3
): Team => ({
  id,
  matchId: 'm1',
  teamNumber,
  name: id,
  color: '#000',
  playerIds,
  maxSize,
  createdAt: new Date(),
  updatedAt: new Date(),
})

// Red is full (3/3), Blue is full, Green has room.
const teams = [
  team('Red', 1, ['alex', 'jordan', 'sam']),
  team('Blue', 2, ['riley', 'kai', 'max']),
  team('Green', 3, ['lee']),
]

const positions: Record<string, string> = {
  sam: 'GK',
  max: 'GK',
}
const positionOf = (id: string) => positions[id] ?? 'MID'

describe('planLineupChange', () => {
  it('swaps when the target is a player on another team', () => {
    expect(
      planLineupChange(
        teams,
        { playerId: 'alex', teamId: 'Red' },
        { kind: 'player', playerId: 'riley', teamId: 'Blue' }
      )
    ).toEqual({
      ok: true,
      change: {
        type: 'swap',
        playerId: 'alex',
        fromTeamId: 'Red',
        toTeamId: 'Blue',
        swapWithPlayerId: 'riley',
      },
    })
  })

  it('moves when the target team has room', () => {
    expect(
      planLineupChange(
        teams,
        { playerId: 'alex', teamId: 'Red' },
        { kind: 'team', teamId: 'Green' }
      )
    ).toEqual({
      ok: true,
      change: {
        type: 'move',
        playerId: 'alex',
        fromTeamId: 'Red',
        toTeamId: 'Green',
      },
    })
  })

  it('refuses a one-way move into a full team', () => {
    expect(
      planLineupChange(
        teams,
        { playerId: 'alex', teamId: 'Red' },
        { kind: 'team', teamId: 'Blue' }
      )
    ).toEqual({ ok: false, reason: 'team-full' })
  })

  it('refuses same-team targets and stale players', () => {
    expect(
      planLineupChange(
        teams,
        { playerId: 'alex', teamId: 'Red' },
        { kind: 'player', playerId: 'jordan', teamId: 'Red' }
      )
    ).toEqual({ ok: false, reason: 'same-team' })
    expect(
      planLineupChange(
        teams,
        { playerId: 'alex', teamId: 'Blue' },
        { kind: 'team', teamId: 'Green' }
      )
    ).toEqual({ ok: false, reason: 'not-found' })
    expect(
      planLineupChange(
        teams,
        { playerId: 'alex', teamId: 'Red' },
        { kind: 'player', playerId: 'lee', teamId: 'Blue' }
      )
    ).toEqual({ ok: false, reason: 'not-found' })
  })
})

describe('applyLineupChange and inverseLineupChange', () => {
  const swap: LineupChange = {
    type: 'swap',
    playerId: 'alex',
    fromTeamId: 'Red',
    toTeamId: 'Blue',
    swapWithPlayerId: 'riley',
  }
  const move: LineupChange = {
    type: 'move',
    playerId: 'alex',
    fromTeamId: 'Red',
    toTeamId: 'Green',
  }

  it('swaps both players and keeps team sizes', () => {
    const next = applyLineupChange(teams, swap)
    expect(next[0].playerIds).toEqual(['jordan', 'sam', 'riley'])
    expect(next[1].playerIds).toEqual(['kai', 'max', 'alex'])
    expect(next[2]).toBe(teams[2])
  })

  it('moves one player', () => {
    const next = applyLineupChange(teams, move)
    expect(next[0].playerIds).toEqual(['jordan', 'sam'])
    expect(next[2].playerIds).toEqual(['lee', 'alex'])
  })

  it('round-trips through the inverse', () => {
    for (const change of [swap, move]) {
      const after = applyLineupChange(teams, change)
      const inverse = inverseLineupChange(change)
      expect(revalidateLineupChange(after, inverse).ok).toBe(true)
      const restored = applyLineupChange(after, inverse)
      restored.forEach((t, i) =>
        expect([...t.playerIds].sort()).toEqual([...teams[i].playerIds].sort())
      )
    }
  })

  it('flags an undo that no longer applies', () => {
    const after = applyLineupChange(teams, move)
    // Red filled up again before the undo.
    const refilled = after.map(t =>
      t.id === 'Red' ? { ...t, playerIds: [...t.playerIds, 'new'] } : t
    )
    expect(revalidateLineupChange(refilled, inverseLineupChange(move))).toEqual(
      { ok: false, reason: 'team-full' }
    )
  })
})

describe('previewLineupChange', () => {
  it('reports average ratings and the gap before and after', () => {
    const preview = previewLineupChange(
      teams,
      {
        type: 'swap',
        playerId: 'alex',
        fromTeamId: 'Red',
        toTeamId: 'Blue',
        swapWithPlayerId: 'riley',
      },
      positionOf,
      { alex: 9, jordan: 6, sam: 6, riley: 3, kai: 6, max: 6 }
    )
    expect(preview?.teams[0]).toMatchObject({
      label: 'Red',
      avgBefore: 7,
      avgAfter: 5,
      countBefore: 3,
      countAfter: 3,
    })
    expect(preview?.teams[1]).toMatchObject({ avgBefore: 5, avgAfter: 7 })
    expect(preview?.gapBefore).toBe(2)
    expect(preview?.gapAfter).toBe(2)
    expect(preview?.losesGoalkeeper).toEqual([])
  })

  it('uses the default skill for unrated players', () => {
    expect(averageRating(['a', 'b'], { a: 10 })).toBeCloseTo((10 + 5.5) / 2)
    expect(averageRating([], {})).toBeNull()
  })

  it('omits ratings when the viewer may not see them', () => {
    const preview = previewLineupChange(
      teams,
      { type: 'move', playerId: 'alex', fromTeamId: 'Red', toTeamId: 'Green' },
      positionOf,
      null
    )
    expect(preview?.teams[0].avgBefore).toBeNull()
    expect(preview?.gapAfter).toBeNull()
  })

  it('warns when a team loses its only goalkeeper', () => {
    const preview = previewLineupChange(
      teams,
      { type: 'move', playerId: 'sam', fromTeamId: 'Red', toTeamId: 'Green' },
      positionOf,
      null
    )
    expect(preview?.losesGoalkeeper).toEqual(['Red'])
  })

  it('does not warn when a GK swap keeps both teams covered', () => {
    const preview = previewLineupChange(
      teams,
      {
        type: 'swap',
        playerId: 'sam',
        fromTeamId: 'Red',
        toTeamId: 'Blue',
        swapWithPlayerId: 'max',
      },
      positionOf,
      null
    )
    expect(preview?.losesGoalkeeper).toEqual([])
  })
})

describe('lineupEditorReducer', () => {
  const run = (
    actions: Parameters<typeof lineupEditorReducer>[1][],
    from: LineupEditorState = INITIAL_LINEUP_EDITOR_STATE
  ) => actions.reduce((s, a) => lineupEditorReducer(s, a, teams), from)

  it('selects on first tap and cancels on a second tap of the same player', () => {
    const selected = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
    ])
    expect(selected.selection).toEqual({ playerId: 'alex', teamId: 'Red' })
    expect(
      run([{ type: 'tapPlayer', playerId: 'alex', teamId: 'Red' }], selected)
    ).toEqual(INITIAL_LINEUP_EDITOR_STATE)
  })

  it('switches selection to another player on the same team', () => {
    const state = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      { type: 'tapPlayer', playerId: 'jordan', teamId: 'Red' },
    ])
    expect(state.selection).toEqual({ playerId: 'jordan', teamId: 'Red' })
    expect(state.pending).toBeNull()
  })

  it('proposes a swap when a player on another team is tapped', () => {
    const state = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      { type: 'tapPlayer', playerId: 'riley', teamId: 'Blue' },
    ])
    expect(state.pending).toMatchObject({
      type: 'swap',
      swapWithPlayerId: 'riley',
    })
  })

  it('proposes a move into a team with room', () => {
    const state = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      { type: 'tapTeam', teamId: 'Green' },
    ])
    expect(state.pending).toMatchObject({ type: 'move', toTeamId: 'Green' })
  })

  it('keeps the selection and explains when a full team is tapped', () => {
    const state = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      { type: 'tapTeam', teamId: 'Blue' },
    ])
    expect(state.pending).toBeNull()
    expect(state.selection).toEqual({ playerId: 'alex', teamId: 'Red' })
    expect(state.notice).toBe('Blue is full. Pick a player on it to swap.')
  })

  it('ignores taps while a preview is open, and back keeps the selection', () => {
    const pending = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      { type: 'tapTeam', teamId: 'Green' },
    ])
    expect(
      run([{ type: 'tapPlayer', playerId: 'kai', teamId: 'Blue' }], pending)
    ).toBe(pending)
    const back = run([{ type: 'back' }], pending)
    expect(back.pending).toBeNull()
    expect(back.selection).toEqual({ playerId: 'alex', teamId: 'Red' })
  })

  it('cancel clears everything', () => {
    const state = run([
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      { type: 'cancel' },
    ])
    expect(state).toEqual(INITIAL_LINEUP_EDITOR_STATE)
  })
})

describe('revalidate', () => {
  const pendingMove = lineupEditorReducer(
    lineupEditorReducer(
      INITIAL_LINEUP_EDITOR_STATE,
      { type: 'tapPlayer', playerId: 'alex', teamId: 'Red' },
      teams
    ),
    { type: 'tapTeam', teamId: 'Green' },
    teams
  )

  it('keeps a preview that still applies', () => {
    expect(
      lineupEditorReducer(pendingMove, { type: 'revalidate' }, teams)
    ).toBe(pendingMove)
  })

  it('closes a move whose target filled up, keeping the selection', () => {
    const refilled = teams.map(t =>
      t.id === 'Green' ? { ...t, playerIds: ['lee', 'x', 'y'] } : t
    )
    expect(
      lineupEditorReducer(pendingMove, { type: 'revalidate' }, refilled)
    ).toEqual({
      selection: { playerId: 'alex', teamId: 'Red' },
      pending: null,
      notice: 'Green is full. Pick a player on it to swap.',
    })
  })

  it('clears everything when the selected player moved away', () => {
    const moved = teams.map(t =>
      t.id === 'Red'
        ? { ...t, playerIds: ['jordan', 'sam'] }
        : t.id === 'Blue'
          ? { ...t, playerIds: [...t.playerIds, 'alex'] }
          : t
    )
    expect(
      lineupEditorReducer(pendingMove, { type: 'revalidate' }, moved)
    ).toEqual(INITIAL_LINEUP_EDITOR_STATE)
  })
})

describe('drag and drop', () => {
  const drop = (target: Parameters<typeof lineupActionsForDrop>[1]) =>
    lineupActionsForDrop({ playerId: 'alex', teamId: 'Red' }, target).reduce(
      (s, a) => lineupEditorReducer(s, a, teams),
      INITIAL_LINEUP_EDITOR_STATE
    )

  it('dropping on a player proposes a swap', () => {
    expect(
      drop({ kind: 'player', playerId: 'riley', teamId: 'Blue' }).pending
    ).toEqual({
      type: 'swap',
      playerId: 'alex',
      fromTeamId: 'Red',
      toTeamId: 'Blue',
      swapWithPlayerId: 'riley',
    })
  })

  it('dropping on a team with room proposes a move', () => {
    expect(drop({ kind: 'team', teamId: 'Green' }).pending).toEqual({
      type: 'move',
      playerId: 'alex',
      fromTeamId: 'Red',
      toTeamId: 'Green',
    })
  })

  it('dropping on a full team explains instead of moving', () => {
    expect(drop({ kind: 'team', teamId: 'Blue' })).toEqual({
      selection: { playerId: 'alex', teamId: 'Red' },
      pending: null,
      notice: 'Blue is full. Pick a player on it to swap.',
    })
  })

  it('dropping on the same team does nothing', () => {
    expect(drop({ kind: 'team', teamId: 'Red' })).toEqual(
      INITIAL_LINEUP_EDITOR_STATE
    )
    expect(drop({ kind: 'player', playerId: 'jordan', teamId: 'Red' })).toEqual(
      INITIAL_LINEUP_EDITOR_STATE
    )
  })

  it('prefers a player row over the team card under the pointer', () => {
    const card = { id: 'Blue' }
    const row = { id: 'swap:riley:Blue' }
    expect(preferSwapCollision([card, row])).toEqual([row])
    expect(preferSwapCollision([card])).toEqual([card])
  })
})
