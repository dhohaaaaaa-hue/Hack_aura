// Grille de notation pondérée (CO-05). Chaque critère est noté sur 20.
export const CRITERIA = [
  { key: 'originality', label: 'Originalité', weight: 0.3 },
  { key: 'rigor', label: 'Rigueur scientifique', weight: 0.3 },
  { key: 'relevance', label: 'Pertinence au thème', weight: 0.2 },
  { key: 'clarity', label: 'Clarté de la rédaction', weight: 0.2 },
];

export function validateScores(scores) {
  if (!scores || typeof scores !== 'object') return 'Notes manquantes';
  for (const c of CRITERIA) {
    const v = scores[c.key];
    if (typeof v !== 'number' || Number.isNaN(v) || v < 0 || v > 20) return `Note invalide pour « ${c.label} » (0 à 20)`;
  }
  return null;
}

/** Note globale sur 20, arrondie au centième. */
export function overallScore(scores) {
  const total = CRITERIA.reduce((s, c) => s + c.weight * scores[c.key], 0);
  return Math.round(total * 100) / 100;
}
