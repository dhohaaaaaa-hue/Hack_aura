'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Award, CreditCard, Printer, QrCode, Receipt as ReceiptIcon, Search, Ticket, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Certificate, ParticipantBadge, Receipt } from './documents'
import { PaymentPanel } from './payment-panel'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { RegistrationStatusBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { categoryLabels, formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Registration } from '@/lib/types'
import { cn } from '@/lib/utils'

function useMine() {
  const { registrations, user } = useApp()
  return registrations.filter((r) => r.email === user?.email)
}

export function MyRegistrations() {
  const { events, pay, cancelRegistration } = useApp()
  const mine = useMine()
  const [paying, setPaying] = useState<Registration | null>(null)
  const [cancelling, setCancelling] = useState<Registration | null>(null)
  const payingEvent = paying && events.find((e) => e.id === paying.eventId)

  return (
    <>
      <PageHeader
        title="Mes inscriptions"
        description="Retrouvez vos inscriptions, réglez les frais et accédez à vos documents."
        actions={<Link href="/manifestations" className={cn(buttonVariants(), 'h-10 px-4')}><Ticket aria-hidden />Nouvelle inscription</Link>}
      />
      {mine.length === 0 ? (
        <EmptyState icon={Ticket} title="Aucune inscription" description="Inscrivez-vous à une manifestation depuis l’agenda scientifique." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {mine.map((r) => {
            const e = events.find((x) => x.id === r.eventId)!
            return (
              <article key={r.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-mono text-xs text-muted-foreground">{r.id.toUpperCase()} · {categoryLabels[r.category]}</p>
                    <h2 className="text-sm leading-snug font-semibold text-balance">{e.title}</h2>
                    <p className="text-xs text-muted-foreground">{formatDateRange(e.startDate, e.endDate)}</p>
                  </div>
                  <RegistrationStatusBadge status={r.status} />
                </div>
                <div className="flex items-center justify-between border-t pt-4">
                  <span className="font-heading text-lg font-bold tabular-nums">{formatDZD(r.amount)}</span>
                  <div className="flex flex-wrap justify-end gap-2">
                    {r.status === 'paiement_attente' && (
                      <Button className="h-9 px-3" onClick={() => setPaying(r)}><CreditCard aria-hidden />Payer</Button>
                    )}
                    {r.status === 'payee' && (
                      <>
                        <Link href={`/espace/inscriptions/${r.id}/recu`} className={cn(buttonVariants({ variant: 'outline' }), 'h-9 px-3')}><ReceiptIcon aria-hidden />Reçu</Link>
                        <Link href="/espace/badge" className={cn(buttonVariants({ variant: 'outline' }), 'h-9 px-3')}><QrCode aria-hidden />Badge</Link>
                      </>
                    )}
                    {r.attended && (
                      <Link href="/espace/attestations" className={cn(buttonVariants({ variant: 'outline' }), 'h-9 px-3')}><Award aria-hidden />Attestation</Link>
                    )}
                    {(r.status === 'paiement_attente' || r.status === 'confirmee') && (
                      <Button variant="ghost" className="h-9 px-3 text-destructive" onClick={() => setCancelling(r)}>Annuler</Button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Paiement des frais d’inscription</DialogTitle>
            <DialogDescription>Finalisez votre inscription pour obtenir votre badge.</DialogDescription>
          </DialogHeader>
          {paying && payingEvent && (
            <PaymentPanel
              registration={paying}
              event={payingEvent}
              onPaid={() => {
                pay(paying.id)
                toast.success('Paiement accepté', { description: 'Votre badge et votre reçu sont disponibles.' })
                setPaying(null)
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!cancelling} onOpenChange={(o) => !o && setCancelling(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Annuler cette inscription ?</DialogTitle>
            <DialogDescription>Cette action est irréversible. Vous devrez vous réinscrire pour participer.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelling(null)}>Conserver</Button>
            <Button
              variant="destructive"
              onClick={() => {
                cancelRegistration(cancelling!.id)
                toast('Inscription annulée')
                setCancelling(null)
              }}
            >
              <XCircle aria-hidden />
              Confirmer l’annulation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function PaymentHistory() {
  const { events } = useApp()
  const paid = useMine().filter((r) => r.payment)
  const total = paid.reduce((s, r) => s + (r.payment?.amount ?? 0), 0)
  return (
    <>
      <PageHeader title="Historique des paiements" description={`Total réglé : ${formatDZD(total)}`} />
      {paid.length === 0 ? (
        <EmptyState icon={CreditCard} title="Aucun paiement" description="Vos paiements apparaîtront ici." />
      ) : (
        <div className="rounded-xl border bg-card shadow-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Référence</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="min-w-64">Manifestation</TableHead>
                <TableHead className="hidden md:table-cell">Mode</TableHead>
                <TableHead className="text-right">Montant</TableHead>
                <TableHead className="pr-4 text-right">Reçu</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paid.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="pl-4 font-mono text-xs">{r.payment!.reference}</TableCell>
                  <TableCell className="text-sm">{formatDate(r.payment!.paidAt)}</TableCell>
                  <TableCell className="whitespace-normal text-sm"><span className="line-clamp-1">{events.find((e) => e.id === r.eventId)?.title}</span></TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{r.payment!.method}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatDZD(r.payment!.amount)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <Link href={`/espace/inscriptions/${r.id}/recu`} className="text-sm font-medium text-primary hover:underline">Voir</Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}

function PrintButton() {
  return (
    <Button variant="outline" className="no-print h-10 px-4" onClick={() => window.print()}>
      <Printer aria-hidden />
      Imprimer / PDF
    </Button>
  )
}

export function ReceiptView({ id }: { id: string }) {
  const { registrations, events } = useApp()
  const r = registrations.find((x) => x.id === id)
  const e = r && events.find((x) => x.id === r.eventId)
  if (!r || !e) return <EmptyState icon={ReceiptIcon} title="Reçu introuvable" description="Aucune inscription ne correspond." />
  return (
    <>
      <PageHeader className="no-print" title="Reçu de paiement" actions={<PrintButton />} />
      <Receipt registration={r} event={e} />
    </>
  )
}

export function BadgeView() {
  const { events } = useApp()
  const eligible = useMine().filter((r) => r.status === 'payee' || r.status === 'confirmee')
  return (
    <>
      <PageHeader className="no-print" title="Mon badge" description="Présentez ce code QR à l’accueil pour enregistrer votre présence." actions={eligible.length > 0 && <PrintButton />} />
      {eligible.length === 0 ? (
        <EmptyState icon={QrCode} title="Aucun badge disponible" description="Votre badge sera généré dès la confirmation de votre paiement." />
      ) : (
        <div className="grid justify-items-center gap-8 md:grid-cols-2 xl:grid-cols-3">
          {eligible.map((r) => <ParticipantBadge key={r.id} registration={r} event={events.find((e) => e.id === r.eventId)!} />)}
        </div>
      )}
    </>
  )
}

export function certificateCode(r: Registration) {
  return `UBMA-ATT-${r.createdAt.slice(0, 4)}-${r.qrCode.split('-').pop()}`
}

export function CertificatesView() {
  const { events } = useApp()
  const attended = useMine().filter((r) => r.attended)
  return (
    <>
      <PageHeader className="no-print" title="Mes attestations" description="Attestations de participation délivrées après contrôle de présence." actions={attended.length > 0 && <PrintButton />} />
      {attended.length === 0 ? (
        <EmptyState icon={Award} title="Aucune attestation" description="Les attestations sont disponibles après validation de votre présence par l’accueil." />
      ) : (
        <div className="flex flex-col gap-10">
          {attended.map((r) => (
            <Certificate key={r.id} registration={r} event={events.find((e) => e.id === r.eventId)!} code={certificateCode(r)} />
          ))}
        </div>
      )}
    </>
  )
}

export function ParticipantsList() {
  const { registrations, events } = useApp()
  const [q, setQ] = useState('')
  const list = registrations.filter((r) => !q || `${r.participantName} ${r.institution} ${r.qrCode}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <PageHeader title="Liste des inscrits" description="Inscriptions reçues pour les manifestations en cours." />
      <div className="rounded-xl border bg-card shadow-xs">
        <div className="border-b p-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, établissement ou code QR…" className="h-10 pl-9" aria-label="Rechercher un inscrit" />
          </div>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Participant</TableHead>
              <TableHead className="hidden md:table-cell">Manifestation</TableHead>
              <TableHead>Catégorie</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead className="pr-4">Présence</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-4">
                  <span className="flex flex-col"><span className="font-medium">{r.participantName}</span><span className="text-xs text-muted-foreground">{r.institution}</span></span>
                </TableCell>
                <TableCell className="hidden max-w-64 truncate text-sm text-muted-foreground md:table-cell">{events.find((e) => e.id === r.eventId)?.title}</TableCell>
                <TableCell className="text-sm">{categoryLabels[r.category]}</TableCell>
                <TableCell><RegistrationStatusBadge status={r.status} /></TableCell>
                <TableCell className="pr-4 text-sm">{r.attended ? <span className="font-medium text-primary">Présent · {r.attendedAt}</span> : <span className="text-muted-foreground">—</span>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
