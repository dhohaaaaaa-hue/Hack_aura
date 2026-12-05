/**
 * Photos propres à certaines manifestations, choisies côté site (sans modifier les données de l'API).
 * Clé : identifiant public (slug) de la manifestation. À défaut, l'image enregistrée est utilisée.
 */
const EVENT_COVERS: Record<string, string> = {
  'iacdd-2026': '/images/events/iacdd-2026.webp',
  'annaba-innovation-days-2026': '/images/events/annaba-innovation-days-2026.webp',
  'hackathon-technologie-dd-2026': '/images/events/hackathon-technologie-dd-2026.webp',
  'sem-rayonnements-2026': '/images/events/sem-rayonnements-2026.webp',
  'jsi-2026': '/images/events/jsi-2026.webp',
  'ciia-2027': '/images/events/ciia-2027.webp',
  'forum-energies-renouvelables-2026': '/images/events/forum-energies-renouvelables-2026.webp',
}

export function eventCover(event: { slug?: string; cover?: string }): string {
  return (event.slug && EVENT_COVERS[event.slug]) || event.cover || '/placeholder.svg'
}
