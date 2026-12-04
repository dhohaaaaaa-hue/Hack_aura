import type { Metadata } from 'next'
import { Suspense } from 'react'
import { CertificateVerify } from '@/components/registration/certificate-verify'
import { PublicShell } from '@/components/site/public-shell'
import { getMessages } from '@/lib/i18n-server'

export const metadata: Metadata = {
  title: 'Vérification d’attestation',
  description: 'Vérifiez l’authenticité d’une attestation de participation délivrée par l’Université Badji Mokhtar – Annaba.',
}

export default async function VerificationPage() {
  const { t } = await getMessages()
  return (
    <PublicShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-14 md:px-6">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-brand-red">{t.verify.eyebrow}</p>
          <h1 className="text-3xl font-bold text-balance md:text-4xl">{t.verify.title}</h1>
          <p className="leading-relaxed text-muted-foreground">
            {t.verify.lead}
          </p>
        </div>
        <Suspense>
          <CertificateVerify />
        </Suspense>
      </div>
    </PublicShell>
  )
}
