import Link from 'next/link'
import { Mail, MapPin, Phone } from 'lucide-react'
import { UniversityLogo } from '@/components/brand/logo'

const columns = [
  {
    title: 'Plateforme',
    links: [
      { href: '/manifestations', label: 'Manifestations' },
      { href: '/espace/manifestations/nouvelle', label: 'Proposer une manifestation' },
      { href: '/espace/soumissions/nouvelle', label: 'Soumettre une communication' },
      { href: '/verification', label: 'Vérifier une attestation' },
    ],
  },
  {
    title: 'Université',
    links: [
      { href: '#', label: 'Rectorat' },
      { href: '#', label: 'Facultés et instituts' },
      { href: '#', label: 'Laboratoires de recherche' },
      { href: '#', label: 'Bibliothèque centrale' },
    ],
  },
  {
    title: 'Aide',
    links: [
      { href: '#', label: 'Guide de l’organisateur' },
      { href: '#', label: 'Guide de l’auteur' },
      { href: '#', label: 'Foire aux questions' },
      { href: '#', label: 'Mentions légales' },
    ],
  },
]

export function SiteFooter() {
  return (
    <footer className="border-t bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:px-6 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-5">
          <UniversityLogo height={72} />
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            Plateforme officielle de gestion des manifestations scientifiques de l’Université Badji Mokhtar – Annaba.
          </p>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            <li className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              BP 12, Annaba 23000, Algérie
            </li>
            <li className="flex items-center gap-2">
              <Phone className="size-4 shrink-0 text-primary" aria-hidden />
              +213 (0) 38 87 24 36
            </li>
            <li className="flex items-center gap-2">
              <Mail className="size-4 shrink-0 text-primary" aria-hidden />
              manifestations@univ-annaba.dz
            </li>
          </ul>
        </div>
        {columns.map((c) => (
          <div key={c.title} className="flex flex-col gap-4">
            <h2 className="text-sm font-semibold text-foreground">{c.title}</h2>
            <ul className="flex flex-col gap-2.5">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="text-sm text-muted-foreground transition-colors hover:text-primary">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground md:flex-row md:px-6">
          <p>© {new Date().getFullYear()} Université Badji Mokhtar – Annaba. Tous droits réservés.</p>
          <p className="flex items-center gap-2">
            <span className="flex h-2 w-6 overflow-hidden rounded-full" aria-hidden>
              <span className="w-1/2 bg-primary" />
              <span className="w-1/2 bg-background" />
            </span>
            République Algérienne Démocratique et Populaire
          </p>
        </div>
      </div>
    </footer>
  )
}
