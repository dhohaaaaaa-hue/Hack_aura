'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Award, CreditCard, Download, Loader2, Printer, QrCode, Receipt as ReceiptIcon, Search, Ticket, XCircle } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import { Certificate, ParticipantBadge, Receipt } from './documents'
import { CertificateButton } from './registration-flow'
import { priceWithDelta } from '@/lib/pricing'
import { PaymentPanel } from './payment-panel'
import { EmptyState, PageHeader } from '@/components/shared/page-blocks'
import { RegistrationStatusBadge } from '@/components/shared/status-badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { SimpleSelect } from '@/components/shared/simple-select'
import { Skeleton } from '@/components/ui/skeleton'
import { apiFetch, downloadFile, errorMessage } from '@/lib/api'
import { categoryLabels, formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { PaymentTransaction, Registration, ScientificEvent } from '@/lib/types'
import { useApi } from '@/lib/use-api'
import { cn } from '@/lib/utils'

/** Inscriptions de l'utilisateur (liste déjà filtrée par le serveur + inscriptions sans compte de ce navigateur). */
function useMine() {
  const { myRegistrations } = useApp()
  return myRegistrations
}

/** Manifestation d'une inscription (liste publique), avec repli minimal sur les données de l'inscription. */
function useEventOf() {
  const { events } = useApp()
  return (r: Registration): ScientificEvent =>
    events.find((e) => e.id === r.eventId) ??
    ({ id: r.eventId, title: r.eventTitle ?? '', startDate: r.createdAt, endDate: r.createdAt, location: '', responsible: '', slug: r.eventId } as ScientificEvent)
}

function docPath(r: Registration, kind: 'receipt' | 'badge' | 'certificate') {
  return `/registrations/${encodeURIComponent(r.reference ?? r.id)}/${kind}`
}

export function downloadRegistrationDoc(r: Registration, kind: 'receipt' | 'badge' | 'certificate') {
  const names = { receipt: `recu-${r.reference}.pdf`, badge: `badge-${r.badgeNumber}.pdf`, certificate: `attestation-${r.reference}.pdf` }
  return downloadFile(docPath(r, kind), names[kind], { headers: r.accessToken ? { 'X-Registration-Token': r.accessToken } : undefined }).catch((err) =>
    toast.error('Téléchargement impossible', { description: errorMessage(err) }),
  )
}

export function MyRegistrations() {
  const { cancelRegistration, loading } = useApp()
  const eventOf = useEventOf()
  const mine = useMine()
  const [paying, setPaying] = useState<Registration | null>(null)
  const [cancelling, setCancelling] = useState<Registration | null>(null)
  const [busy, setBusy] = useState(false)
  const payingEvent = paying && eventOf(paying)

  return (
    <>
      <PageHeader
        title="Mes inscriptions"
        description="Retrouvez vos inscriptions, réglez les frais et accédez à vos documents."
        actions={<Link href="/manifestations" className={cn(buttonVariants(), 'h-10 px-4')}><Ticket aria-hidden />Nouvelle inscription</Link>}
      />
      {loading && mine.length === 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : mine.length === 0 ? (
        <EmptyState icon={Ticket} title="Aucune inscription" description="Inscrivez-vous à une manifestation depuis l’agenda scientifique." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {mine.map((r) => {
            const e = eventOf(r)
            return (
              <article key={r.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="font-mono text-xs text-muted-foreground">{r.reference ?? r.id} · {categoryLabels[r.category]}</p>
                    <h2 className="text-sm leading-snug font-semibold text-balance">{e.title}</h2>
                    <p className="text-xs text-muted-foreground">{formatDateRange(e.startDate, e.endDate)}</p>
                  </div>
                  <RegistrationStatusBadge status={r.status} />
                </div>
                <div className="flex items-center justify-between border-t pt-4">
                  <span className="font-heading text-lg font-bold tabular-nums">{priceWithDelta(r.amount, r.priceDelta, formatDZD)}</span>
                  <div className="flex flex-wrap justify-end gap-2">
                    {r.status === 'paiement_attente' && (
                      <Button className="h-9 px-3" onClick={() => setPaying(r)}><CreditCard aria-hidden />Payer</Button>
                    )}
                    {r.status === 'payee' && (
                      <Link href={`/espace/inscriptions/${r.reference ?? r.id}/recu`} className={cn(buttonVariants({ variant: 'outline' }), 'h-9 px-3')}><ReceiptIcon aria-hidden />Reçu</Link>
                    )}
                    {(r.status === 'payee' || r.status === 'confirmee') && (
                      <Link href="/espace/badge" className={cn(buttonVariants({ variant: 'outline' }), 'h-9 px-3')}><QrCode aria-hidden />Badge</Link>
                    )}
                    {r.attended && <CertificateButton registration={r} onDownload={() => downloadRegistrationDoc(r, 'certificate')} />}
                    {r.status === 'paiement_attente' && (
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Paiement des frais d’inscription</DialogTitle>
            <DialogDescription>Finalisez votre inscription pour obtenir votre badge.</DialogDescription>
          </DialogHeader>
          {paying && payingEvent && (
            <PaymentPanel
              registration={paying}
              event={payingEvent}
              token={paying.accessToken}
              onUpdate={setPaying}
              onPaid={() => {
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
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await cancelRegistration(cancelling!.reference ?? cancelling!.id, cancelling!.accessToken)
                  toast('Inscription annulée')
                  setCancelling(null)
                } catch (err) {
                  toast.error('Annulation impossible', { description: errorMessage(err) })
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <XCircle aria-hidden />}
              Confirmer l’annulation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

interface MyTransaction extends PaymentTransaction {
  registrationRef: string
  eventTitle: string
  cardLast4?: string
}

const txLabels: Record<string, { label: string; className: string }> = {
  succeeded: { label: 'Réussi', className: 'text-primary' },
  failed: { label: 'Refusé', className: 'text-brand-red' },
  timeout: { label: 'Sans réponse', className: 'text-amber-700' },
  pending: { label: 'En cours', className: 'text-amber-700' },
  expired: { label: 'Expiré', className: 'text-muted-foreground' },
  cancelled: { label: 'Annulé', className: 'text-muted-foreground' },
}

export function PaymentHistory() {
  const { myRegistrations } = useApp()
  const { data, loading, error } = useApi<MyTransaction[]>('/payments/mine', { deps: [myRegistrations] })
  const rows = data ?? []
  const total = rows.filter((t) => t.status === 'succeeded').reduce((s, t) => s + t.amount, 0)
  return (
    <>
      <PageHeader title="Historique des paiements" description={`Total réglé : ${formatDZD(total)} · toutes les tentatives, réussies ou non, sont conservées.`} />
      {loading && !data ? (
        <Skeleton className="h-48 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState icon={CreditCard} title="Aucun paiement" description={error ?? 'Vos paiements apparaîtront ici.'} />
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
              {rows.map((t) => (
                <TableRow key={t.reference}>
                  <TableCell className="pl-4 font-mono text-xs">{t.reference}</TableCell>
                  <TableCell className="text-sm">{new Date(t.createdAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</TableCell>
                  <TableCell className="whitespace-normal text-sm">
                    <span className="line-clamp-1">{t.eventTitle}</span>
                    {t.failureReason && <span className="line-clamp-1 text-xs text-muted-foreground">{t.failureReason}</span>}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{t.method}{t.cardLast4 ? ` ···· ${t.cardLast4}` : ''}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatDZD(t.amount)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {t.status === 'succeeded' ? (
                      <Link href={`/espace/inscriptions/${t.registrationRef}/recu`} className="text-sm font-medium text-primary hover:underline">Voir</Link>
                    ) : (
                      <span className={cn('text-sm font-medium', txLabels[t.status]?.className)}>{txLabels[t.status]?.label ?? t.status}</span>
                    )}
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
      Imprimer
    </Button>
  )
}

function PdfButton({ onClick, label = 'Télécharger le PDF' }: { onClick: () => void; label?: string }) {
  return (
    <Button className="no-print h-10 px-4" onClick={onClick}>
      <Download aria-hidden />
      {label}
    </Button>
  )
}

export function ReceiptView({ id }: { id: string }) {
  const { myRegistrations: registrations, loading } = useApp()
  const eventOf = useEventOf()
  const r = registrations.find((x) => x.reference === id || x.id === id)
  if (!r) return loading ? <Skeleton className="h-96 w-full" /> : <EmptyState icon={ReceiptIcon} title="Reçu introuvable" description="Aucune inscription ne correspond." />
  if (!r.payment) return <EmptyState icon={ReceiptIcon} title="Reçu indisponible" description="Le reçu est émis après confirmation du paiement." />
  return (
    <>
      <PageHeader className="no-print" title="Reçu de paiement" actions={<><PrintButton /><PdfButton onClick={() => downloadRegistrationDoc(r, 'receipt')} /></>} />
      <Receipt registration={r} event={eventOf(r)} />
    </>
  )
}

export function BadgeView() {
  const eventOf = useEventOf()
  const eligible = useMine().filter((r) => r.status === 'payee' || r.status === 'confirmee')
  return (
    <>
      <PageHeader className="no-print" title="Mon badge" description="Présentez ce code QR à l’accueil pour enregistrer votre présence." actions={eligible.length > 0 && <PrintButton />} />
      {eligible.length === 0 ? (
        <EmptyState icon={QrCode} title="Aucun badge disponible" description="Votre badge sera généré dès la confirmation de votre paiement." />
      ) : (
        <div className="grid justify-items-center gap-8 md:grid-cols-2 xl:grid-cols-3">
          {eligible.map((r) => (
            <div key={r.id} className="flex flex-col items-center gap-3">
              <ParticipantBadge registration={r} event={eventOf(r)} />
              <Button variant="outline" className="no-print h-9 px-3" onClick={() => downloadRegistrationDoc(r, 'badge')}>
                <Download aria-hidden />
                Badge PDF
              </Button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export function CertificatesView() {
  const eventOf = useEventOf()
  // Participants présents : l'attestation s'ouvre à la fin de la manifestation.
  const present = useMine().filter((r) => r.attended && r.status !== 'annulee')
  const printable = present.filter((r) => r.certificate?.available && r.documents?.certificate)
  return (
    <>
      <PageHeader className="no-print" title="Mes attestations" actions={printable.length > 0 && <PrintButton />} />
      {present.length === 0 ? (
        <EmptyState icon={Award} title="Aucune attestation" description="Les attestations sont délivrées aux participants présents, après la fin de la manifestation." />
      ) : (
        <div className="flex flex-col gap-10">
          {present.map((r) => (
            <div key={r.id} className="flex flex-col gap-3">
              {r.certificate?.available && r.documents?.certificate ? (
                <Certificate registration={r} event={eventOf(r)} code={r.documents.certificate} />
              ) : (
                <div className="no-print rounded-xl border bg-card p-5 text-center shadow-xs">
                  <p className="text-sm font-semibold text-balance">{eventOf(r).title}</p>
                  <p className="text-xs text-muted-foreground">{formatDateRange(eventOf(r).startDate, eventOf(r).endDate)}</p>
                </div>
              )}
              <div className="no-print flex justify-center">
                <CertificateButton registration={r} onDownload={() => downloadRegistrationDoc(r, 'certificate')} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export function ParticipantsList() {
  const { registrations, events, refreshRegistrations } = useApp()
  const [pending, setPending] = useState<string | null>(null)
  const [issuing, setIssuing] = useState(false)
  const [q, setQ] = useState('')
  const [eventId, setEventId] = useState('')
  const [status, setStatus] = useState('')
  const eventIds = [...new Set(registrations.map((r) => r.eventId))]
  const list = registrations
    .filter((r) => !eventId || r.eventId === eventId)
    .filter((r) => !status || (status === 'present' ? r.attended : r.status === status))
    .filter((r) => !q || `${r.participantName} ${r.matricule ?? ''} ${r.institution} ${r.badgeNumber ?? ''} ${r.reference ?? ''} ${r.email}`.toLowerCase().includes(q.toLowerCase()))
  const eventOf = (id: string) => events.find((e) => e.id === id)
  const selected = eventId ? eventOf(eventId) : undefined
  const presentCount = list.filter((r) => r.attended).length

  async function toggle(r: Registration, present: boolean) {
    setPending(r.id)
    try {
      await apiFetch(`/events/${r.eventId}/registrations/${r.id}/attendance`, { method: 'PUT', body: { present } })
      await refreshRegistrations()
      toast.success(present ? `${r.participantName} : présence enregistrée` : `${r.participantName} : présence retirée`)
    } catch (err) {
      toast.error('Présence non enregistrée', { description: errorMessage(err) })
    } finally {
      setPending(null)
    }
  }

  async function issueCertificates() {
    if (!eventId) return
    setIssuing(true)
    try {
      const res = await apiFetch<{ issued: number }>(`/events/${eventId}/certificates/issue`, { method: 'POST' })
      await refreshRegistrations()
      toast.success(res.issued ? `${res.issued} attestation(s) générée(s)` : 'Aucune nouvelle attestation à générer', {
        description: 'Seuls les participants marqués présents reçoivent une attestation (PDF vérifiable par QR code).',
      })
    } catch (err) {
      toast.error('Attestations non générées', { description: errorMessage(err) })
    } finally {
      setIssuing(false)
    }
  }
  const titleOf = (id: string) => events.find((e) => e.id === id)?.title ?? registrations.find((r) => r.eventId === id)?.eventTitle ?? id
  return (
    <>
      <PageHeader
        title="Liste des inscrits"
        description={`${list.length} inscription(s) · ${presentCount} présent(s). Cochez la présence de chaque participant ; les attestations ne sont générées que pour les présents.`}
        actions={
          eventId && (
            <div className="flex flex-wrap gap-2">
            {selected?.permissions?.canIssueCertificates && (
              <Button className="h-10 px-4" disabled={issuing} onClick={issueCertificates}>
                {issuing ? <Loader2 className="animate-spin" aria-hidden /> : <Award aria-hidden />}
                Générer les attestations
              </Button>
            )}
            <Button
              variant="outline"
              className="h-10 px-4"
              onClick={() => downloadFile(`/events/${eventId}/registrations.csv`, 'participants.csv').catch((err) => toast.error(errorMessage(err)))}
            >
              <Download aria-hidden />
              Export CSV
            </Button>
            </div>
          )
        }
      />
      <div className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, établissement, référence ou n° de badge…" className="h-10 pl-9" aria-label="Rechercher un inscrit" />
          </div>
          <SimpleSelect
            value={eventId}
            onChange={setEventId}
            ariaLabel="Filtrer par manifestation"
            placeholder="Toutes les manifestations"
            className="md:w-72"
            options={[{ value: '', label: 'Toutes les manifestations' }, ...eventIds.map((id) => ({ value: id, label: titleOf(id) }))]}
          />
          <SimpleSelect
            value={status}
            onChange={setStatus}
            ariaLabel="Filtrer par statut"
            placeholder="Tous les statuts"
            className="md:w-56"
            options={[
              { value: '', label: 'Tous les statuts' },
              { value: 'payee', label: 'Payée' },
              { value: 'confirmee', label: 'Confirmée (gratuite)' },
              { value: 'paiement_attente', label: 'Paiement en attente' },
              { value: 'annulee', label: 'Annulée' },
              { value: 'present', label: 'Présents' },
            ]}
          />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Participant</TableHead>
              <TableHead>Matricule</TableHead>
              {!eventId && <TableHead className="hidden xl:table-cell">Manifestation</TableHead>}
              <TableHead>Inscription</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead>Présence</TableHead>
              <TableHead className="pr-4">Attestation</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((r) => {
              const confirmed = r.status === 'payee' || r.status === 'confirmee'
              const canMark = !!eventOf(r.eventId)?.permissions?.canManageAttendance && confirmed && !(r.attended && r.documents?.certificate)
              return (
              <TableRow key={r.id}>
                <TableCell className="pl-4">
                  <span className="flex flex-col"><span className="font-medium">{r.participantName}</span><span className="text-xs text-muted-foreground">{r.email}</span><span className="text-xs text-muted-foreground">{r.institution}</span></span>
                </TableCell>
                <TableCell className="text-sm tabular-nums">{r.matricule ?? <span className="text-xs text-muted-foreground" title="Inscription sans compte (participant externe)">Sans compte</span>}</TableCell>
                {!eventId && <TableCell className="hidden max-w-64 truncate text-sm text-muted-foreground xl:table-cell">{titleOf(r.eventId)}</TableCell>}
                <TableCell className="text-sm">
                  <span className="flex flex-col"><span>{categoryLabels[r.category]}</span><span className="text-xs text-muted-foreground">{r.reference} · {formatDate(r.createdAt)}</span></span>
                </TableCell>
                <TableCell><RegistrationStatusBadge status={r.status} /></TableCell>
                <TableCell className="text-sm">
                  <label className={cn('flex items-center gap-2', canMark ? 'cursor-pointer' : 'cursor-not-allowed')}>
                    {pending === r.id ? (
                      <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
                    ) : (
                      <Checkbox
                        checked={!!r.attended}
                        disabled={!canMark || !!pending}
                        onCheckedChange={(v) => void toggle(r, v === true)}
                        aria-label={`Présence de ${r.participantName}`}
                      />
                    )}
                    <span className={r.attended ? 'font-medium text-primary' : 'text-muted-foreground'}>
                      {r.attended ? `Présent${r.attendedAt ? ` · ${new Date(r.attendedAt).toLocaleDateString('fr-FR')}` : ''}` : confirmed ? 'Absent' : '—'}
                    </span>
                  </label>
                </TableCell>
                <TableCell className="pr-4 text-sm">
                  {r.documents?.certificate ? (
                    <span className="flex flex-col"><span className="font-medium text-primary">Délivrée</span><span className="text-xs text-muted-foreground">{r.documents.certificate}</span></span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
    </>
  )
}
