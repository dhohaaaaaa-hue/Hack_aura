const nf = new Intl.NumberFormat('fr-FR')
export const num = (n: number | null | undefined) => (n == null ? '—' : nf.format(n))
export const da = (n: number | null | undefined) => (n == null ? '—' : `${nf.format(Math.round(n))} DA`)
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${String(n).replace('.', ',')} %`)
export const days = (n: number | null | undefined) => (n == null ? '—' : `${String(n).replace('.', ',')} j`)
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
export const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-')
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`
}
export const dateFr = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
