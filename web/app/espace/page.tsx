'use client'

import { Badge, Card, PageTitle } from '@/components/ui'
import { useSession } from '@/lib/session'

const ACCESS_LABEL = { full: 'Accès complet', partial: 'Lecture / partiel', none: 'Aucun accès' } as const
const ACCESS_TONE = { full: 'green', partial: 'amber', none: 'gray' } as const

export default function EspaceHome() {
  const { me } = useSession()
  if (!me) return null
  return (
    <>
      <PageTitle title={`Bonjour ${me.firstName}`} subtitle={`${me.profileLabel} · ${me.institution}`} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Mes droits (matrice RBAC du cahier des charges)">
          <dl className="grid gap-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt>Création et gestion des événements</dt>
              <dd>
                <Badge tone={ACCESS_TONE[me.permissions.events]}>{ACCESS_LABEL[me.permissions.events]}</Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt>Inscriptions et paiements</dt>
              <dd>
                <Badge tone={ACCESS_TONE[me.permissions.registrations]}>{ACCESS_LABEL[me.permissions.registrations]}</Badge>
              </dd>
            </div>
          </dl>
        </Card>
        <Card title="Rattachement">
          <dl className="grid gap-2 text-sm">
            {[
              ['Établissement', me.institution],
              ['Faculté', me.faculty],
              ['Département', me.department],
              ['Laboratoire', me.laboratory],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-medium">{v ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Rôles par événement" description="Président, évaluateur ou auteur : attribués événement par événement.">
          {me.eventRoles.length ? (
            <ul className="flex flex-wrap gap-2">
              {me.eventRoles.map((r, i) => (
                <li key={i}>
                  <Badge tone="violet">{r.role === 'PRESIDENT' ? 'Président du comité' : r.role === 'EVALUATOR' ? 'Évaluateur' : 'Auteur'}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Aucun rôle d’événement pour l’instant.</p>
          )}
        </Card>
      </div>
    </>
  )
}
