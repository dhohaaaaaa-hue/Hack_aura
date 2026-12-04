import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SiteHeader } from '@/components/site-header'
import { inputClass } from '@/components/ui'

export const metadata: Metadata = { title: 'Vérifier un document' }

type Props = { searchParams: Promise<{ code?: string }> }

export default async function VerifyForm({ searchParams }: Props) {
  const code = (await searchParams).code?.trim()
  if (code) redirect(`/verification/${encodeURIComponent(code.toUpperCase())}`)
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-xl px-4 py-10">
        <h1 className="text-2xl font-bold">Vérifier un document</h1>
        <p className="mt-2 text-muted">Reçus, badges et attestations portent un QR Code et un code de vérification. Scannez le QR Code ou saisissez le code imprimé sur le document.</p>
        <form method="get" className="mt-6 flex flex-col gap-3 sm:flex-row">
          <label htmlFor="code" className="sr-only">
            Code de vérification
          </label>
          <input id="code" name="code" required dir="ltr" autoComplete="off" placeholder="ex. 7KQ2M9XPA4TZ" className={`${inputClass} font-mono uppercase`} />
          <button className="min-h-10 rounded-lg bg-brand-700 px-5 text-sm font-bold text-white hover:bg-brand-800">Vérifier</button>
        </form>
      </main>
    </>
  )
}
