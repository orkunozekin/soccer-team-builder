'use client'

import { useCallback, useEffect, useReducer } from 'react'
import {
  INITIAL_LINEUP_EDITOR_STATE,
  type LineupEditorAction,
  lineupEditorReducer,
} from '@/lib/lineup/lineupEditor'
import type { Team } from '@/types/team'

/**
 * Tap-then-tap lineup selection shared by pitch markers and list rows.
 * Escape cancels; turning edit mode off, or a refetch that moves the selected
 * player, clears the selection.
 */
export function useLineupEditor(teams: Team[], enabled: boolean) {
  const [state, dispatch] = useReducer(
    (s: typeof INITIAL_LINEUP_EDITOR_STATE, a: LineupEditorAction) =>
      lineupEditorReducer(s, a, teams),
    INITIAL_LINEUP_EDITOR_STATE
  )
  const { selection, pending } = state

  useEffect(() => {
    if (!enabled) dispatch({ type: 'cancel' })
  }, [enabled])

  useEffect(() => {
    if (!selection) return
    const team = teams.find(t => t.id === selection.teamId)
    if (!team?.playerIds.includes(selection.playerId)) {
      dispatch({ type: 'cancel' })
    }
  }, [teams, selection])

  // A refetch can fill the target of an open preview; never leave a stale
  // one-way move ready to confirm.
  useEffect(() => {
    dispatch({ type: 'revalidate' })
  }, [teams])

  const active = Boolean(selection || pending)
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dispatch({ type: 'cancel' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const tapPlayer = useCallback(
    (playerId: string, teamId: string) =>
      dispatch({ type: 'tapPlayer', playerId, teamId }),
    []
  )
  const tapTeam = useCallback(
    (teamId: string) => dispatch({ type: 'tapTeam', teamId }),
    []
  )
  const back = useCallback(() => dispatch({ type: 'back' }), [])
  const cancel = useCallback(() => dispatch({ type: 'cancel' }), [])
  const revalidate = useCallback(() => dispatch({ type: 'revalidate' }), [])
  const run = useCallback(
    (actions: LineupEditorAction[]) => actions.forEach(dispatch),
    []
  )

  return { ...state, tapPlayer, tapTeam, back, cancel, revalidate, run }
}
