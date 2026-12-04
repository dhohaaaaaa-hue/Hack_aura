import { BedDouble } from 'lucide-react'
import { FutureModule } from '@/components/shared/future-module'

export default function AccommodationPage() {
  return (
    <FutureModule
      icon={BedDouble}
      title="Gestion de l’hébergement"
      description="Réservation des chambres pour les conférenciers invités et participants extérieurs."
      features={[
        'Catalogue des résidences universitaires et hôtels conventionnés d’Annaba',
        'Demande de réservation liée à l’inscription du participant',
        'Affectation des chambres par le comité d’organisation',
        'Suivi des prises en charge et état récapitulatif budgétaire',
      ]}
    />
  )
}
