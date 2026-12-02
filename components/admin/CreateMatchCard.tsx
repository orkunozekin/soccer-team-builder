'use client'

import { useState } from 'react'
import { format } from 'date-fns'
import Link from 'next/link'
import { LocationPicker } from '@/components/admin/LocationPicker'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { DatePickerTime } from '@/components/ui/date-picker-time'
import { createMatchAPI } from '@/lib/api/client'
import { useAuth } from '@/lib/hooks/useAuth'
import { getMatch } from '@/lib/services/matchService'
import { useMatchStore } from '@/store/matchStore'

interface CreateMatchCardProps {
  /** Club to stamp on the match; falls back to users.activeClubId when omitted. */
  clubId?: string | null
  onMatchCreated?: () => void
  /** Link target for the "View match" link after a create. */
  hrefFor?: (matchId: string) => string
  /** Controlled open state; the card manages it itself when omitted. */
  expanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
}

function createErrorMessage(err: unknown): string {
  // Only createMatchAPI can throw here: it rethrows the API's sanitized
  // `error` string.
  return err instanceof Error && err.message && !(err instanceof SyntaxError)
    ? err.message
    : 'Failed to create match'
}

export function CreateMatchCard({
  clubId: clubIdProp,
  onMatchCreated,
  hrefFor,
  expanded: expandedProp,
  onExpandedChange,
}: CreateMatchCardProps) {
  const { userData } = useAuth()
  const { addMatch } = useMatchStore()
  const [expandedState, setExpandedState] = useState(false)
  const expanded = expandedProp ?? expandedState
  const setExpanded = (next: boolean) => {
    setExpandedState(next)
    onExpandedChange?.(next)
  }
  const [date, setDate] = useState('')
  const [time, setTime] = useState('09:00')
  const [locationName, setLocationName] = useState('')
  const [address, setAddress] = useState('')
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{
    matchId: string
    date: Date
  } | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setCreated(null)

    if (!date || !time) {
      setError('Please provide both date and time')
      return
    }

    setLoading(true)

    try {
      const [y, m, d] = date.split('-').map(Number)
      const [hours, minutes] = time.split(':').map(Number)
      const matchDate = new Date(y, m - 1, d, hours, minutes, 0, 0)

      const name = locationName.trim()
      const addr = address.trim()
      const location =
        name || addr
          ? {
              name: name || addr,
              address: addr || name,
              lat: lat,
              lng: lng,
            }
          : null

      const fromProp = typeof clubIdProp === 'string' ? clubIdProp.trim() : ''
      const fromProfile =
        typeof userData?.activeClubId === 'string'
          ? userData.activeClubId.trim()
          : ''
      const clubId = fromProp || fromProfile || null

      const { matchId } = await createMatchAPI(
        matchDate,
        time,
        location,
        clubId
      )
      // The match exists now; a failed read-back only skips the local add
      // (the list refetches) and must not show a create error.
      try {
        const newMatch = await getMatch(matchId)
        if (newMatch) addMatch(newMatch)
      } catch {
        console.error('Failed to read back the new match')
      }

      setCreated({ matchId, date: matchDate })
      setDate('')
      setTime('09:00')
      setLocationName('')
      setAddress('')
      setLat(null)
      setLng(null)
      onMatchCreated?.()
    } catch (err: unknown) {
      setError(createErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <CardTitle>Create new match</CardTitle>
        <CardDescription>
          Create a new match with date, time, and location for the selected club
        </CardDescription>
      </CardHeader>
      <CardContent>
        {created ? (
          <div
            role="status"
            className="space-y-3 rounded-md bg-success-wash/20 p-3 text-sm"
          >
            <p className="text-success">
              Match created for {format(created.date, "EEE MMM d 'at' h:mm a")}.
            </p>
            <div className="flex flex-wrap gap-2">
              {hrefFor ? (
                <Link
                  href={hrefFor(created.matchId)}
                  className={buttonVariants({ size: 'sm' })}
                >
                  View match
                </Link>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setCreated(null)
                  setExpanded(true)
                }}
              >
                Create another
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setCreated(null)
                  setExpanded(false)
                }}
              >
                Done
              </Button>
            </div>
          </div>
        ) : !expanded ? (
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => setExpanded(true)}
          >
            Add match
          </Button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <DatePickerTime
              dateId="date"
              timeId="time"
              date={date}
              time={time}
              onDateChange={setDate}
              onTimeChange={setTime}
              datePlaceholder="Select date"
              disabled={loading}
              minDate={new Date()}
              timeStep={900}
            />

            <LocationPicker
              locationName={locationName}
              address={address}
              lat={lat}
              lng={lng}
              onLocationNameChange={setLocationName}
              onAddressTextChange={setAddress}
              onAddressSelect={loc => {
                setAddress(loc.address)
                setLat(loc.lat)
                setLng(loc.lng)
              }}
              onPinChange={coords => {
                if (!coords) {
                  setLat(null)
                  setLng(null)
                  return
                }
                setLat(coords.lat)
                setLng(coords.lng)
              }}
              disabled={loading}
            />

            {error && (
              <div
                role="alert"
                className="rounded-md bg-danger-wash/20 p-3 text-sm text-danger"
              >
                {error}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setExpanded(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={loading}
                className="h-11 text-base sm:h-9 sm:text-sm"
              >
                Create Match
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
