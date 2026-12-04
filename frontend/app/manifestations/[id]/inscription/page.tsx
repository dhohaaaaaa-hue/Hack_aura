import type { Metadata } from 'next'
import { Suspense } from 'react'
import { RegistrationFlow } from '@/components/registration/registration-flow'
import { PublicShell } from '@/components/site/public-shell'

export const metadata: Metadata = { title: 'Inscription à une manifestation' }

export default async function RegistrationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <PublicShell>
      <div className="mx-auto max-w-6xl px-4 py-10 md:px-6">
        <Suspense>
          <RegistrationFlow id={id} />
        </Suspense>
      </div>
    </PublicShell>
  )
}
