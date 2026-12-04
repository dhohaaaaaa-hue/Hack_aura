'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { FileCheck2, FileUp, Plus, Send, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { DemoNotice } from '@/components/shared/page-blocks'
import { SimpleSelect } from '@/components/shared/simple-select'
import { TagInput } from '@/components/shared/tag-input'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { errorMessage } from '@/lib/api'
import { formatDate } from '@/lib/labels'
import { useApp } from '@/lib/store'
import type { PaperAuthor } from '@/lib/types'

const MAX_ABSTRACT = 1500
const MAX_SIZE = 10 * 1024 * 1024

export function PaperSubmitForm() {
  const router = useRouter()
  const params = useSearchParams()
  const { events, user, submitPaper } = useApp()
  const open = events.filter((e) => e.status === 'validee' && e.cfp?.isOpen)
  const requested = params.get('event')
  const [chosen, setChosen] = useState('')
  // L'identifiant ou le slug transmis par la page publique est retenu dès que la liste est chargée.
  const eventId = chosen || open.find((e) => e.id === requested || e.slug === requested)?.id || ''
  const setEventId = setChosen
  const [anonymous, setAnonymous] = useState(false)
  const [track, setTrack] = useState('')
  const [title, setTitle] = useState('')
  const [abstract, setAbstract] = useState('')
  const [keywords, setKeywords] = useState<string[]>([])
  const [authors, setAuthors] = useState<PaperAuthor[]>([
    { name: user?.name ?? '', affiliation: user?.affiliation ?? '', email: user?.email ?? '' },
  ])
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const selected = open.find((e) => e.id === eventId)
  const maxMb = selected?.cfp?.maxFileSizeMb ?? 10

  function updateAuthor(i: number, k: keyof PaperAuthor, v: string) {
    setAuthors((a) => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    const err: Record<string, string> = {}
    if (!eventId) err.event = 'Choisissez la manifestation.'
    if (!track) err.track = 'Choisissez une thématique.'
    if (title.trim().length < 10) err.title = 'Le titre doit contenir au moins 10 caractères.'
    if (abstract.trim().length < 100) err.abstract = 'Le résumé doit contenir au moins 100 caractères.'
    if (keywords.length < 3 || keywords.length > 8) err.keywords = 'Indiquez entre 3 et 8 mots-clés.'
    authors.forEach((a, i) => {
      if (!a.name.trim() || !a.affiliation.trim() || !/^\S+@\S+\.\S+$/.test(a.email)) err[`author-${i}`] = 'Nom, affiliation et e-mail valides requis.'
    })
    if (!file) err.file = 'Joignez le manuscrit au format PDF.'
    else if (file.size > maxMb * 1024 * 1024) err.file = `Le fichier dépasse ${maxMb} Mo.`
    if (!anonymous) err.anonymous = 'Confirmez que le manuscrit est anonymisé.'
    setErrors(err)
    if (Object.keys(err).length) {
      toast.error('Le formulaire contient des erreurs.')
      return
    }
    setLoading(true)
    const data = new FormData()
    data.append('file', file!)
    data.append('title', title.trim())
    data.append('abstract', abstract.trim())
    data.append('keywords', JSON.stringify(keywords))
    data.append('authors', JSON.stringify(authors.map((a, i) => ({ ...a, isCorresponding: i === 0 }))))
    data.append('themeId', track)
    data.append('anonymityConfirmed', 'true')
    try {
      const paper = await submitPaper(eventId, data)
      toast.success('Communication soumise', { description: `Référence ${paper.code}. Un accusé de réception vous a été envoyé.` })
      router.push(`/espace/soumissions/${paper.id}`)
    } catch (err) {
      toast.error('Soumission refusée', { description: errorMessage(err) })
      setLoading(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-6 rounded-xl border bg-card p-5 shadow-xs md:p-8">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="event">Manifestation</Label>
            <SimpleSelect id="event" value={eventId} onChange={(v) => { setEventId(v); setTrack('') }} invalid={!!errors.event} options={open.map((e) => ({ value: e.id, label: e.title }))} />
            {errors.event && <p className="text-xs text-destructive">{errors.event}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="track">Thématique</Label>
            <SimpleSelect id="track" value={track} onChange={setTrack} invalid={!!errors.track} placeholder={selected ? 'Sélectionner…' : 'Choisissez d’abord la manifestation'} options={(selected?.themeOptions ?? []).map((t) => ({ value: t.id, label: t.name }))} />
            {errors.track && <p className="text-xs text-destructive">{errors.track}</p>}
          </div>
          <div className="flex flex-col gap-2 md:col-span-2">
            <Label htmlFor="title">Titre de la communication</Label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={!!errors.title} className="h-10" />
            {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
          </div>
          <div className="flex flex-col gap-2 md:col-span-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="abstract">Résumé</Label>
              <span className={`text-xs tabular-nums ${abstract.length > MAX_ABSTRACT ? 'text-destructive' : 'text-muted-foreground'}`}>
                {abstract.length} / {MAX_ABSTRACT}
              </span>
            </div>
            <Textarea id="abstract" rows={6} maxLength={MAX_ABSTRACT} value={abstract} onChange={(e) => setAbstract(e.target.value)} aria-invalid={!!errors.abstract} />
            {errors.abstract && <p className="text-xs text-destructive">{errors.abstract}</p>}
          </div>
          <div className="flex flex-col gap-2 md:col-span-2">
            <Label htmlFor="keywords">Mots-clés</Label>
            <TagInput id="keywords" value={keywords} onChange={setKeywords} invalid={!!errors.keywords} placeholder="Saisissez un mot-clé puis Entrée" />
            {errors.keywords ? <p className="text-xs text-destructive">{errors.keywords}</p> : <p className="text-xs text-muted-foreground">3 à 6 mots-clés.</p>}
          </div>
        </div>

        <fieldset className="flex flex-col gap-4 border-t pt-6">
          <div className="flex items-center justify-between">
            <legend className="font-heading font-semibold">Auteurs et affiliations</legend>
            <Button type="button" variant="outline" className="h-9 px-3" onClick={() => setAuthors((a) => [...a, { name: '', affiliation: '', email: '' }])} disabled={authors.length >= 8}>
              <Plus aria-hidden />
              Ajouter un co-auteur
            </Button>
          </div>
          {authors.map((a, i) => (
            <div key={i} className="flex flex-col gap-3 rounded-lg border bg-surface p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">{i === 0 ? 'Auteur correspondant' : `Co-auteur ${i}`}</span>
                {i > 0 && (
                  <button type="button" onClick={() => setAuthors((x) => x.filter((_, j) => j !== i))} className="rounded p-1 text-muted-foreground hover:bg-background hover:text-destructive" aria-label={`Retirer le co-auteur ${i}`}>
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <Input aria-label="Nom complet" placeholder="Nom complet" value={a.name} onChange={(e) => updateAuthor(i, 'name', e.target.value)} className="h-10 bg-background" />
                <Input aria-label="Affiliation" placeholder="Affiliation" value={a.affiliation} onChange={(e) => updateAuthor(i, 'affiliation', e.target.value)} className="h-10 bg-background" />
                <Input aria-label="E-mail" type="email" placeholder="E-mail" value={a.email} onChange={(e) => updateAuthor(i, 'email', e.target.value)} className="h-10 bg-background" />
              </div>
              {errors[`author-${i}`] && <p className="text-xs text-destructive">{errors[`author-${i}`]}</p>}
            </div>
          ))}
        </fieldset>

        <div className="flex flex-col gap-2 border-t pt-6">
          <Label htmlFor="file">Manuscrit (PDF)</Label>
          <label htmlFor="file" className={`flex cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed p-5 transition-colors hover:border-primary ${errors.file ? 'border-destructive' : ''}`}>
            {file ? <FileCheck2 className="size-8 text-primary" aria-hidden /> : <FileUp className="size-8 text-muted-foreground" aria-hidden />}
            <span className="flex flex-col">
              <span className="text-sm font-medium">{file ? file.name : 'Sélectionner le fichier PDF'}</span>
              <span className="text-xs text-muted-foreground">{file ? `${(file.size / 1024 / 1024).toFixed(2)} Mo` : `Version anonymisée, ${maxMb} Mo maximum`}</span>
            </span>
            <input
              id="file"
              type="file"
              accept="application/pdf"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (!f) return
                if (f.type !== 'application/pdf') return setErrors((x) => ({ ...x, file: 'Seuls les fichiers PDF sont acceptés.' }))
                if (f.size > Math.min(MAX_SIZE, maxMb * 1024 * 1024)) return setErrors((x) => ({ ...x, file: `Le fichier dépasse ${maxMb} Mo.` }))
                setErrors((x) => {
                  const rest = { ...x }
                  delete rest.file
                  return rest
                })
                setFile(f)
              }}
            />
          </label>
          {errors.file && <p className="text-xs text-destructive">{errors.file}</p>}
          <label className="mt-2 flex items-start gap-2 text-sm text-muted-foreground">
            <Checkbox checked={anonymous} onCheckedChange={(v) => setAnonymous(!!v)} aria-invalid={!!errors.anonymous} className="mt-0.5" />
            <span>Je certifie que le manuscrit ne contient ni nom d’auteur, ni affiliation, ni remerciement permettant de nous identifier.</span>
          </label>
          {errors.anonymous && <p className="text-xs text-destructive">{errors.anonymous}</p>}
        </div>

        <div className="flex justify-end border-t pt-5">
          <Button type="submit" disabled={loading} className="h-10 px-5">
            <Send aria-hidden />
            {loading ? 'Envoi en cours…' : 'Soumettre la communication'}
          </Button>
        </div>
      </div>

      <aside className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
          <h2 className="font-semibold">Consignes aux auteurs</h2>
          <ul className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
            <li>Le manuscrit doit être <strong className="text-foreground">anonymisé</strong> : évaluation en double aveugle.</li>
            {selected?.cfp?.instructions ? <li>{selected.cfp.instructions}</li> : <li>Format IEEE, 6 à 8 pages, en français ou en anglais.</li>}
            <li>
              Chaque communication est évaluée par {selected?.cfp?.reviewersPerSubmission ?? 2} membres du comité scientifique, sans conflit d’intérêts avec les auteurs.
            </li>
            {selected?.cfp?.deadline && <li>Date limite : <strong className="text-foreground">{formatDate(selected.cfp.deadline)}</strong>.</li>}
          </ul>
        </div>
        {open.length === 0 && <DemoNotice label="Info">Aucun appel à communications n’est ouvert actuellement.</DemoNotice>}
        <DemoNotice label="Info">Les métadonnées du PDF (auteur, sujet, mots-clés, XMP) sont effacées par le serveur avant transmission aux évaluateurs.</DemoNotice>
      </aside>
    </form>
  )
}
