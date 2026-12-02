'use client'

import { AlertTriangle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { resolveTeamColor } from '@/lib/constants/teamColors'
import {
  type LineupChange,
  type LineupPreview,
  teamHasRoom,
  teamLabel,
} from '@/lib/lineup/lineupEditor'
import { cn } from '@/lib/utils'
import {
  formatJerseyDisplay,
  formatPositionDisplay,
} from '@/lib/utils/jerseyNumber'
import { isGoalkeeper } from '@/lib/utils/teamGenerator'
import type { Team } from '@/types/team'
import type { User } from '@/types/user'

type LineupTargetBarProps = {
  teams: Team[]
  usersById: Map<string, User>
  selection: { playerId: string; teamId: string }
  pending: LineupChange | null
  preview: LineupPreview | null
  notice: string | null
  busy: boolean
  onTapTeam: (teamId: string) => void
  onBack: () => void
  onCancel: () => void
  onConfirm: () => void
}

const formatAvg = (n: number | null) => (n == null ? '–' : n.toFixed(1))

export const shortName = (user: User | undefined) =>
  user?.displayName?.trim() || user?.email || 'Player'

function playerSummary(user: User | undefined) {
  if (!user) return 'Player'
  const parts = [formatJerseyDisplay(user.jerseyNumber), shortName(user)]
  const head = parts.filter(Boolean).join(' ')
  return user.position
    ? `${head} · ${formatPositionDisplay(user.position)}`
    : head
}

function TeamChip({
  team,
  hasGk,
  onTap,
  disabled,
}: {
  team: Team
  hasGk: boolean
  onTap: () => void
  disabled: boolean
}) {
  const full = !teamHasRoom(team)
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={disabled}
      // A full team stays focusable so tapping it explains why (swap only).
      aria-label={`${teamLabel(team)}, ${team.playerIds.length} of ${team.maxSize}${
        hasGk ? ', has goalkeeper' : ', no goalkeeper'
      }${full ? ', full: pick a player on it to swap' : ', move here'}`}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        full
          ? 'border-dashed border-border text-muted-foreground'
          : 'border-border bg-card hover:bg-accent'
      )}
    >
      <span
        className="h-3 w-3 shrink-0 rounded-full"
        style={{ backgroundColor: resolveTeamColor(team.color) }}
        aria-hidden
      />
      <span>{teamLabel(team)}</span>
      <span className="font-mono text-xs tabular-nums">
        {team.playerIds.length}/{team.maxSize}
      </span>
      <span
        className={cn(
          'font-mono text-[10px] uppercase',
          hasGk ? 'text-success' : 'text-muted-foreground line-through'
        )}
        aria-hidden
      >
        GK
      </span>
      {full ? (
        <span className="text-xs" aria-hidden>
          · full
        </span>
      ) : null}
    </button>
  )
}

function PreviewTable({ preview }: { preview: LineupPreview }) {
  const showRatings = preview.teams.some(t => t.avgBefore != null)
  const gapImproved =
    preview.gapBefore != null &&
    preview.gapAfter != null &&
    preview.gapAfter < preview.gapBefore - 0.05
  const gapWorse =
    preview.gapBefore != null &&
    preview.gapAfter != null &&
    preview.gapAfter > preview.gapBefore + 0.05
  return (
    <dl className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3 gap-y-1 font-mono text-xs tabular-nums">
      {preview.teams.map(t => (
        <div key={t.teamId} className="contents">
          <dt className="font-sans text-sm font-medium">{t.label}</dt>
          <dd className="text-muted-foreground">
            {showRatings
              ? `avg ${formatAvg(t.avgBefore)} → ${formatAvg(t.avgAfter)}`
              : null}
          </dd>
          <dd>
            {t.countAfter}/{t.maxSize}
          </dd>
        </div>
      ))}
      {showRatings ? (
        <>
          <dt className="font-sans text-sm font-medium">Gap</dt>
          <dd
            className={cn(
              gapImproved && 'text-success',
              gapWorse && 'text-warning'
            )}
          >
            {formatAvg(preview.gapBefore)} → {formatAvg(preview.gapAfter)}
          </dd>
          <dd />
        </>
      ) : null}
    </dl>
  )
}

/**
 * Sticky bottom sheet shown while a player is selected in lineup edit mode:
 * every team as a target, then a before/after preview to confirm.
 */
export function LineupTargetBar({
  teams,
  usersById,
  selection,
  pending,
  preview,
  notice,
  busy,
  onTapTeam,
  onBack,
  onCancel,
  onConfirm,
}: LineupTargetBarProps) {
  const selected = usersById.get(selection.playerId)
  const fromTeam = teams.find(t => t.id === selection.teamId)
  const toTeam = pending
    ? teams.find(t => t.id === pending.toTeamId)
    : undefined
  const hasGk = (team: Team) =>
    team.playerIds.some(id => isGoalkeeper(usersById.get(id)?.position ?? null))

  return (
    <section
      aria-label="Lineup editor"
      className="rounded-2xl border border-border bg-card p-3 shadow-lg"
    >
      {pending ? (
        <div className="space-y-3">
          <h3 className="font-display text-xl font-extrabold uppercase tracking-[0.02em]">
            {pending.type === 'swap'
              ? `Swap ${shortName(selected)} ⇄ ${shortName(
                  usersById.get(pending.swapWithPlayerId)
                )}`
              : `Move ${shortName(selected)} to ${toTeam ? teamLabel(toTeam) : 'team'}`}
          </h3>
          {preview ? <PreviewTable preview={preview} /> : null}
          {preview && preview.losesGoalkeeper.length > 0 ? (
            <p
              role="alert"
              className="flex items-start gap-2 text-sm font-medium text-warning"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {preview.losesGoalkeeper.join(' and ')} would have no goalkeeper.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11 flex-1"
              onClick={onConfirm}
              disabled={busy}
              autoFocus
            >
              {pending.type === 'swap' ? 'Swap players' : 'Move player'}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={onBack}
              disabled={busy}
            >
              Back
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <p
              className="min-w-0 text-sm"
              aria-live="polite"
              // WebKit: keep "10 Alex · ST" from becoming a Maps link.
              {...{ 'x-apple-data-detectors': 'false' }}
            >
              Moving{' '}
              <strong className="font-semibold">
                {playerSummary(selected)}
              </strong>
              {fromTeam ? ` from ${teamLabel(fromTeam)}` : null}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-my-1 h-11 w-11 shrink-0"
              onClick={onCancel}
              aria-label="Cancel selection"
            >
              <X className="h-5 w-5" />
            </Button>
          </div>
          <div
            className="flex gap-2 overflow-x-auto pb-1"
            role="group"
            aria-label="Move to team"
          >
            {teams
              .filter(t => t.id !== selection.teamId)
              .map(team => (
                <TeamChip
                  key={team.id}
                  team={team}
                  hasGk={hasGk(team)}
                  disabled={busy}
                  onTap={() => onTapTeam(team.id)}
                />
              ))}
          </div>
          <p
            className={cn(
              'text-xs',
              notice ? 'font-medium text-warning' : 'text-muted-foreground'
            )}
            role={notice ? 'alert' : undefined}
          >
            {notice ??
              'Tap a player on another team to swap, or a team with room to move. Esc cancels.'}
          </p>
        </div>
      )}
    </section>
  )
}
