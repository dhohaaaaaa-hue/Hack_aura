export const EVENT_TYPES: Record<string, string> = {
  conf_nat: 'Conférence nationale',
  conf_int: 'Conférence internationale',
  journee: "Journée d'étude",
  workshop: 'Workshop',
  seminaire: 'Séminaire',
};

export const CATEGORY: Record<string, string> = { presenter: 'Présentateur', listener: 'Auditeur', student: 'Étudiant' };

export const RECOMMENDATION: Record<string, string> = { accept: 'Accepter', minor_revision: 'Révision mineure', reject: 'Refuser' };

export function date(d?: string | null) {
  if (!d) return '—';
  return new Date(d.length <= 10 ? d + 'T12:00:00' : d.replace(' ', 'T') + (d.includes('Z') || d.includes('T') ? '' : 'Z'))
    .toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateTime(d?: string | null) {
  if (!d) return '—';
  const iso = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
  return new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const money = (n?: number | null) => `${Number(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ')} DA`;

export function statusTone(status: string): 'ok' | 'warn' | 'err' | 'info' | 'neutral' {
  if (['published', 'accepted', 'final', 'paid', 'n2_approved'].includes(status)) return 'ok';
  if (['submitted', 'pending', 'under_review', 'minor_revision', 'revised', 'reviewed'].includes(status)) return 'warn';
  if (['returned', 'rejected', 'failed'].includes(status)) return 'err';
  if (['closed', 'archived'].includes(status)) return 'info';
  return 'neutral';
}
