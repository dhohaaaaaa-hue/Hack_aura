'use client'

import { QRCodeSVG } from 'qrcode.react'
import { UniversityLogo } from '@/components/brand/logo'
import { categoryLabels, formatDate, formatDateRange, formatDZD } from '@/lib/labels'
import { priceWithDelta } from '@/lib/pricing'
import type { Registration, ScientificEvent } from '@/lib/types'

/** « Tarif : 1 500 DA (−200) » */
export const priceLineOf = (r: Registration) => `Tarif : ${priceWithDelta(r.negotiatedPrice ?? r.amount, r.priceDelta, formatDZD)}`

export function ParticipantBadge({ registration, event }: { registration: Registration; event: ScientificEvent }) {
  return (
    <article className="mx-auto flex w-full max-w-xs flex-col overflow-hidden rounded-2xl border bg-card shadow-md print:shadow-none" aria-label={`Badge de ${registration.participantName}`}>
      <div className="flex h-2" aria-hidden>
        <span className="flex-1 bg-primary" />
        <span className="flex-1 bg-background" />
        <span className="w-8 bg-brand-red" />
      </div>
      <div className="flex flex-col items-center gap-4 px-6 pt-5 pb-6 text-center">
        <UniversityLogo height={56} />
        <p className="line-clamp-3 text-xs leading-snug font-semibold text-muted-foreground">{event.title}</p>
        <div className="flex flex-col gap-1">
          <p className="font-heading text-xl leading-tight font-bold text-foreground">{registration.participantName}</p>
          <p className="text-xs text-muted-foreground">{registration.institution}</p>
        </div>
        <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold tracking-wide text-primary-foreground uppercase">
          {categoryLabels[registration.category]}
        </span>
        <p className="text-xs font-semibold text-foreground tabular-nums">{priceLineOf(registration)}</p>
        <div className="rounded-xl border bg-background p-3">
          <QRCodeSVG value={`R6B:${registration.qrCode}`} size={132} fgColor="#14213d" level="M" title={`Badge ${registration.badgeNumber ?? ''}`} />
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">{registration.badgeNumber ?? registration.reference}</p>
        <p className="text-[11px] text-muted-foreground">{formatDateRange(event.startDate, event.endDate)}</p>
      </div>
    </article>
  )
}

export function Certificate({ registration, event, code }: { registration: Registration; event: ScientificEvent; code: string }) {
  return (
    <article className="relative mx-auto aspect-[1.414/1] w-full max-w-4xl overflow-hidden rounded-sm border bg-card p-3 shadow-md print:shadow-none" aria-label="Attestation de participation">
      <div className="flex h-full flex-col border-2 border-primary/70 p-1">
        <div className="flex h-full flex-col items-center justify-between border border-primary/30 px-6 py-6 text-center md:px-14 md:py-10">
          <div className="flex w-full items-start justify-between gap-4 text-left">
            <UniversityLogo height={64} />
            <div className="text-right text-[10px] leading-relaxed text-muted-foreground md:text-xs">
              <p>République Algérienne Démocratique et Populaire</p>
              <p>Ministère de l’Enseignement Supérieur et de la Recherche Scientifique</p>
              <p className="font-semibold text-foreground">Université Badji Mokhtar – Annaba</p>
            </div>
          </div>
          <div className="flex flex-col items-center gap-2 md:gap-4">
            <p className="text-[10px] font-semibold tracking-[0.3em] text-brand-red uppercase md:text-xs">Attestation de participation</p>
            <p className="text-xs text-muted-foreground md:text-sm">Le Comité d’organisation atteste que</p>
            <p className="font-heading text-2xl font-extrabold text-foreground md:text-4xl">{registration.participantName}</p>
            <p className="text-xs text-muted-foreground md:text-sm">{registration.institution}</p>
            <p className="max-w-2xl text-xs leading-relaxed text-foreground md:text-sm">
              a participé en qualité de <strong>{categoryLabels[registration.category].toLowerCase()}</strong> à la manifestation scientifique
            </p>
            <p className="max-w-2xl font-heading text-sm font-bold text-balance text-primary md:text-lg">{event.title}</p>
            <p className="text-xs text-muted-foreground md:text-sm">tenue du {formatDateRange(event.startDate, event.endDate)} — {event.location}</p>
          </div>
          <div className="grid w-full grid-cols-3 items-end gap-4 text-[10px] md:text-xs">
            <div className="flex flex-col items-center gap-1">
              <span className="h-8 w-full border-b border-foreground/40 md:h-12" aria-hidden />
              <span className="font-semibold">Le Président du comité</span>
              <span className="text-muted-foreground">{event.responsible}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <QRCodeSVG value={`${typeof window !== 'undefined' ? window.location.origin : ''}/verification?code=${code}`} size={56} fgColor="#14213d" title="QR de vérification" />
              <span className="font-mono text-[9px] text-muted-foreground md:text-[10px]">{code}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="h-8 w-full border-b border-foreground/40 md:h-12" aria-hidden />
              <span className="font-semibold">Le Vice-Recteur PG & Recherche</span>
              <span className="text-muted-foreground">Fait à Annaba, le {formatDate(event.endDate)}</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}

export function Receipt({ registration, event }: { registration: Registration; event: ScientificEvent }) {
  const p = registration.payment
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-6 rounded-xl border bg-card p-6 shadow-sm md:p-10 print:shadow-none" aria-label="Reçu de paiement">
      <header className="flex items-start justify-between gap-4 border-b pb-5">
        <UniversityLogo height={56} />
        <div className="text-right">
          <p className="font-heading text-lg font-bold">Reçu de paiement</p>
          <p className="font-mono text-xs text-muted-foreground">{p?.reference ?? 'En attente'}</p>
        </div>
      </header>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">Participant</dt><dd className="font-medium">{registration.participantName}</dd></div>
        <div><dt className="text-xs text-muted-foreground">E-mail</dt><dd className="font-medium">{registration.email}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Établissement</dt><dd className="font-medium">{registration.institution}</dd></div>
        <div><dt className="text-xs text-muted-foreground">N° d’inscription</dt><dd className="font-mono font-medium">{registration.reference ?? registration.id}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Manifestation</dt><dd className="font-medium">{event.title}</dd></div>
      </dl>
      <table className="w-full text-sm">
        <thead><tr className="border-y bg-surface text-left"><th className="p-3 font-semibold">Désignation</th><th className="p-3 text-right font-semibold">Montant</th></tr></thead>
        <tbody>
          <tr className="border-b"><td className="p-3">Frais d’inscription – {categoryLabels[registration.category]}</td><td className="p-3 text-right tabular-nums">{priceLineOf(registration).replace(/^Tarif : /, '')}</td></tr>
          <tr><td className="p-3 font-semibold">Total réglé</td><td className="p-3 text-right font-heading text-lg font-bold text-primary tabular-nums">{formatDZD(p?.amount ?? 0)}</td></tr>
        </tbody>
      </table>
      <footer className="flex flex-col gap-1 border-t pt-4 text-xs text-muted-foreground">
        <p>Mode de paiement : {p?.method ?? '—'} · Date : {p ? formatDate(p.paidAt) : '—'}</p>
        {registration.documents?.receipt && <p>Code de vérification : <span className="font-mono">{registration.documents.receipt}</span></p>}
        <p>Paiement simulé : aucune transaction bancaire réelle.</p>
      </footer>
    </article>
  )
}
