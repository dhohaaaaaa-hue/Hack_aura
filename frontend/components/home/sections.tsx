import Link from 'next/link'
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  FlaskConical,
  GraduationCap,
  Mic2,
  Presentation,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react'
import { announcements, laboratories, platformStats } from '@/lib/mock-data'
import { formatDate } from '@/lib/labels'

function SectionHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="flex max-w-2xl flex-col gap-2">
        <p className="text-sm font-semibold text-brand-red">{eyebrow}</p>
        <h2 className="text-3xl font-bold text-balance text-foreground md:text-4xl">{title}</h2>
        {description && <p className="leading-relaxed text-pretty text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatsBand() {
  const stats = [
    { label: 'Manifestations organisées', value: platformStats.manifestations },
    { label: 'Participants accueillis', value: platformStats.participants },
    { label: 'Communications scientifiques', value: platformStats.communications },
    { label: 'Laboratoires partenaires', value: platformStats.laboratoires },
  ]
  return (
    <section aria-label="Chiffres clés" className="bg-navy text-navy-foreground">
      <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-y-8 px-4 py-12 md:grid-cols-4 md:px-6">
        {stats.map((s, i) => (
          <div key={s.label} className={i > 0 ? 'flex flex-col gap-1 md:border-l md:border-navy-foreground/15 md:pl-8' : 'flex flex-col gap-1'}>
            <dt className="order-2 text-sm text-navy-foreground/70">{s.label}</dt>
            <dd className="order-1 font-heading text-3xl font-bold tabular-nums md:text-4xl">
              {new Intl.NumberFormat('fr-DZ').format(s.value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const categories = [
  { icon: Presentation, title: 'Conférences', text: 'Rencontres nationales et internationales avec actes et comités de lecture.', count: 38 },
  { icon: Mic2, title: 'Séminaires', text: 'Échanges thématiques autour des axes de recherche des laboratoires.', count: 27 },
  { icon: Wrench, title: 'Workshops', text: 'Ateliers pratiques et formations méthodologiques encadrées.', count: 21 },
  { icon: BookOpenCheck, title: 'Journées d’étude', text: 'Présentation des travaux de doctorants et projets PRFU.', count: 24 },
  { icon: GraduationCap, title: 'Symposiums', text: 'Rencontres disciplinaires de haut niveau à l’échelle maghrébine.', count: 9 },
  { icon: Trophy, title: 'Compétitions scientifiques', text: 'Hackathons, olympiades et concours d’innovation étudiante.', count: 9 },
]

export function Categories() {
  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-20 md:px-6">
      <SectionHeading
        eyebrow="Catégories"
        title="Tous les formats de la vie scientifique"
        description="Chaque type de manifestation dispose de son propre parcours de validation et de ses outils dédiés."
      />
      <ul className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c) => (
          <li key={c.title} className="flex flex-col gap-4 bg-card p-6 transition-colors hover:bg-surface">
            <div className="flex items-center justify-between">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <c.icon className="size-5" aria-hidden />
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">{c.count} réalisées</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <h3 className="font-semibold text-foreground">{c.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{c.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

const steps = [
  { title: 'Proposition', text: 'L’organisateur dépose le dossier : thématiques, comité, budget prévisionnel et pièces justificatives.' },
  { title: 'Validation N2 puis N3', text: 'Le Doyen puis le Rectorat examinent la demande, la valident, la refusent ou demandent des corrections.' },
  { title: 'Appel à communications', text: 'Les auteurs soumettent leurs articles, évalués en double aveugle par le comité scientifique.' },
  { title: 'Inscription et accueil', text: 'Les participants s’inscrivent, règlent leurs frais et reçoivent badge QR puis attestation vérifiable.' },
]

export function HowItWorks() {
  return (
    <section id="fonctionnement" className="scroll-mt-28 border-y bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 py-20 md:px-6">
        <SectionHeading eyebrow="Fonctionnement" title="Un circuit unique, de la proposition à l’attestation" />
        <ol className="grid gap-8 md:grid-cols-2 lg:grid-cols-4 lg:gap-6">
          {steps.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-sm font-bold text-primary-foreground">
                  {i + 1}
                </span>
                {i < steps.length - 1 && <span className="hidden h-px flex-1 bg-primary/30 lg:block" aria-hidden />}
              </div>
              <h3 className="text-lg font-semibold text-foreground">{s.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export function Laboratories() {
  return (
    <section id="laboratoires" className="mx-auto flex max-w-7xl scroll-mt-28 flex-col gap-10 px-4 py-20 md:px-6">
      <SectionHeading
        eyebrow="Laboratoires et comités"
        title="Les équipes qui portent nos manifestations"
        description="Les laboratoires agréés de l’université pilotent les comités scientifiques et d’organisation."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {laboratories.map((l) => (
          <article key={l.acronym} className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs">
            <div className="flex items-start gap-4">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-lg border bg-surface font-heading text-sm font-bold text-navy">
                {l.acronym.slice(0, 4)}
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="text-sm leading-snug font-semibold text-foreground">{l.name}</h3>
                <p className="text-xs text-muted-foreground">{l.faculty}</p>
              </div>
            </div>
            <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <FlaskConical className="size-3.5 text-primary" aria-hidden />
                {l.domain}
              </span>
              <span className="flex items-center gap-1.5">
                <Users className="size-3.5" aria-hidden />
                {l.members} chercheurs
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export function Announcements() {
  return (
    <section className="border-t bg-surface">
      <div className="mx-auto flex max-w-7xl flex-col gap-10 px-4 py-20 md:px-6">
        <SectionHeading eyebrow="Actualités" title="Dernières annonces" />
        <ul className="grid gap-4 md:grid-cols-2">
          {announcements.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 rounded-xl border bg-card p-6 shadow-xs">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">{a.tag}</span>
                <time dateTime={a.date} className="text-muted-foreground">
                  {formatDate(a.date)}
                </time>
              </div>
              <h3 className="font-semibold text-balance text-foreground">{a.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{a.excerpt}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export function CallToAction() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-20 md:px-6">
      <div className="flex flex-col items-start gap-6 rounded-2xl bg-primary p-8 text-primary-foreground md:flex-row md:items-center md:justify-between md:p-12">
        <div className="flex max-w-xl flex-col gap-3">
          <Award className="size-8" aria-hidden />
          <h2 className="text-2xl font-bold text-balance md:text-3xl">Vous organisez une manifestation scientifique&nbsp;?</h2>
          <p className="leading-relaxed text-primary-foreground/85">
            Déposez votre proposition en ligne et suivez sa validation par le Décanat et le Rectorat en temps réel.
          </p>
        </div>
        <Link
          href="/espace/manifestations/nouvelle"
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-background px-5 text-sm font-semibold text-primary transition-colors hover:bg-surface"
        >
          Soumettre une proposition
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  )
}

export { SectionHeading }
