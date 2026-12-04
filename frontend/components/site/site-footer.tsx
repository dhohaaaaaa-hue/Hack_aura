import Link from 'next/link'
import { Mail, MapPin, Phone } from 'lucide-react'
import { UniversityLogo } from '@/components/brand/logo'
import { getMessages } from '@/lib/i18n-server'

export async function SiteFooter() {
  const { t } = await getMessages()
  const l = t.footer.links
  const columns = [
    {
      title: t.footer.platform,
      links: [
        { href: '/manifestations', label: l.events },
        { href: '/espace/manifestations/nouvelle', label: l.propose },
        { href: '/espace/soumissions/nouvelle', label: l.submit },
        { href: '/verification', label: l.verify },
      ],
    },
    { title: t.footer.university, links: [{ href: '#', label: l.rectorate }, { href: '#', label: l.faculties }, { href: '#', label: l.labs }, { href: '#', label: l.library }] },
    { title: t.footer.help, links: [{ href: '#', label: l.organizerGuide }, { href: '#', label: l.authorGuide }, { href: '#', label: l.faq }, { href: '#', label: l.legal }] },
  ]
  return (
    <footer className="border-t bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:px-6 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-5">
          <UniversityLogo height={72} />
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            {t.footer.about}
          </p>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            <li className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
              {t.footer.address}
            </li>
            <li className="flex items-center gap-2">
              <Phone className="size-4 shrink-0 text-primary" aria-hidden />
              <span dir="ltr">+213 (0) 38 87 24 36</span>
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
          <p>© {new Date().getFullYear()} {t.common.university}. {t.footer.rights}</p>
          <p className="flex items-center gap-2">
            <span className="flex h-2 w-6 overflow-hidden rounded-full" aria-hidden>
              <span className="w-1/2 bg-primary" />
              <span className="w-1/2 bg-background" />
            </span>
            {t.footer.republic}
          </p>
        </div>
      </div>
    </footer>
  )
}
