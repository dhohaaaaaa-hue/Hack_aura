'use client'

import { useState } from 'react'
import { BedDouble, Check, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, PageHeader, SectionCard } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { ToneBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { apiFetch, errorMessage } from '@/lib/api'
import { formatDate, formatDZD } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { Registration } from '@/lib/types'
import { useApi } from '@/lib/use-api'

interface Accommodation {
  id: string
  eventId: string
  name: string
  address: string
  kind: string
  totalRooms: number
  bookedRooms: number
  availableRooms: number
  pricePerNight: number
  checkInFrom: string
  checkOutUntil: string
}

const statusTone = {
  REQUESTED: { tone: 'pending', label: 'Demandée' },
  CONFIRMED: { tone: 'success', label: 'Confirmée' },
  REJECTED: { tone: 'danger', label: 'Refusée' },
  CANCELLED: { tone: 'neutral', label: 'Annulée' },
} as const

const MANAGER_ROLES = ['organisateur', 'directeur_labo', 'admin', 'agent_ats']

export function AccommodationView() {
  const { user } = useApp()
  return MANAGER_ROLES.includes(user?.role ?? '') ? <ManagerAccommodation /> : <ParticipantAccommodation />
}

// ───────────── Participant ─────────────

function ParticipantAccommodation() {
  const { myRegistrations: registrations } = useApp()
  const confirmed = registrations.filter((r) => r.status === 'payee' || r.status === 'confirmee')
  const { data: mine, reload } = useApi<Array<{ id: string; status: keyof typeof statusTone; rooms: number; checkIn: string; checkOut: string; accommodation: string; eventTitle: string; registrationRef: string; total: number }>>(
    '/accommodations/reservations/mine',
  )

  async function cancel(id: string, registrationRef: string) {
    try {
      await apiFetch(`/reservations/${id}/status`, { body: { status: 'CANCELLED', registrationRef } })
      toast('Réservation annulée')
      await reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <>
      <PageHeader title="Hébergement" description="Réservez une chambre dans les résidences proposées par le comité d’organisation (inscription confirmée requise)." />
      {mine && mine.length > 0 && (
        <SectionCard title="Mes réservations">
          <ul className="-my-2 flex flex-col divide-y">
            {mine.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{r.accommodation}</span>
                  <span className="text-xs text-muted-foreground">
                    {r.eventTitle} · {r.rooms} chambre(s) · du {formatDate(r.checkIn)} au {formatDate(r.checkOut)} · {formatDZD(r.total)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <ToneBadge tone={statusTone[r.status].tone} label={statusTone[r.status].label} />
                  {(r.status === 'REQUESTED' || r.status === 'CONFIRMED') && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => cancel(r.id, r.registrationRef)}>Annuler</Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      {confirmed.length === 0 ? (
        <EmptyState icon={BedDouble} title="Aucune inscription confirmée" description="L’hébergement se réserve après confirmation de votre inscription à une manifestation." />
      ) : (
        confirmed.map((r) => <EventAccommodations key={r.id} registration={r} onBooked={reload} />)
      )}
    </>
  )
}

function EventAccommodations({ registration, onBooked }: { registration: Registration; onBooked: () => void }) {
  const { data, reload } = useApi<Accommodation[]>(`/events/${registration.eventId}/accommodations`)
  const [form, setForm] = useState<Record<string, { rooms: string; checkIn: string; checkOut: string }>>({})
  const [busy, setBusy] = useState<string | null>(null)
  if (!data || data.length === 0) return null

  async function book(a: Accommodation) {
    const f = form[a.id] ?? { rooms: '1', checkIn: a.checkInFrom, checkOut: a.checkOutUntil }
    setBusy(a.id)
    try {
      await apiFetch(`/accommodations/${a.id}/reservations`, {
        body: { registrationRef: registration.reference, rooms: Number(f.rooms), checkIn: f.checkIn, checkOut: f.checkOut },
        headers: registration.accessToken ? { 'X-Registration-Token': registration.accessToken } : undefined,
      })
      toast.success('Demande de réservation envoyée', { description: 'Le comité d’organisation vous confirmera la chambre.' })
      await reload()
      onBooked()
    } catch (err) {
      toast.error('Réservation impossible', { description: errorMessage(err) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <SectionCard title={registration.eventTitle ?? 'Manifestation'} description="Hébergements proposés">
      <div className="grid gap-4 md:grid-cols-2">
        {data.map((a) => {
          const f = form[a.id] ?? { rooms: '1', checkIn: a.checkInFrom, checkOut: a.checkOutUntil }
          const set = (k: keyof typeof f, v: string) => setForm((s) => ({ ...s, [a.id]: { ...f, [k]: v } }))
          return (
            <article key={a.id} className="flex flex-col gap-3 rounded-xl border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{a.name}</p>
                  <p className="text-xs text-muted-foreground">{a.kind} · {a.address}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold text-primary">{formatDZD(a.pricePerNight)}<span className="text-xs font-normal text-muted-foreground"> / nuit</span></span>
              </div>
              <p className="text-xs text-muted-foreground">
                {a.availableRooms} chambre(s) disponible(s) sur {a.totalRooms} · du {formatDate(a.checkInFrom)} au {formatDate(a.checkOutUntil)}
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`rooms-${a.id}`} className="text-xs">Chambres</Label>
                  <Input id={`rooms-${a.id}`} type="number" min={1} max={3} value={f.rooms} onChange={(e) => set('rooms', e.target.value)} className="h-9 bg-background" />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`in-${a.id}`} className="text-xs">Arrivée</Label>
                  <Input id={`in-${a.id}`} type="date" min={a.checkInFrom} max={a.checkOutUntil} value={f.checkIn} onChange={(e) => set('checkIn', e.target.value)} className="h-9 bg-background" />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`out-${a.id}`} className="text-xs">Départ</Label>
                  <Input id={`out-${a.id}`} type="date" min={a.checkInFrom} max={a.checkOutUntil} value={f.checkOut} onChange={(e) => set('checkOut', e.target.value)} className="h-9 bg-background" />
                </div>
              </div>
              <Button size="sm" disabled={busy === a.id || a.availableRooms === 0} onClick={() => book(a)}>
                {busy === a.id && <Loader2 className="animate-spin" aria-hidden />}
                {a.availableRooms === 0 ? 'Complet' : 'Demander une réservation'}
              </Button>
            </article>
          )
        })}
      </div>
    </SectionCard>
  )
}

// ───────────── Organisateur ─────────────

function ManagerAccommodation() {
  const { events } = useApp()
  const managed = events.filter((e) => e.status === 'validee' && e.permissions?.canManageAttendance)
  const [chosen, setChosen] = useState('')
  const eventId = chosen || managed[0]?.id || ''
  const { data: accs, reload: reloadAccs } = useApi<Accommodation[]>(eventId ? `/events/${eventId}/accommodations` : null)
  const { data: reservations, reload: reloadRes } = useApi<Array<{ id: string; status: keyof typeof statusTone; rooms: number; checkIn: string; checkOut: string; accommodation: string; participant: string; category: string; note?: string }>>(
    eventId ? `/events/${eventId}/reservations` : null,
  )
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', address: '', kind: 'Résidence universitaire', totalRooms: '20', pricePerNight: '2500', checkInFrom: '', checkOutUntil: '' })

  async function add(e: React.FormEvent) {
    e.preventDefault()
    try {
      await apiFetch(`/events/${eventId}/accommodations`, { body: form })
      toast.success('Hébergement ajouté')
      setAdding(false)
      await reloadAccs()
    } catch (err) {
      toast.error('Ajout impossible', { description: errorMessage(err) })
    }
  }

  async function decide(id: string, status: 'CONFIRMED' | 'REJECTED') {
    try {
      await apiFetch(`/reservations/${id}/status`, { body: { status } })
      toast.success(status === 'CONFIRMED' ? 'Réservation confirmée' : 'Réservation refusée')
      await Promise.all([reloadRes(), reloadAccs()])
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  if (managed.length === 0)
    return (
      <>
        <PageHeader title="Hébergement" description="Gestion des chambres proposées aux participants." />
        <EmptyState icon={BedDouble} title="Aucune manifestation validée" description="L’hébergement se configure pour les manifestations validées que vous gérez." />
      </>
    )

  return (
    <>
      <PageHeader
        title="Hébergement"
        description="Quotas de chambres, demandes des participants et confirmations (aucun surbooking possible)."
        actions={
          <>
            {managed.length > 1 && (
              <SimpleSelect value={eventId} onChange={setChosen} ariaLabel="Manifestation" className="w-72" options={managed.map((e) => ({ value: e.id, label: e.title }))} />
            )}
            <Button className="h-10 px-4" onClick={() => setAdding((a) => !a)}><Plus aria-hidden />Ajouter un hébergement</Button>
          </>
        }
      />
      {adding && (
        <SectionCard title="Nouvel hébergement">
          <form onSubmit={add} className="grid gap-3 md:grid-cols-3">
            {(
              [
                ['name', 'Nom', 'text'],
                ['address', 'Adresse', 'text'],
                ['kind', 'Type', 'text'],
                ['totalRooms', 'Nombre de chambres', 'number'],
                ['pricePerNight', 'Prix par nuit (DA)', 'number'],
                ['checkInFrom', 'Disponible à partir du', 'date'],
                ['checkOutUntil', 'Jusqu’au', 'date'],
              ] as const
            ).map(([k, label, type]) => (
              <div key={k} className="flex flex-col gap-1.5">
                <Label htmlFor={`acc-${k}`}>{label}</Label>
                <Input id={`acc-${k}`} type={type} required value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="h-9" />
              </div>
            ))}
            <div className="flex items-end justify-end gap-2 md:col-span-2">
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>Annuler</Button>
              <Button type="submit">Enregistrer</Button>
            </div>
          </form>
        </SectionCard>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(accs ?? []).map((a) => (
          <article key={a.id} className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-xs">
            <p className="font-semibold">{a.name}</p>
            <p className="text-xs text-muted-foreground">{a.kind} · {a.address}</p>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary" style={{ width: `${a.totalRooms ? (a.bookedRooms / a.totalRooms) * 100 : 0}%` }} />
            </div>
            <p className="text-sm">{a.bookedRooms} / {a.totalRooms} chambres réservées · {formatDZD(a.pricePerNight)} / nuit</p>
          </article>
        ))}
        {accs && accs.length === 0 && <p className="text-sm text-muted-foreground">Aucun hébergement configuré pour cette manifestation.</p>}
      </div>
      <SectionCard title="Demandes de réservation">
        {!reservations || reservations.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune demande pour l’instant.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Participant</TableHead>
                <TableHead>Hébergement</TableHead>
                <TableHead>Séjour</TableHead>
                <TableHead>Statut</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reservations.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><span className="font-medium">{r.participant}</span><span className="block text-xs text-muted-foreground">{r.category}</span></TableCell>
                  <TableCell className="text-sm">{r.accommodation} · {r.rooms} ch.</TableCell>
                  <TableCell className="text-sm">{formatDate(r.checkIn)} → {formatDate(r.checkOut)}</TableCell>
                  <TableCell><ToneBadge tone={statusTone[r.status].tone} label={statusTone[r.status].label} /></TableCell>
                  <TableCell className="text-right">
                    {r.status === 'REQUESTED' && (
                      <div className="flex justify-end gap-1">
                        <Button size="icon" variant="outline" aria-label="Confirmer" onClick={() => decide(r.id, 'CONFIRMED')}><Check /></Button>
                        <Button size="icon" variant="outline" aria-label="Refuser" onClick={() => decide(r.id, 'REJECTED')}><X /></Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </>
  )
}
