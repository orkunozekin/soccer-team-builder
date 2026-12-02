'use client'

import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Pagination } from '@/components/ui/pagination'
import {
  type HistoryMatch,
  type LoadPlayerHistory,
  loadPlayerHistory,
} from '@/lib/services/playerHistory'
import { isCheckInWindowEnded } from '@/lib/utils/checkIn'
import { locationDisplayName } from '@/lib/utils/location'
import type { RSVP } from '@/types/rsvp'

type HistoryLabel = 'Present' | 'No-show' | 'Pending' | 'Cancelled'

interface HistoryRow {
  rsvp: RSVP
  match: HistoryMatch | null
  label: HistoryLabel
}

function attendanceLabel(rsvp: RSVP, match: HistoryMatch | null): HistoryLabel {
  if (rsvp.status === 'cancelled') return 'Cancelled'
  if (rsvp.attended === true) return 'Present'
  if (match && isCheckInWindowEnded(match.date, match.time)) return 'No-show'
  return 'Pending'
}

function badgeClassName(label: HistoryLabel): string {
  if (label === 'Present') {
    return 'border-success-line bg-success-deep text-success hover:bg-success-deep'
  }
  if (label === 'No-show') {
    return 'border-danger-wash bg-alert-bg text-danger hover:bg-alert-bg'
  }
  return ''
}

function badgeVariant(
  label: HistoryLabel
): 'default' | 'destructive' | 'outline' | 'secondary' {
  if (label === 'Present' || label === 'No-show') return 'outline'
  if (label === 'Cancelled') return 'secondary'
  return 'outline'
}

const PAGE_SIZE = 10

const adminMatchHref = (matchId: string) => `/admin/matches/${matchId}`

interface PlayerRsvpHistoryProps {
  userId: string
  /** Defaults to every RSVP across clubs; must be a stable reference. */
  loadHistory?: LoadPlayerHistory
  matchHref?: (matchId: string) => string
}

export function PlayerRsvpHistory({
  userId,
  loadHistory,
  matchHref = adminMatchHref,
}: PlayerRsvpHistoryProps) {
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setPage(1)
      try {
        const { rsvps, matches } = await (loadHistory
          ? loadHistory()
          : loadPlayerHistory(userId))
        if (cancelled) return
        const matchesById = new Map(matches.map(m => [m.id, m]))
        const next: HistoryRow[] = rsvps.map(rsvp => {
          const match = matchesById.get(rsvp.matchId) ?? null
          return {
            rsvp,
            match,
            label: attendanceLabel(rsvp, match),
          }
        })
        next.sort((a, b) => {
          const ad = a.match?.date?.getTime() ?? a.rsvp.rsvpAt.getTime()
          const bd = b.match?.date?.getTime() ?? b.rsvp.rsvpAt.getTime()
          return bd - ad
        })
        setRows(next)
      } catch {
        if (!cancelled) setRows([])
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [userId, loadHistory])

  const summary = useMemo(() => {
    const confirmed = rows.filter(r => r.rsvp.status === 'confirmed').length
    const cancelled = rows.filter(r => r.rsvp.status === 'cancelled').length
    return { confirmed, cancelled, total: rows.length }
  }, [rows])

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageRows = rows.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  )

  return (
    <Card className="overflow-hidden rounded-xl border-border shadow-sm">
      <CardHeader className="pb-3 sm:px-8 sm:pt-8">
        <CardTitle className="text-2xl sm:text-3xl">RSVP History</CardTitle>
        <CardDescription className="text-sm text-muted-foreground">
          {loading
            ? 'Loading match history…'
            : summary.total === 0
              ? 'No RSVPs yet'
              : `${summary.confirmed} confirmed · ${summary.cancelled} cancelled`}
        </CardDescription>
      </CardHeader>
      <CardContent className="sm:px-8 sm:pb-8">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading history…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This player has not RSVP&apos;d to any matches yet.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {pageRows.map(({ rsvp, match, label }) => {
                const dateLabel = match
                  ? format(match.date, 'EEE, MMM d')
                  : 'Unknown match'
                const timeLabel = match?.time ? ` · ${match.time}` : ''
                const place = match ? locationDisplayName(match.location) : null
                return (
                  <li
                    key={rsvp.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      {match ? (
                        <Link
                          href={matchHref(match.id)}
                          className="truncate text-sm font-medium text-foreground underline-offset-2 hover:underline"
                        >
                          {dateLabel}
                          {timeLabel}
                        </Link>
                      ) : (
                        <p className="truncate text-sm font-medium text-foreground">
                          {dateLabel}
                        </p>
                      )}
                      {place && (
                        <p className="truncate text-xs text-muted-foreground">
                          {place}
                        </p>
                      )}
                    </div>
                    <Badge
                      variant={badgeVariant(label)}
                      className={badgeClassName(label)}
                    >
                      {label}
                    </Badge>
                  </li>
                )
              })}
            </ul>
            {totalPages > 1 && (
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                totalCount={rows.length}
                pageSize={PAGE_SIZE}
                itemLabel="RSVPs"
                onPrevious={() => setPage(Math.max(1, currentPage - 1))}
                onNext={() => setPage(Math.min(totalPages, currentPage + 1))}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
