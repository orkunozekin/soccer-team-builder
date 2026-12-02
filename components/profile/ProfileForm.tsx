'use client'

import { useEffect, useMemo, useState } from 'react'
import { PositionSelector } from '@/components/profile/PositionSelector'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/lib/hooks/useAuth'
import { updateProfileAPI } from '@/lib/api/client'
import { useAuthStore } from '@/store/authStore'
import { User } from '@/types/user'

export function ProfileForm() {
  const { user, userData } = useAuth()

  if (!userData) {
    return <ProfileFormSkeleton />
  }

  return <ProfileFormInner user={user!} userData={userData} />
}

function ProfileFormSkeleton() {
  return (
    <div className="w-full space-y-6" role="status" aria-busy="true">
      <span className="sr-only">Loading profile…</span>
      {[0, 1, 2].map(i => (
        <div key={i} className="space-y-1.5" aria-hidden>
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      ))}
      <Skeleton className="h-11 w-full rounded-lg" aria-hidden />
    </div>
  )
}

function ProfileFormInner({
  user,
  userData,
}: {
  user: import('firebase/auth').User
  userData: User
}) {
  const mergeUserData = useAuthStore(state => state.mergeUserData)
  const [displayName, setDisplayName] = useState(userData.displayName)
  const [jerseyNumber, setJerseyNumber] = useState<string>(
    userData.jerseyNumber?.toString() || ''
  )
  const [position, setPosition] = useState<string | null>(
    userData.position ?? null
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const savedDisplayName = userData.displayName
  const savedJerseyNumber = userData.jerseyNumber
  const savedPosition = userData.position ?? null

  const initialValues = useMemo(
    () => ({
      displayName: savedDisplayName,
      jerseyNumber: savedJerseyNumber?.toString() ?? '',
      position: savedPosition,
    }),
    [savedDisplayName, savedJerseyNumber, savedPosition]
  )

  // Sync the form when these saved fields change (e.g. after refetch or
  // another tab). Keyed on the fields, not the whole profile object, so an
  // unrelated profile update (the sidebar theme toggle) keeps unsaved edits.
  useEffect(() => {
    setDisplayName(savedDisplayName)
    setJerseyNumber(savedJerseyNumber?.toString() || '')
    setPosition(savedPosition)
  }, [savedDisplayName, savedJerseyNumber, savedPosition])

  const currentJerseyNormalized = jerseyNumber.trim()
    ? (() => {
        const parsed = parseInt(jerseyNumber, 10)
        return Number.isNaN(parsed) || parsed < 0 || parsed > 99 ? null : parsed
      })()
    : null
  const initialJerseyNormalized = initialValues.jerseyNumber.trim()
    ? (() => {
        const parsed = parseInt(initialValues.jerseyNumber, 10)
        return Number.isNaN(parsed) || parsed < 0 || parsed > 99 ? null : parsed
      })()
    : null

  const hasChanges =
    displayName.trim() !== initialValues.displayName ||
    currentJerseyNormalized !== initialJerseyNormalized ||
    position !== initialValues.position

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccessMessage(null)

    if (!user) {
      setError('You must be logged in to update your profile')
      return
    }

    setLoading(true)

    try {
      const trimmedName = displayName.trim()
      if (!trimmedName) {
        setError('Display name is required')
        setLoading(false)
        return
      }
      const parsed = jerseyNumber.trim() ? parseInt(jerseyNumber, 10) : NaN
      const jersey =
        Number.isNaN(parsed) || parsed < 0 || parsed > 99 ? null : parsed

      const updates: Partial<
        Pick<User, 'displayName' | 'jerseyNumber' | 'position'>
      > = {
        displayName: trimmedName,
        jerseyNumber: jersey,
        position,
      }

      await updateProfileAPI(updates)

      // Merge into the current profile, not the pre-request snapshot, so a
      // concurrent theme or club change saved meanwhile is kept.
      mergeUserData(userData.uid, updates)

      const updated: string[] = []
      if (trimmedName !== initialValues.displayName)
        updated.push('Display name')
      if (jersey !== initialJerseyNormalized) updated.push('Jersey number')
      if (position !== initialValues.position) updated.push('Position')
      const message =
        updated.length > 0 ? `${updated.join(', ')} saved.` : 'Saved.'
      setSuccessMessage(message)
      setTimeout(() => setSuccessMessage(null), 3000)
    } catch {
      setError('Failed to update profile')
    } finally {
      setLoading(false)
    }
  }

  const formLabelClass =
    'text-base font-semibold text-foreground tracking-tight'
  const inputClass =
    'h-11 rounded-lg text-sm text-foreground placeholder:text-muted-foreground bg-muted/50'

  return (
    <form onSubmit={handleSubmit} className="w-full space-y-6">
      <div className="space-y-1.5">
        <Label htmlFor="displayName" className={formLabelClass}>
          Display name
        </Label>
        <Input
          id="displayName"
          type="text"
          placeholder="Enter your name"
          value={displayName}
          onChange={e => setDisplayName(e.target.value)}
          required
          disabled={loading}
          className={inputClass}
          autoComplete="name"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="jerseyNumber" className={formLabelClass}>
          Jersey number
        </Label>
        <Input
          id="jerseyNumber"
          type="number"
          min="0"
          max="99"
          placeholder="0–99"
          value={jerseyNumber}
          onChange={e => setJerseyNumber(e.target.value)}
          disabled={loading}
          className={inputClass}
        />
        <p className="mt-1 text-xs text-muted-foreground">Optional · 0 to 99</p>
      </div>

      <PositionSelector
        value={position}
        onValueChange={setPosition}
        disabled={loading}
        labelClassName={formLabelClass}
        triggerClassName={inputClass}
      />

      {error && <p className="text-sm text-danger">{error}</p>}

      {successMessage && (
        <div className="rounded-lg border border-success-line/50 bg-success-deep/30 px-4 py-3 text-sm font-medium text-success-soft">
          {successMessage}
        </div>
      )}

      <div className="pt-2">
        <Button
          type="submit"
          loading={loading}
          disabled={!hasChanges}
          className="h-11 w-full rounded-lg text-base font-semibold shadow-sm"
        >
          Update profile
        </Button>
      </div>
    </form>
  )
}
