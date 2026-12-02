'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Unhandled page error', error.digest ?? '')
  }, [error])

  return (
    <div className="container mx-auto max-w-lg px-4 py-16">
      <EmptyState
        role="alert"
        title="Something went wrong"
        description="This page hit a problem. Check your connection and try again."
        action={
          <>
            <Button type="button" onClick={reset}>
              Try again
            </Button>
            <Link href="/" className={buttonVariants({ variant: 'outline' })}>
              Go home
            </Link>
          </>
        }
      />
    </div>
  )
}
