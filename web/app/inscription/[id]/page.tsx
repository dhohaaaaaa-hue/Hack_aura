'use client'

import { Award, CheckCircle2, CreditCard, Download, IdCard, RotateCcw, XCircle } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { AccommodationCard } from '@/components/registration/accommodation-card'
import { SiteHeader } from '@/components/site-header'
import { Alert, Badge, Button, Card, Spinner, Timeline, cx } from '@/components/ui'
import { api, date, download, errorText, money } from '@/lib/api'
import { keyHeaders, PROVIDERS, registrationKey, TX_STATUS, type Provider, type RegistrationDto } from '@/lib/registrations'

function RegistrationView() {
  const { id } = useParams<{ id: string }>()
  const params = useSearchParams()
  const router = useRouter()
  const [key, setKey] = useState('')
  const [r, setR] = useState<RegistrationDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [provider, setProvider] = useState<Provider>('CIB')
  const [busy, setBusy] = useState(false)
  const result = params.get('paiement')

  // La clé du lien e-mail est mémorisée pour l'onglet puis retirée de l'adresse.
  useEffect(() => {
    const fromUrl = params.get('cle')
    const k = registrationKey(id, fromUrl)
    if (fromUrl) {
      const next = new URLSearchParams(params)
      next.delete('cle')
      router.replace(`/inscription/${id}${next.size ? `?${next}` : ''}`)
    }
    api<RegistrationDto>(`/registrations/${id}`, { headers: keyHeaders(k) }).then(
      (x) => {
        setKey(k)
        setR(x)
      },
      (e) => setError(errorText(e)),
    )
  }, [id, params, router])

  async function pay() {
    setBusy(true)
    setError(null)
    try {
      // Clé d'idempotence : un double clic renvoie la même transaction au lieu d'en créer une autre.
      const slot = `r6-pay-${id}-${provider}`
      const idem = sessionStorage.getItem(slot) ?? crypto.randomUUID() + crypto.randomUUID()
      sessionStorage.setItem(slot, idem)
      const out = await api<{ paymentUrl: string; transaction: { status: string } }>(`/registrations/${id}/payments`, { body: { provider, idempotencyKey: idem }, headers: keyHeaders(key) })
      if (out.transaction.status !== 'PENDING') {
        // Cet essai est terminé (échec) : on en ouvre un nouveau.
        sessionStorage.removeItem(slot)
        return pay()
      }
      router.push(out.paymentUrl)
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  if (error && !r)
    return (
      <div className="flex flex-col gap-3">
        <Alert tone="error">{error}</Alert>
        <p className="text-sm text-muted">
          Ouvrez le lien personnel reçu par e-mail, ou <Link href={`/connexion?next=/inscription/${id}`} className="font-semibold text-brand-700 underline">connectez-vous</Link>.
        </p>
      </div>
    )
  if (!r) return <Spinner />
  const paid = r.status === 'PAID'
  const last = r.transactions[0]
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href={`/evenements/${r.event.slug}`} className="text-sm font-semibold text-brand-700 hover:underline">
          ← {r.event.title}
        </Link>
        <h1 className="mt-2 flex flex-wrap items-center gap-3 text-2xl font-bold">
          Inscription <span className="font-mono text-brand-700">{r.reference}</span>
          <Badge tone={paid ? 'green' : 'amber'}>{r.statusLabel}</Badge>
        </h1>
        <p className="mt-1 text-muted">
          {r.firstName} {r.lastName} · {r.institution} · {r.categoryLabel}
        </p>
      </div>

      {params.get('nouvelle') && !result && !paid && <Alert tone="success">Votre inscription est enregistrée. Un e-mail de confirmation avec votre lien personnel vous a été envoyé. Il reste à régler {money(r.amount)}.</Alert>}
      {result === 'ok' && paid && (
        <Alert tone="success">
          <span className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="size-5" aria-hidden /> Paiement confirmé. Votre reçu est disponible ci-dessous et vous a été envoyé par e-mail.
          </span>
        </Alert>
      )}
      {result === 'echec' && !paid && (
        <Alert tone="error">
          <span className="flex items-center gap-2 font-semibold">
            <XCircle className="size-5" aria-hidden /> Le paiement n’a pas abouti{last?.failureReason ? ` : ${last.failureReason}` : ''}. Votre inscription est conservée en attente de paiement ; vous pouvez réessayer.
          </span>
        </Alert>
      )}
      {result === 'attente' && !paid && <Alert tone="info">La banque n’a pas répondu. Votre inscription reste en attente de paiement et aucun montant n’a été confirmé. Vous pouvez relancer le paiement.</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-5">
          {paid ? (
            <Card title="Reçu de paiement" description={r.paidAt ? `Payé le ${date(r.paidAt, true)}` : undefined}>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">Montant</dt>
                  <dd className="text-lg font-bold">{money(r.amount)}</dd>
                </div>
                <div>
                  <dt className="text-muted">Transaction</dt>
                  <dd className="font-mono font-semibold">{r.transactions.find((t) => t.status === 'SUCCEEDED')?.reference ?? '—'}</dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={() => download(`/registrations/${r.id}/receipt`, `recu-${r.reference}.pdf`, keyHeaders(key)).catch((e) => setError(errorText(e)))}>
                  <Download className="size-4" aria-hidden /> Télécharger le reçu (PDF)
                </Button>
                {r.receipt && (
                  <Link href={`/verification/${r.receipt.verificationCode}`} className="inline-flex min-h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold text-brand-700 hover:bg-surface">
                    Vérifier l’authenticité
                  </Link>
                )}
              </div>
            </Card>
          ) : null}
          {paid && (
            <Card title="Badge et attestation" description="Présentez le QR Code du badge à l’accueil (imprimé ou sur votre téléphone).">
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => download(`/registrations/${r.id}/badge`, `badge-${r.reference}.pdf`, keyHeaders(key)).catch((e) => setError(errorText(e)))}>
                  <IdCard className="size-4" aria-hidden /> Badge nominatif (PDF)
                </Button>
                {r.certificateAvailable && (
                  <Button variant="secondary" onClick={() => download(`/registrations/${r.id}/certificate`, `attestation-${r.reference}.pdf`, keyHeaders(key)).catch((e) => setError(errorText(e)))}>
                    <Award className="size-4" aria-hidden /> Attestation de participation (PDF)
                  </Button>
                )}
              </div>
              <p className="mt-3 text-sm text-muted">
                {r.certificateAvailable
                  ? 'Votre présence a été enregistrée : votre attestation est disponible. Elle porte un QR Code de vérification.'
                  : r.checkedInAt
                    ? `Présence enregistrée le ${date(r.checkedInAt, true)}. L’attestation sera disponible après l’événement.`
                    : r.eventOver
                      ? 'Aucune présence enregistrée à l’entrée : l’attestation n’est délivrée qu’aux participants présents.'
                      : 'Après l’événement, l’attestation de participation sera disponible ici si votre présence a été enregistrée à l’entrée.'}
              </p>
            </Card>
          )}
          {paid && r.relation === 'owner' && !r.eventOver && <AccommodationCard id={r.id} accessKey={key} />}
          {!paid ? (
            <Card title={r.transactions.length ? 'Relancer le paiement' : 'Payer mon inscription'} description={`Montant : ${money(r.amount)} — paiement sécurisé sur la passerelle (simulée pour la démonstration).`}>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">Moyen de paiement</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {PROVIDERS.map((p) => (
                    <label key={p.id} className={cx('flex cursor-pointer flex-col rounded-xl border-2 p-3 focus-within:ring-2 focus-within:ring-brand-600', provider === p.id ? 'border-brand-700 bg-brand-50' : 'border-line')}>
                      <input type="radio" name="provider" value={p.id} checked={provider === p.id} onChange={() => setProvider(p.id)} className="sr-only" />
                      <span className="font-semibold">{p.label}</span>
                      <span className="text-xs text-muted">{p.hint}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button className="mt-4 w-full sm:w-auto" onClick={pay} disabled={busy}>
                {r.transactions.length ? <RotateCcw className="size-4" aria-hidden /> : <CreditCard className="size-4" aria-hidden />}
                {busy ? 'Redirection…' : `Payer ${money(r.amount)}`}
              </Button>
            </Card>
          ) : null}

          <Card title="Historique des paiements">
            {r.transactions.length ? (
              <ul className="divide-y divide-line text-sm">
                {r.transactions.map((t) => (
                  <li key={t.reference} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="font-mono font-semibold">{t.reference}</span> · {t.providerLabel}
                      {t.cardLast4 && ` · •••• ${t.cardLast4}`}
                      <span className="block text-xs text-muted">
                        {date(t.createdAt, true)}
                        {t.failureReason && ` — ${t.failureReason}`}
                      </span>
                    </span>
                    <Badge tone={TX_STATUS[t.status].tone}>{TX_STATUS[t.status].label}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Aucun essai de paiement pour l’instant.</p>
            )}
          </Card>
        </div>
        <Card title="Suivi">
          <Timeline
            steps={[
              { label: 'Inscription enregistrée', state: 'done', at: date(r.createdAt, true) },
              { label: paid ? 'Paiement confirmé' : 'Paiement', state: paid ? 'done' : 'current', at: paid ? date(r.paidAt, true) : null },
              { label: 'Reçu électronique', state: paid ? 'done' : 'todo' },
              { label: 'Badge et accueil le jour J', state: r.checkedInAt ? 'done' : 'todo', at: r.checkedInAt ? date(r.checkedInAt, true) : null },
            ]}
          />
        </Card>
      </div>
    </div>
  )
}

export default function Page() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-5xl px-4 py-8">
        <Suspense>
          <RegistrationView />
        </Suspense>
      </main>
    </>
  )
}
