'use client'

import { useParams } from 'next/navigation'
import { SchedulesManager } from '@/components/admin/SchedulesManager'
import {
  ClubSectionPage,
  paramToString,
} from '@/components/club/ClubSectionPage'
import { useClubSectionAccess } from '@/lib/hooks/useClubSectionAccess'

export default function ClubSchedulesPage() {
  const params = useParams()
  const slug = paramToString(params?.slug)
  const access = useClubSectionAccess(slug, 'schedules')

  return (
    <ClubSectionPage access={access}>
      {club => (
        <SchedulesManager key={club.id} clubId={club.id} eyebrow={club.name} />
      )}
    </ClubSectionPage>
  )
}
