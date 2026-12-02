'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Button, buttonVariants } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { clubMatchesPath } from '@/lib/utils/clubPaths'

export default function ClubError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const params = useParams()
  const slug = typeof params?.slug === 'string' ? params.slug : null

  useEffect(() => {
    console.error('Unhandled club page error', error.digest ?? '')
  }, [error])

  return (
    <div className="container mx-auto max-w-lg px-4 py-16">
      <EmptyState
        role="alert"
        title="Something went wrong"
        description="This club page hit a problem. Check your connection and try again."
        action={
          <>
            <Button type="button" onClick={reset}>
              Try again
            </Button>
            <Link
              href={slug ? clubMatchesPath(slug) : '/'}
              className={buttonVariants({ variant: 'outline' })}
            >
              {slug ? 'Back to matches' : 'Go home'}
            </Link>
          </>
        }
      />
    </div>
  )
}
