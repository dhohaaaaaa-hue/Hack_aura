import { SiteHeader } from '@/components/site-header'
import { ButtonLink } from '@/components/ui'

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-3xl font-bold text-brand-800">Manifestations scientifiques</h1>
        <p className="mt-2 max-w-2xl text-muted">Conférences, journées d’étude, workshops et séminaires de l’université.</p>
        <ButtonLink href="/espace" className="mt-6">
          Accéder à mon espace
        </ButtonLink>
      </main>
    </>
  )
}
