import { Library } from 'lucide-react'
import { FutureModule } from '@/components/shared/future-module'

export default function ArchivesPage() {
  return (
    <FutureModule
      icon={Library}
      title="Actes et archives scientifiques"
      description="Publication des actes des manifestations et archivage des communications acceptées."
      features={[
        'Génération des actes (ISBN) à partir des communications acceptées',
        'Archive consultable par manifestation, année et thématique',
        'Attribution d’identifiants DOI et export BibTeX',
        'Statistiques de consultation et de téléchargement',
      ]}
    />
  )
}
