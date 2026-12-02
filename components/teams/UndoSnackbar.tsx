'use client'

import { useEffect } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const UNDO_WINDOW_MS = 6000

export type UndoEntry = {
  /** Changes on every new entry so the timer restarts. */
  id: number
  message: string
  undo: () => void
}

/**
 * "Swapped Alex and Riley · Undo". Dismisses itself after UNDO_WINDOW_MS.
 */
export function UndoSnackbar({
  entry,
  busy,
  onDismiss,
}: {
  entry: UndoEntry
  busy: boolean
  onDismiss: () => void
}) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, UNDO_WINDOW_MS)
    return () => window.clearTimeout(timer)
  }, [entry.id, onDismiss])

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex w-full max-w-md items-center gap-2 rounded-xl bg-chalk py-1 pl-4 pr-1 text-sm text-ink shadow-lg"
    >
      <span className="min-w-0 flex-1">{entry.message}</span>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 shrink-0 font-bold text-ink underline underline-offset-4 hover:bg-ink/10 hover:text-ink"
        onClick={entry.undo}
        disabled={busy}
      >
        Undo
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-11 w-11 shrink-0 text-ink hover:bg-ink/10 hover:text-ink"
        onClick={onDismiss}
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  )
}
