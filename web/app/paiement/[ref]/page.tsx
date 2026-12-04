'use client'

import { Lock, ShieldAlert } from 'lucide-react'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Alert, Button, Field, Spinner, inputClass } from '@/components/ui'
import { api, ApiError, errorText, money } from '@/lib/api'

interface GatewayTx {
  reference: string
  providerLabel: string
  amount: number
  merchant: string
  description: string
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED'
  failureReason: string | null
  returnUrl: string
  testCards: Array<{ number: string; outcome: string; label: string }>
}

/** Page de la passerelle de paiement SIMULÉE (aucun service bancaire réel n'est appelé). */
export default function GatewayPage() {
  const { ref } = useParams<{ ref: string }>()
  const router = useRouter()
  const [tx, setTx] = useState<GatewayTx | null>(null)
  const [card, setCard] = useState({ cardNumber: '', expiry: '12/30', cvv: '123', holder: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<GatewayTx>(`/gateway/transactions/${ref}`).then(setTx, (e) => setError(errorText(e)))
  }, [ref])

  const back = (status: string, url: string) => router.push(`${url}?paiement=${status === 'SUCCEEDED' ? 'ok' : status === 'PENDING' ? 'attente' : 'echec'}`)

  async function pay(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setErrors({})
    try {
      const out = await api<{ status: string; returnUrl: string }>(`/gateway/transactions/${ref}/pay`, { body: card })
      back(out.status, out.returnUrl)
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])))
      setError(errorText(err))
      setBusy(false)
    }
  }

  async function cancel() {
    setBusy(true)
    try {
      const out = await api<{ status: string; returnUrl: string }>(`/gateway/transactions/${ref}/cancel`, { method: 'POST' })
      back(out.status, out.returnUrl)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  const set = (k: keyof typeof card) => (e: React.ChangeEvent<HTMLInputElement>) => setCard((c) => ({ ...c, [k]: e.target.value }))

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-ink" role="note">
        <ShieldAlert className="me-1 inline size-4 align-[-3px]" aria-hidden /> Passerelle de démonstration — aucune transaction réelle. Ne saisissez jamais une vraie carte bancaire.
      </div>
      <main id="contenu" className="mx-auto max-w-md px-4 py-8">
        <div className="rounded-2xl bg-white p-6 shadow-lg">
          <p className="flex items-center gap-2 text-sm font-bold tracking-wide text-slate-700">
            <Lock className="size-4" aria-hidden /> PAIEMENT SÉCURISÉ · {tx?.providerLabel ?? '…'}
          </p>
          {!tx && !error && <Spinner />}
          {error && !tx && <Alert tone="error">{error}</Alert>}
          {tx && (
            <>
              <div className="mt-4 rounded-xl bg-slate-50 p-4">
                <p className="text-sm text-slate-600">{tx.merchant}</p>
                <p className="text-sm">{tx.description}</p>
                <p className="mt-2 text-3xl font-bold">{money(tx.amount)}</p>
                <p className="mt-1 font-mono text-xs text-slate-500">Transaction {tx.reference}</p>
              </div>
              {tx.status !== 'PENDING' ? (
                <div className="mt-4 flex flex-col gap-3">
                  <Alert tone={tx.status === 'SUCCEEDED' ? 'success' : 'error'}>{tx.status === 'SUCCEEDED' ? 'Cette transaction est déjà payée.' : `Transaction terminée : ${tx.failureReason ?? 'échec'}.`}</Alert>
                  <Button onClick={() => back(tx.status, tx.returnUrl)}>Retour à mon inscription</Button>
                </div>
              ) : (
                <form onSubmit={pay} className="mt-5 flex flex-col gap-4" noValidate>
                  <Field label="Numéro de carte" htmlFor="cardNumber" error={errors.cardNumber}>
                    <input id="cardNumber" dir="ltr" inputMode="numeric" autoComplete="off" className={`${inputClass} font-mono`} value={card.cardNumber} onChange={set('cardNumber')} placeholder="4242 4242 4242 4242" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Expiration (MM/AA)" htmlFor="expiry" error={errors.expiry}>
                      <input id="expiry" dir="ltr" autoComplete="off" className={inputClass} value={card.expiry} onChange={set('expiry')} />
                    </Field>
                    <Field label="CVV" htmlFor="cvv" error={errors.cvv}>
                      <input id="cvv" dir="ltr" inputMode="numeric" autoComplete="off" className={inputClass} value={card.cvv} onChange={set('cvv')} />
                    </Field>
                  </div>
                  <Field label="Titulaire de la carte" htmlFor="holder" error={errors.holder}>
                    <input id="holder" autoComplete="off" className={inputClass} value={card.holder} onChange={set('holder')} />
                  </Field>
                  {error && <Alert tone="error">{error}</Alert>}
                  <Button type="submit" disabled={busy} className="w-full">
                    {busy ? 'Traitement…' : `Payer ${money(tx.amount)}`}
                  </Button>
                  <button type="button" onClick={cancel} disabled={busy} className="text-sm font-semibold text-slate-600 underline">
                    Annuler et revenir
                  </button>
                </form>
              )}
              <section aria-labelledby="cartes" className="mt-6 border-t border-slate-200 pt-4">
                <h2 id="cartes" className="text-sm font-bold">
                  Cartes de test
                </h2>
                <ul className="mt-2 flex flex-col gap-2">
                  {tx.testCards.map((c) => (
                    <li key={c.number}>
                      <button type="button" onClick={() => setCard((x) => ({ ...x, cardNumber: c.number, holder: x.holder || 'Participant Démo' }))} className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-start text-sm hover:bg-slate-50">
                        <span className="font-mono">{c.number}</span>
                        <span className="text-xs text-slate-600">{c.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">Simulation SATIM / CIB / Edahabia — seuls les 4 derniers chiffres sont transmis à l’université.</p>
      </main>
    </div>
  )
}
