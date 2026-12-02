import { cn } from '@/lib/utils'

/** Form-level failure (e.g. a rejected sign-in), announced when it appears. */
export function FormError({
  id,
  message,
}: {
  id?: string
  message: string | null | undefined
}) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="-mt-2 text-sm font-medium text-danger">
      {message}
    </p>
  )
}

/**
 * Helper or error text under one field. Wire it to the input with
 * `aria-describedby`; errors are announced via `aria-invalid` on focus.
 */
export function FieldMessage({
  id,
  error,
  hint,
}: {
  id: string
  error?: string
  hint?: string
}) {
  const text = error ?? hint
  if (!text) return null
  return (
    <p
      id={id}
      className={cn('text-sm', error ? 'font-medium text-danger' : 'text-fog')}
    >
      {text}
    </p>
  )
}
