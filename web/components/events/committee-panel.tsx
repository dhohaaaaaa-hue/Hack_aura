'use client'

import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Alert, Badge, Button, Card, Field, inputClass } from '@/components/ui'
import { api, errorText } from '@/lib/api'
import type { EventDto } from '@/lib/events'

export function CommitteePanel({ ev, onChange }: { ev: EventDto; onChange: (e: EventDto) => void }) {
  const manage = !!ev.permissions?.manage
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'EVALUATOR' | 'PRESIDENT'>('EVALUATOR')
  const [unknown, setUnknown] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [institution, setInstitution] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [invite, setInvite] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInvite(null)
    try {
      const res = await api<EventDto & { invitationUrl?: string }>(`/events/${ev.id}/committee`, { body: { email, role, ...(unknown ? { firstName, lastName, institution } : {}) } })
      onChange(res)
      setInvite(res.invitationUrl ?? null)
      setEmail('')
      setUnknown(false)
      setFirstName('')
      setLastName('')
      setInstitution('')
    } catch (err) {
      const msg = errorText(err)
      if (msg.startsWith('Personne inconnue')) setUnknown(true)
      setError(msg)
    } finally {
      setBusy(false)
    }
  }

  async function remove(memberId: string) {
    try {
      onChange(await api<EventDto>(`/events/${ev.id}/committee/${memberId}`, { method: 'DELETE' }))
    } catch (err) {
      setError(errorText(err))
    }
  }

  const external = ev.committee.filter((m) => m.isExternal).length
  return (
    <Card title="Comité scientifique" description={`${ev.committee.length} membre(s), dont ${external} externe(s).`}>
      <ul className="divide-y divide-line">
        {ev.committee.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div>
              <p className="font-medium">{m.name}</p>
              <p className="text-xs text-muted">{m.institution}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={m.role === 'PRESIDENT' ? 'violet' : 'blue'}>{m.role === 'PRESIDENT' ? 'Président(e)' : 'Évaluateur'}</Badge>
              <Badge tone={m.isExternal ? 'amber' : 'gray'}>{m.isExternal ? 'Externe' : 'Interne'}</Badge>
              {m.invitationPending && <Badge tone="red">Invitation en attente</Badge>}
              {manage && (
                <button type="button" onClick={() => remove(m.id)} className="rounded-md p-1.5 text-muted hover:bg-red-50 hover:text-red-700" aria-label={`Retirer ${m.name}`}>
                  <Trash2 className="size-4" />
                </button>
              )}
            </div>
          </li>
        ))}
        {!ev.committee.length && <li className="py-3 text-sm text-muted">Aucun membre pour l’instant.</li>}
      </ul>
      {manage && (
        <form onSubmit={add} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[1fr_180px_auto] sm:items-end">
          {error && (
            <div className="sm:col-span-3">
              <Alert tone={unknown ? 'info' : 'error'}>{error}</Alert>
            </div>
          )}
          {invite && (
            <div className="sm:col-span-3">
              <Alert tone="success">
                Invitation envoyée. Lien d’activation : <code className="break-all">{invite}</code>
              </Alert>
            </div>
          )}
          <Field label="E-mail du membre" htmlFor="m-email">
            <input id="m-email" type="email" required className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Rôle" htmlFor="m-role">
            <select id="m-role" className={inputClass} value={role} onChange={(e) => setRole(e.target.value as 'EVALUATOR' | 'PRESIDENT')}>
              <option value="EVALUATOR">Évaluateur</option>
              <option value="PRESIDENT">Président(e)</option>
            </select>
          </Field>
          {unknown && (
            <>
              <Field label="Prénom" htmlFor="m-first">
                <input id="m-first" required className={inputClass} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              </Field>
              <Field label="Nom" htmlFor="m-last">
                <input id="m-last" required className={inputClass} value={lastName} onChange={(e) => setLastName(e.target.value)} />
              </Field>
              <Field label="Établissement" htmlFor="m-inst">
                <input id="m-inst" required className={inputClass} value={institution} onChange={(e) => setInstitution(e.target.value)} />
              </Field>
            </>
          )}
          <Button type="submit" disabled={busy} className="sm:col-start-3">
            {unknown ? 'Inviter' : 'Ajouter'}
          </Button>
        </form>
      )}
    </Card>
  )
}
