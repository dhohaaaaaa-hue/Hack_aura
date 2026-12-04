import { Suspense } from 'react'
import { ArchivesView } from '@/components/bonus/archives-view'

export default function ArchivesPage() {
  return (
    <Suspense>
      <ArchivesView />
    </Suspense>
  )
}
