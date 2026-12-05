import Image from 'next/image'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { UniversityLogo } from '@/components/brand/logo'

export function AuthShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.05fr]">
      <main className="flex min-w-0 flex-col px-6 py-8 md:px-12">
        <Link href="/" className="flex w-fit items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Retour à l’accueil
        </Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 py-10">
          <div className="flex flex-col items-start gap-5">
            <UniversityLogo height={84} priority />
            <div className="flex flex-col gap-1">
              <p className="text-xs font-semibold text-primary">Plateforme de Gestion des Manifestations Scientifiques</p>
              <h1 className="text-2xl font-bold text-foreground md:text-3xl">{title}</h1>
              <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
            </div>
          </div>
          {children}
        </div>
        <p className="text-center text-xs text-muted-foreground">© Université Badji Mokhtar – Annaba</p>
      </main>
      <aside className="relative hidden overflow-hidden bg-navy lg:block" aria-hidden>
        <Image src="/images/connexion-campus.png" alt="" fill priority sizes="50vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-12 text-navy-foreground">
          <span className="flex h-1.5 w-12 overflow-hidden rounded-full">
            <span className="w-1/2 bg-primary" />
            <span className="w-1/2 bg-brand-red" />
          </span>
          <p className="max-w-lg font-heading text-3xl leading-tight font-bold text-balance">
            « Le savoir se construit dans l’échange. Chaque manifestation en est une étape. »
          </p>
          <p className="text-sm text-navy-foreground/75">Campus Sidi Amar · Université Badji Mokhtar – Annaba</p>
        </div>
      </aside>
    </div>
  )
}
