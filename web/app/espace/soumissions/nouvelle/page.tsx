'use client'

import { Plus, Trash2 } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { Alert, Button, Card, Field, inputClass, PageTitle, Spinner } from '@/components/ui'
import { api, ApiError, date, errorText } from '@/lib/api'
import type { PublicEvent } from '@/lib/public'
import { useSession } from '@/lib/session'

interface Author {
  fullName: string
  email: string
  affiliation: string
}

function NewSubmission() {
  const slug = useSearchParams().get('evenement') ?? ''
  const router = useRouter()
  const { me } = useSession()
  const [ev, setEv] = useState<PublicEvent | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [themeId, setThemeId] = useState('')
  const [title, setTitle] = useState('')
  const [abstract, setAbstract] = useState('')
  const [keywords, setKeywords] = useState('')
  const [authors, setAuthors] = useState<Author[]>([{ fullName: me ? `${me.firstName} ${me.lastName}` : '', email: me?.email ?? '', affiliation: me?.institution ?? '' }])
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!slug) return
    api<PublicEvent>(`/public/events/${slug}`).then(setEv, (e) => setLoadError(errorText(e)))
  }, [slug])

  if (!slug) return <Alert tone="error">Choisissez un événement depuis sa page publique ou depuis « Mes soumissions ».</Alert>
  if (loadError) return <Alert tone="error">{loadError}</Alert>
  if (!ev) return <Spinner />
  if (!ev.cfp.open) return <Alert tone="error">L’appel à communications de cet événement est fermé (date limite dépassée).</Alert>

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const kw = keywords.split(/[,;]/).map((k) => k.trim()).filter(Boolean)
    if (!themeId) return setError('Choisissez un thème.')
    if (kw.length < 3) return setError('Indiquez au moins 3 mots-clés, séparés par des virgules.')
    if (!file) return setError('Joignez le manuscrit en PDF.')
    const form = new FormData()
    form.set('themeId', themeId)
    form.set('title', title)
    form.set('abstract', abstract)
    form.set('keywords', JSON.stringify(kw))
    form.set('authors', JSON.stringify(authors))
    form.set('file', file)
    setBusy(true)
    try {
      const res = await api<{ id: string }>(`/events/${ev!.id}/submissions`, { form })
      router.push(`/espace/soumissions/${res.id}?recu=1`)
    } catch (err) {
      setError(err instanceof ApiError && err.details?.length ? err.details.map((d) => d.message).join(' ') : errorText(err))
      setBusy(false)
    }
  }

  return (
    <>
      <PageTitle title="Soumettre une communication" subtitle={`${ev.title} — date limite : ${date(ev.importantDates.submissionDeadline, true)}`} />
      <form onSubmit={submit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Alert>
          Évaluation en double aveugle : retirez vos noms et affiliations du PDF. Les métadonnées du fichier sont supprimées automatiquement avant transmission aux évaluateurs.
        </Alert>
        <Card title="Communication">
          <div className="grid gap-4">
            <Field label="Thème" htmlFor="theme">
              <select id="theme" required className={inputClass} value={themeId} onChange={(e) => setThemeId(e.target.value)}>
                <option value="">— Choisir —</option>
                {ev.themes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Titre" htmlFor="title">
              <input id="title" required minLength={10} className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label={`Résumé (${abstract.length} caractères, 100 minimum)`} htmlFor="abstract">
              <textarea id="abstract" required rows={6} className={inputClass} value={abstract} onChange={(e) => setAbstract(e.target.value)} />
            </Field>
            <Field label="Mots-clés (séparés par des virgules, 3 à 8)" htmlFor="keywords">
              <input id="keywords" required className={inputClass} value={keywords} onChange={(e) => setKeywords(e.target.value)} />
            </Field>
            <Field label={`Manuscrit complet (PDF, 15 Mo max) — ${ev.cfp.format}`} htmlFor="file">
              <input id="file" type="file" accept="application/pdf,.pdf" required className={inputClass} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
          </div>
        </Card>
        <Card title="Auteurs et affiliations" description="Utilisés pour la gestion des conflits d’intérêts ; jamais communiqués aux évaluateurs.">
          <ul className="grid gap-3">
            {authors.map((a, i) => (
              <li key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
                {(['fullName', 'email', 'affiliation'] as const).map((k) => (
                  <input
                    key={k}
                    required
                    aria-label={`${k === 'fullName' ? 'Nom complet' : k === 'email' ? 'E-mail' : 'Affiliation'} de l’auteur ${i + 1}`}
                    placeholder={k === 'fullName' ? 'Nom complet' : k === 'email' ? 'E-mail' : 'Établissement / laboratoire'}
                    type={k === 'email' ? 'email' : 'text'}
                    className={inputClass}
                    value={a[k]}
                    onChange={(e) => setAuthors(authors.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                  />
                ))}
                <button type="button" disabled={authors.length === 1} className="rounded-md p-2 text-muted hover:text-red-700 disabled:opacity-30" aria-label={`Retirer l’auteur ${i + 1}`} onClick={() => setAuthors(authors.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="ghost" className="mt-2" onClick={() => setAuthors([...authors, { fullName: '', email: '', affiliation: '' }])}>
            <Plus className="size-4" aria-hidden /> Ajouter un co-auteur
          </Button>
        </Card>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {busy ? 'Envoi…' : 'Soumettre'}
          </Button>
        </div>
      </form>
    </>
  )
}

export default function NewSubmissionPage() {
  return (
    <Suspense>
      <NewSubmission />
    </Suspense>
  )
}
