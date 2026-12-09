'use client'

import { SchedulesManager } from '@/components/admin/SchedulesManager'

export default function AdminSchedulesPage() {
  return (
    <div className="container mx-auto max-w-5xl px-4 py-8">
      <SchedulesManager eyebrow="Super user" />
    </div>
  )
}
