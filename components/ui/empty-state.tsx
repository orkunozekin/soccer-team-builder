import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Halfway line and centre circle, drawn in the current text colour. */
function PitchLines({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
      className={className}
    >
      <rect x="1" y="1" width="62" height="38" rx="3" />
      <line x1="32" y1="1" x2="32" y2="39" />
      <circle cx="32" cy="20" r="7" />
      <rect x="1" y="12" width="7" height="16" />
      <rect x="56" y="12" width="7" height="16" />
    </svg>
  )
}

/**
 * Empty or failed list state: pitch-line mark, display-font title, one
 * sentence and an optional action.
 */
export function EmptyState({
  title,
  description,
  action,
  role,
  className,
}: {
  title: ReactNode
  description: ReactNode
  action?: ReactNode
  role?: 'alert' | 'status'
  className?: string
}) {
  return (
    <div
      role={role}
      className={cn(
        'flex flex-col items-center gap-3 rounded-2xl border border-border bg-card px-5 py-10 text-center',
        className
      )}
    >
      <PitchLines className="h-10 w-16 text-fog" />
      <h2 className="font-display text-2xl font-extrabold uppercase leading-none tracking-[0.02em] text-foreground">
        {title}
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">{description}</p>
      {action ? (
        <div className="mt-2 flex flex-wrap gap-2">{action}</div>
      ) : null}
    </div>
  )
}
