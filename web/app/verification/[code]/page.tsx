import { BadgeCheck, ShieldX } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { SiteHeader } from '@/components/site-header'
import { serverGet } from '@/lib/server-api'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Vérification d’un document', robots: { index: false } }

interface Verified {
  valid: true
  code: string
  kind: 'RECEIPT' | 'BADGE' | 'CERTIFICATE'
  kindLabel: string
  issuedAt: string
  holder: string
  institution: string
  category: string
  event: { title: string; startDate: string; endDate: string; location: string }
  amount?: number
  transaction?: string | null
  paidAt?: string | null
  attendedAt?: string | null
}

const fmt = (d: string | null | undefined, time = false) => (d ? new Intl.DateTimeFormat('fr-FR', time ? { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' } : { dateStyle: 'long', timeZone: 'Africa/Algiers' }).format(new Date(d)) : '—')

export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const doc = /^[A-Z0-9]{6,20}$/i.test(code) ? await serverGet<Verified>(`/public/documents/${encodeURIComponent(code)}`) : null
  const rows: Array<[string, string]> = doc
    ? [
        ['Document', doc.kindLabel],
        ['Titulaire', doc.holder],
        ['Établissement', doc.institution],
        ['Catégorie', doc.category],
        ['Événement', doc.event.title],
        ['Dates', doc.event.startDate.slice(0, 10) === doc.event.endDate.slice(0, 10) ? fmt(doc.event.startDate) : `${fmt(doc.event.startDate)} – ${fmt(doc.event.endDate)}`],
        ...(doc.amount !== undefined ? ([['Montant payé', `${new Intl.NumberFormat('fr-FR').format(doc.amount)} DA`], ['Transaction', doc.transaction ?? '—'], ['Payé le', fmt(doc.paidAt, true)]] as Array<[string, string]>) : []),
        ...(doc.attendedAt !== undefined ? ([['Présence enregistrée le', fmt(doc.attendedAt, true)]] as Array<[string, string]>) : []),
        ['Émis le', fmt(doc.issuedAt, true)],
        ['Code', doc.code],
      ]
    : []
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-xl px-4 py-10">
        {doc ? (
          <div className="rounded-2xl border-2 border-emerald-600 bg-white p-6 shadow-sm">
            <p className="flex items-center gap-2 text-lg font-bold text-emerald-800">
              <BadgeCheck className="size-6" aria-hidden /> Document authentique
            </p>
            <p className="mt-1 text-sm text-muted">Ce document a bien été émis par la plateforme R6 de l’Université Badji Mokhtar – Annaba.</p>
            <dl className="mt-4 divide-y divide-line text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between sm:gap-4">
                  <dt className="text-muted">{k}</dt>
                  <dd className="font-semibold sm:text-end">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-red-600 bg-white p-6 shadow-sm">
            <p className="flex items-center gap-2 text-lg font-bold text-red-800">
              <ShieldX className="size-6" aria-hidden /> Document introuvable
            </p>
            <p className="mt-1 text-sm text-muted">
              Aucun document ne correspond au code <span className="font-mono font-semibold">{code}</span>. Vérifiez la saisie : un document falsifié ou modifié ne peut pas être vérifié.
            </p>
          </div>
        )}
        <Link href="/verification" className="mt-6 inline-block text-sm font-semibold text-brand-700 hover:underline">
          Vérifier un autre document
        </Link>
      </main>
    </>
  )
}
