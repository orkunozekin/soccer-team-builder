'use client'

import { useEffect, useRef, useState } from 'react'

export const FOCUS_REFETCH_MIN_INTERVAL_MS = 30_000

/**
 * Calls `onRefetch` when the tab becomes visible or the window regains focus,
 * at most once per `minIntervalMs` and never within `minIntervalMs` of the
 * last successful load (`lastUpdatedAt`). Both events usually fire together on
 * return, so the throttle also dedupes them.
 */
export function useRefetchOnFocus(
  onRefetch: () => void,
  {
    enabled,
    lastUpdatedAt,
    minIntervalMs = FOCUS_REFETCH_MIN_INTERVAL_MS,
  }: {
    enabled: boolean
    lastUpdatedAt: number | null
    minIntervalMs?: number
  }
): void {
  const onRefetchRef = useRef(onRefetch)
  const lastUpdatedRef = useRef(lastUpdatedAt)
  const lastTriggerRef = useRef(0)
  onRefetchRef.current = onRefetch
  lastUpdatedRef.current = lastUpdatedAt

  useEffect(() => {
    if (!enabled) return
    const maybeRefetch = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      if (now - lastTriggerRef.current < minIntervalMs) return
      const updated = lastUpdatedRef.current
      if (updated != null && now - updated < minIntervalMs) return
      lastTriggerRef.current = now
      onRefetchRef.current()
    }
    document.addEventListener('visibilitychange', maybeRefetch)
    window.addEventListener('focus', maybeRefetch)
    return () => {
      document.removeEventListener('visibilitychange', maybeRefetch)
      window.removeEventListener('focus', maybeRefetch)
    }
  }, [enabled, minIntervalMs])
}

/** Current time, re-read every `intervalMs` so relative labels stay fresh. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

/** "Updated just now", "Updated 5 min ago", then "Updated 3:40 PM". */
export function formatUpdatedLabel(updatedAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - updatedAt) / 60_000)
  if (minutes < 1) return 'Updated just now'
  if (minutes < 60) return `Updated ${minutes} min ago`
  return `Updated ${new Date(updatedAt).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`
}
