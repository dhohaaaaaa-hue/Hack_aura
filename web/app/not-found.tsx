import Link from 'next/link'
import { SiteHeader } from '@/components/site-header'

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold">Page introuvable</h1>
        <p className="mt-2 text-muted">Cet événement n’existe pas ou n’est pas encore publié (la publication suit la validation du rectorat).</p>
        <Link href="/" className="mt-6 inline-block font-semibold text-brand-700 underline">
          Retour aux événements
        </Link>
      </main>
    </>
  )
}
