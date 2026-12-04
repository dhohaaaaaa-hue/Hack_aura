/**
 * Scénario officiel du jury (22 étapes) joué dans un vrai navigateur, à travers l'interface.
 *
 * Prérequis : API (port 4000) et frontend (port 3000) démarrés, base initialisée avec le jeu de démonstration.
 * Usage : node e2e/jury-scenario.mjs [URL du frontend]   (captures dans e2e/out/)
 */
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const backendRequire = createRequire(join(here, '../backend/package.json'))
const PDFDocument = backendRequire('pdfkit')
// Base de données : uniquement pour simuler la fin de la manifestation (étape 21), qu'on ne peut pas attendre.
const DB_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://r6:r6pass@localhost:5432/r6'

const BASE = (process.argv[2] ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const OUT = join(here, 'out')
/**
 * Mots de passe : un par compte, générés par le jeu de données (backend/seed-accounts.local.json, hors dépôt).
 * E2E_PASSWORD force un mot de passe commun (jeu chargé avec SEED_PASSWORD).
 */
const CREDENTIALS = process.env.E2E_PASSWORD ? [] : JSON.parse(readFileSync(join(here, '../backend/seed-accounts.local.json'), 'utf8')).accounts
const passwordOf = (id) => process.env.E2E_PASSWORD ?? CREDENTIALS.find((a) => a.identifiant === id || a.matricule === id)?.motDePasse ?? ''
mkdirSync(OUT, { recursive: true })

const inDays = (n) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)
const stamp = Date.now().toString(36).slice(-4).toUpperCase()
const TITLE = `Journée d’étude IA générative et enseignement supérieur ${stamp}`
const PAPER = `Impact de l’IA générative sur l’apprentissage en licence ${stamp}`
const GUEST = { first: 'Lina', last: 'Haddad', email: `lina.haddad.${stamp.toLowerCase()}@exemple.dz` }

const state = {}
const results = []
let browser
let n = 0

function makePdf() {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ info: { Title: 'Manuscrit — Walid Mansouri', Author: 'Walid Mansouri' } })
    const chunks = []
    doc.on('data', (c) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.fontSize(14).text('Impact de l’IA générative sur l’apprentissage (version anonymisée).')
    doc.end()
  })
}

async function actor(identifier) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true, locale: 'fr-FR' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(15_000)
  if (identifier) {
    await page.goto(`${BASE}/connexion`)
    // Étudiant : matricule ; personnel : e-mail
    await page.getByRole('radio', { name: /^\d+$/.test(identifier) ? 'Étudiant' : 'Personnel' }).click()
    await page.locator('#identifier').fill(identifier)
    await page.locator('#password').fill(passwordOf(identifier))
    await page.locator('form button[type=submit]').click()
    await page.waitForURL(/\/espace/)
  }
  return page
}

async function switchSpace(page, label) {
  await page.getByRole('button', { name: 'Menu du profil' }).click()
  await page.getByRole('menuitem', { name: label }).click()
  await page.waitForTimeout(800)
}

async function choose(page, trigger, option) {
  await trigger.click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

async function toast(page, text) {
  await page.locator('[data-sonner-toast]').filter({ hasText: text }).first().waitFor({ timeout: 15_000 })
}

async function download(page, click) {
  const [dl] = await Promise.all([page.waitForEvent('download'), click()])
  const path = join(OUT, dl.suggestedFilename())
  await dl.saveAs(path)
  const head = readFileSync(path).subarray(0, 5).toString()
  if (head !== '%PDF-') throw new Error(`${dl.suggestedFilename()} n’est pas un PDF`)
  return dl.suggestedFilename()
}

function expect(cond, message) {
  if (!cond) throw new Error(message)
}

async function step(label, page, fn) {
  n += 1
  const t0 = Date.now()
  try {
    const note = await fn()
    const shot = `${String(n).padStart(2, '0')}.png`
    if (page()) await page().screenshot({ path: join(OUT, shot), fullPage: false })
    results.push({ label, ok: true, note, ms: Date.now() - t0 })
    console.log(`✓ ${label}${note ? ` — ${note}` : ''}`)
  } catch (err) {
    if (page()) await page().screenshot({ path: join(OUT, `ECHEC-${String(n).padStart(2, '0')}.png`), fullPage: true }).catch(() => {})
    results.push({ label, ok: false, note: err.message })
    console.log(`✗ ${label} — ${err.message.split('\n')[0]}`)
    throw err
  }
}

let organizer, chef, dean, rector, president, reviewer, author, guest, ats
const P = {}

async function main() {
  browser = await chromium.launch()
  const pdf = await makePdf()

  await step('1. L’organisatrice crée une journée d’étude', () => P.d, async () => {
    organizer = P.d = await actor('a.bouzid@univ-annaba.dz')
    await organizer.goto(`${BASE}/espace/manifestations/nouvelle`)
    await organizer.locator('#title').fill(TITLE)
    await choose(organizer, organizer.locator('#type'), 'Journée d’étude')
    for (const t of ['IA générative', 'Pédagogie', 'Éthique']) {
      await organizer.locator('#themes').fill(t)
      await organizer.locator('#themes').press('Enter')
    }
    await organizer.locator('#description').fill('Journée consacrée aux usages, aux risques et aux bonnes pratiques de l’IA générative dans l’enseignement supérieur et la recherche.')
    await organizer.locator('#objectives').fill('Partager les retours d’expérience.\nProposer une charte d’usage.')
    await organizer.getByRole('button', { name: 'Continuer' }).click()
    const lab = organizer.locator('#laboratory')
    if (!(await lab.textContent())?.includes('LRI')) await choose(organizer, lab, /LRI/)
    await organizer.locator('#responsible').fill('Dr. Amina Bouzid')
    // Règle d'un mois : une date trop proche bloque la soumission (message en français)
    await organizer.locator('#startDate').fill(inDays(20))
    await organizer.getByText('Soumission impossible : une proposition doit être soumise au moins un mois avant le début').first().waitFor()
    await organizer.locator('#startDate').fill(inDays(45))
    await organizer.locator('#endDate').fill(inDays(45))
    await organizer.locator('#location').fill('Amphithéâtre B, Campus Sidi Amar')
    await organizer.locator('#submissionDeadline').fill(inDays(20))
    await organizer.getByRole('button', { name: 'Continuer' }).click()
    // Budget détaillé : le total devient le budget demandé
    await organizer.locator('#bl-label-0').fill('Hébergement des conférenciers invités')
    await organizer.locator('#bl-amount-0').fill('150000')
    await organizer.locator('#bl-label-1').fill('Pauses café et déjeuner')
    await organizer.locator('#bl-amount-1').fill('120000')
    await organizer.getByRole('button', { name: 'Ajouter un poste' }).click()
    await organizer.locator('#bl-label-2').fill('Affiches, programmes et badges')
    await organizer.locator('#bl-amount-2').fill('80000')
    await organizer.getByText('350 000').first().waitFor()
    // Tarif étudiant négociable entre 1 800 et 2 200 DA (pas de 10 DA)
    await organizer.getByLabel('Étudiant : tarif minimum').fill('1800')
    await organizer.getByLabel('Étudiant : tarif maximum').fill('2200')
    await organizer.getByRole('button', { name: 'Continuer' }).click()
    return 'dossier rempli en 4 étapes (soumission tardive refusée, budget détaillé 350 000 DA)'
  })

  await step('Fiche de proposition PDF (Télécharger PDF)', () => P.d, async () => {
    const file = await download(organizer, () => organizer.getByRole('button', { name: 'Télécharger PDF' }).click())
    return `${file} généré à partir du dossier enregistré`
  })

  await step('2. La proposition est soumise : avis du directeur du laboratoire demandé', () => P.d, async () => {
    await organizer.getByRole('button', { name: 'Soumettre pour validation' }).click()
    await organizer.waitForURL((u) => /\/espace\/manifestations\/(?!nouvelle$)[^/]+$/.test(u.pathname))
    state.eventId = organizer.url().split('/').pop()
    await organizer.getByText('En attente de l’avis du directeur de laboratoire').first().waitFor()
    return `statut : en attente de l’avis du directeur de laboratoire (id ${state.eventId})`
  })

  await step('2 bis. Le directeur du laboratoire consulte le dossier et dépose son avis officiel (PDF)', () => P.l, async () => {
    const labDir = P.l = await actor('n.farah@univ-annaba.dz')
    // La grille d'évaluation n'apparaît pas dans l'espace du directeur de laboratoire
    await labDir.goto(`${BASE}/espace/manifestations/${state.eventId}`)
    await labDir.getByRole('heading', { name: TITLE }).first().waitFor()
    if (await labDir.getByText('Grille d’évaluation').count()) throw new Error('la grille d’évaluation ne doit pas être proposée au directeur de laboratoire')
    await labDir.goto(`${BASE}/espace/validations`)
    await labDir.getByRole('row').filter({ hasText: TITLE }).getByRole('button', { name: 'Déposer l’avis' }).click()
    const pdf = await new Promise((resolve) => {
      const doc = new PDFDocument()
      const chunks = []
      doc.on('data', (c) => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.text('Avis favorable du directeur du LRI.')
      doc.end()
    })
    await labDir.locator('#avis-file').setInputFiles({ name: 'avis-directeur-LRI.pdf', mimeType: 'application/pdf', buffer: pdf })
    await labDir.locator('#avis-comment').fill('Journée en phase avec les axes du laboratoire.')
    await labDir.getByRole('button', { name: 'Déposer et transmettre au doyen' }).click()
    await toast(labDir, 'Avis déposé')
    await labDir.close()
    P.l = null
    return 'avis favorable (PDF) versé au dossier, transmis au doyen'
  })

  await step('Bonus. Avis consultatif du chef de département', () => P.c, async () => {
    chef = P.c = await actor('chef.info@univ-annaba.dz')
    await chef.goto(`${BASE}/espace/validations`)
    await chef.getByRole('row').filter({ hasText: TITLE }).getByRole('button', { name: 'Émettre un avis' }).click()
    await chef.locator('#opinion-comment').fill('Thématique prioritaire du département.')
    await chef.getByRole('button', { name: 'Transmettre l’avis' }).click()
    await toast(chef, 'Avis transmis')
    await chef.close()
    P.c = null
    return 'avis versé à l’historique, statut inchangé'
  })

  await step('3. Le doyen lit l’avis du laboratoire et accepte la demande', () => P.dn, async () => {
    dean = P.dn = await actor('doyen.fsi@univ-annaba.dz')
    await dean.goto(`${BASE}/espace/validations`)
    const row = dean.getByRole('row').filter({ hasText: TITLE })
    await row.getByText('Organisateur : Dr. Amina Bouzid').waitFor()
    await download(dean, () => row.getByRole('button', { name: 'Avis favorable' }).click())
    await row.getByRole('button', { name: 'Accepter la demande' }).click()
    await dean.locator('#decision-comment').fill('Pertinence avérée, salle disponible.')
    await dean.getByRole('button', { name: 'Confirmer l’acceptation' }).click()
    await toast(dean, 'En attente du rectorat')
    return 'avis téléchargé, demande acceptée et transmise au Rectorat'
  })

  await step('4. Le Rectorat valide définitivement, fixe le budget et attribue un code budgétaire', () => P.r, async () => {
    rector = P.r = await actor('vrpg@univ-annaba.dz')
    await rector.goto(`${BASE}/espace/validations`)
    await rector.getByRole('row').filter({ hasText: TITLE }).getByRole('button', { name: 'Valider' }).click()
    await rector.locator('#decision-budget').fill('300000')
    await rector.locator('#decision-code').fill(`BUD-2027-JE-${stamp}`)
    await rector.getByRole('button', { name: 'Confirmer la validation finale' }).click()
    await toast(rector, 'Validée')
    return `budget 300 000 DA, code BUD-2027-JE-${stamp}`
  })

  await step('5. La page publique devient accessible sans compte', () => P.g, async () => {
    guest = P.g = await actor(null)
    await guest.goto(`${BASE}/manifestations`)
    await guest.locator('a[href^="/manifestations/"]').filter({ hasText: TITLE }).first().click()
    await guest.waitForURL(/\/manifestations\/[^/]+$/)
    state.slug = guest.url().split('/').pop()
    await guest.getByRole('heading', { name: TITLE }).waitFor()
    return `/manifestations/${state.slug}`
  })

  await step('Préparation. Comité scientifique (5 membres dont 2 externes) et appel à communications', () => P.d, async () => {
    await organizer.goto(`${BASE}/espace/manifestations/${state.eventId}`)
    const committee = organizer.locator('section').filter({ hasText: 'Comité scientifique' }).first()
    const members = [
      ['k.benmerzoug@univ-annaba.dz', 'Président(e)'],
      ['r.hamdi@univ-annaba.dz'],
      ['l.mansouri@univ-annaba.dz'],
      ['s.laurent@univ-lyon.fr'],
      ['a.chaouch@usf.tn'],
    ]
    for (const [email, role] of members) {
      if (!(await organizer.locator('#cm-email').isVisible())) await committee.getByRole('button', { name: 'Ajouter', exact: true }).click()
      await organizer.locator('#cm-email').fill(email)
      if (role) await choose(organizer, organizer.locator('#cm-role'), role)
      await organizer.getByRole('button', { name: 'Ajouter au comité' }).click()
      await committee.getByText(/membres? dont/).filter({ hasText: String(members.indexOf(members.find((m) => m[0] === email)) + 1) }).first().waitFor()
    }
    await committee.getByText('5 membres dont 2 externes').waitFor()
    const cfp = organizer.locator('section').filter({ hasText: 'Appel à communications' }).first()
    await cfp.getByRole('switch', { name: 'Publier l’appel' }).click()
    await organizer.locator('#cfp-reviewDeadline').fill(inDays(25))
    await organizer.locator('#cfp-instructions').fill('PDF anonyme, 6 pages maximum.')
    await cfp.getByRole('button', { name: 'Enregistrer' }).click()
    await toast(organizer, 'Appel à communications publié')
    return 'comité constitué, appel publié'
  })

  await step('6. Un auteur externe soumet une communication (numéro unique + accusé de réception)', () => P.a, async () => {
    author = P.a = await actor('w.mansouri@univ-guelma.dz')
    await author.goto(`${BASE}/espace/soumissions/nouvelle?event=${state.slug}`)
    await choose(author, author.locator('#track'), 'IA générative')
    await author.locator('#title').fill(PAPER)
    await author.locator('#abstract').fill('Nous présentons une étude menée auprès de 400 étudiants de licence afin de mesurer l’effet de l’usage encadré des assistants conversationnels sur les résultats et la motivation, avec un protocole quasi expérimental.')
    for (const k of ['IA générative', 'Pédagogie', 'Évaluation']) {
      await author.locator('#keywords').fill(k)
      await author.locator('#keywords').press('Enter')
    }
    const set = async (i, label, v) => author.getByLabel(label, { exact: true }).nth(i).fill(v)
    await set(0, 'Nom complet', 'Walid Mansouri')
    await set(0, 'Affiliation', 'Université 8 Mai 1945 – Guelma')
    await set(0, 'E-mail', 'w.mansouri@univ-guelma.dz')
    await author.getByRole('button', { name: 'Ajouter un co-auteur' }).click()
    await set(1, 'Nom complet', 'Imane Khelifi')
    await set(1, 'Affiliation', 'LRI, Université Badji Mokhtar – Annaba')
    await set(1, 'E-mail', 'i.khelifi@univ-annaba.dz')
    await author.locator('#file').setInputFiles({ name: 'article-mansouri.pdf', mimeType: 'application/pdf', buffer: pdf })
    await author.getByRole('checkbox').last().click()
    await author.getByRole('button', { name: 'Soumettre la communication' }).click()
    await author.waitForURL((u) => /\/espace\/soumissions\/(?!nouvelle$)[^/]+$/.test(u.pathname))
    state.paperId = author.url().split('/').pop()
    const msg = await author.locator('[data-sonner-toast]').filter({ hasText: 'Communication soumise' }).first().textContent()
    state.paperCode = msg?.match(/Référence (\S+)\./)?.[1]
    expect(state.paperCode, 'numéro de communication absent')
    return `référence ${state.paperCode}`
  })

  await step('7-8. Deux évaluateurs éligibles affectés automatiquement (aucun de l’établissement des auteurs)', () => P.p, async () => {
    president = P.p = await actor('k.benmerzoug@univ-annaba.dz')
    await switchSpace(president, 'Président scientifique')
    await president.goto(`${BASE}/espace/comite?event=${state.eventId}`)
    const row = president.getByRole('row').filter({ hasText: PAPER })
    await row.waitFor()
    const text = await row.textContent()
    expect(/Laurent/.test(text) && /Chaouch/.test(text), `évaluateurs attendus : Laurent et Chaouch — ligne : ${text}`)
    expect(!/Hamdi|Mansouri L/.test(text), 'un évaluateur de l’UBMA a été affecté')
    return 'Dr. S. Laurent (Lyon) et Dr. A. Chaouch (Sfax)'
  })

  for (const [i, email, name] of [[0, 's.laurent@univ-lyon.fr', 'Laurent'], [1, 'a.chaouch@usf.tn', 'Chaouch']]) {
    await step(`9. L’évaluateur ${name} ne voit pas l’identité des auteurs`, () => P.e, async () => {
      reviewer = P.e = await actor(email)
      await reviewer.goto(`${BASE}/espace/evaluations`)
      await reviewer.getByText(PAPER).first().waitFor()
      await reviewer.goto(`${BASE}/espace/evaluations/${state.paperId}`)
      await reviewer.getByText('Grille d’évaluation').waitFor()
      const body = await reviewer.locator('main').textContent()
      expect(!/Mansouri|Khelifi|Guelma|article-mansouri/.test(body), 'identité des auteurs visible par l’évaluateur')
      return 'aucun nom, établissement ni nom de fichier d’auteur affiché'
    })
    await step(`10. L’évaluateur ${name} rend son évaluation (note pondérée)`, () => P.e, async () => {
      const groups = reviewer.locator('[role=radiogroup]')
      const count = await groups.count()
      for (let g = 0; g < count; g++) await groups.nth(g).locator('button').nth(i === 0 ? 4 : 3).click()
      await reviewer.locator('input[name=rec][value=accepte]').check()
      await reviewer.locator('#ga').fill('Étude rigoureuse et pertinente pour la communauté.')
      await reviewer.locator('#ca').fill('Très bon travail ; précisez la taille des groupes témoins dans la section 3.')
      await reviewer.locator('#cc').fill(`CONFIDENTIEL-${name} : acceptation recommandée.`)
      const score = await reviewer.locator('aside .font-heading.text-4xl').textContent()
      await reviewer.getByRole('button', { name: 'Envoyer le rapport' }).click()
      await reviewer.getByRole('row').filter({ hasText: PAPER }).getByText('Évalué').waitFor()
      await reviewer.context().close()
      P.e = null
      return `note pondérée ${score}/20`
    })
  }

  await step('11. Le président du comité accepte la communication', () => P.p, async () => {
    await president.reload()
    const row = president.getByRole('row').filter({ hasText: PAPER })
    await row.getByRole('button', { name: 'Décider' }).click()
    await choose(president, president.getByRole('combobox', { name: 'Décision' }), 'Accepté')
    await president.locator('#decision-comment').fill('Félicitations, présentation orale de 20 minutes.')
    await president.getByRole('button', { name: 'Publier la décision' }).click()
    await toast(president, 'Décision publiée')
    return 'décision « Accepté » publiée, auteur notifié'
  })

  await step('12. L’auteur reçoit un rapport d’évaluation anonymisé', () => P.a, async () => {
    await author.reload()
    await author.getByText('Évaluateur A').first().waitFor()
    const body = await author.locator('main').textContent()
    expect(!/Laurent|Chaouch|Lyon|Sfax|CONFIDENTIEL/.test(body), 'identité ou commentaire confidentiel visible par l’auteur')
    const file = await download(author, () => author.getByRole('button', { name: /Rapport d’évaluation anonymisé/ }).click())
    return `rapport téléchargé (${file}), évaluateurs anonymisés A/B`
  })

  await step('13. Un participant s’inscrit sans créer de compte', () => P.g, async () => {
    await guest.goto(`${BASE}/manifestations/${state.slug}/inscription`)
    await guest.locator('input[name=category][value=etudiant]').check()
    // Négociation : deux clics sur « − » (pas de 10 DA) → 1 980 DA (−20)
    await guest.getByRole('button', { name: 'Diminuer de 10 DA' }).click()
    await guest.getByRole('button', { name: 'Diminuer de 10 DA' }).click()
    await guest.getByText('(−20)').first().waitFor()
    await guest.getByRole('button', { name: 'Continuer' }).click()
    await guest.locator('#firstName').fill(GUEST.first)
    await guest.locator('#lastName').fill(GUEST.last)
    await guest.locator('#email').fill(GUEST.email)
    await guest.locator('#institution').fill('Université Constantine 1')
    await guest.getByRole('button', { name: /Confirmer l’inscription/ }).click()
    await guest.getByText('Montant à régler').waitFor()
    state.reference = (await guest.locator('.font-mono').filter({ hasText: /-/ }).first().textContent())?.trim()
    const summary = await guest.locator('aside').textContent()
    expect(/1\s980\sDA\s\(−20\)/.test(summary), `tarif négocié absent du récapitulatif : ${summary}`)
    return `inscription ${state.reference}, tarif 1 980 DA (−20), statut paiement en attente`
  })

  await step('14. Première tentative de paiement refusée — l’inscription est conservée', () => P.g, async () => {
    await guest.getByRole('button', { name: /4000 0000 0000 0002/ }).click()
    await guest.getByRole('button', { name: /^Payer/ }).click()
    await guest.getByRole('alert').filter({ hasText: 'Votre inscription est conservée' }).waitFor()
    return (await guest.getByRole('alert').filter({ hasText: 'Votre inscription est conservée' }).textContent())?.replace('Votre inscription est conservée : vous pouvez réessayer.', '').trim()
  })

  await step('15-16. Seconde tentative acceptée, sans doublon d’inscription ni de paiement', () => P.g, async () => {
    await guest.getByRole('button', { name: /4242 4242 4242 4242/ }).click()
    const pay = guest.getByRole('button', { name: /^Réessayer/ })
    await pay.dblclick() // double clic volontaire : la clé d’idempotence évite un double débit
    await guest.getByRole('heading', { name: 'Inscription confirmée' }).waitFor()
    const res = await guest.evaluate(async () => {
      const list = JSON.parse(localStorage.getItem('r6-guest-registrations') ?? '[]')
      const g = list[0]
      const r = await fetch(`/api/registrations/${g.reference}`, { headers: { 'X-Registration-Token': g.token ?? g.accessToken } })
      return r.json()
    })
    const tx = res.transactions ?? []
    expect(tx.filter((t) => t.status === 'succeeded').length === 1, `transactions réussies : ${tx.filter((t) => t.status === 'succeeded').length}`)
    expect(res.status === 'payee', `statut ${res.status}`)
    expect(res.payment?.amount === 1980 && res.priceDelta === -20, `montant payé ${res.payment?.amount}, écart ${res.priceDelta}`)
    state.badge = res.badgeNumber
    return `${tx.length} tentatives, 1 seul débit, statut payée`
  })

  await step('17. Le participant télécharge son reçu PDF', () => P.g, async () => {
    return download(guest, () => guest.getByRole('button', { name: 'Télécharger le reçu' }).click())
  })

  await step('18. Le participant télécharge son badge personnalisé (QR)', () => P.g, async () => {
    return download(guest, () => guest.getByRole('button', { name: 'Télécharger mon badge' }).click())
  })

  await step('19. L’agent ATS enregistre la présence (code du badge)', () => P.t, async () => {
    ats = P.t = await actor('n.belaid@univ-annaba.dz')
    await ats.goto(`${BASE}/espace/presence?event=${state.eventId}`)
    await ats.locator('#code').fill(state.badge)
    await ats.getByRole('button', { name: 'Vérifier' }).click()
    await ats.getByText('Présence enregistrée').first().waitFor()
    return `badge ${state.badge} : présence enregistrée`
  })

  await step('20. Un second passage est détecté (pas de doublon)', () => P.t, async () => {
    await ats.locator('#code').fill(state.badge)
    await ats.getByRole('button', { name: 'Vérifier' }).click()
    await ats.getByText('Déjà enregistré').first().waitFor()
    return 'résultat « Déjà enregistré »'
  })

  await step('21. Attestation : verrouillée avant la fin, téléchargée par le participant présent après la fin', () => P.g, async () => {
    // Avant la fin de la manifestation : bouton désactivé, émission refusée par le serveur
    await guest.reload()
    const locked = guest.getByRole('button', { name: 'Télécharger l’attestation' })
    await locked.waitFor()
    expect(await locked.isDisabled(), 'le bouton d’attestation devrait être désactivé avant la fin')
    await guest.getByText('Disponible après la fin de l’événement').first().waitFor()
    await organizer.goto(`${BASE}/espace/manifestations/${state.eventId}`)
    await organizer.getByRole('button', { name: 'Émettre les attestations' }).click()
    await organizer.getByText('Disponible après la fin de l’événement').first().waitFor()
    // Fin de la manifestation (simulée en base : on ne peut pas attendre la date réelle)
    const { Client } = backendRequire('pg')
    const db = new Client({ connectionString: DB_URL })
    await db.connect()
    await db.query(`UPDATE "Event" SET "startDate" = CURRENT_DATE - 1, "endDate" = CURRENT_DATE - 1, "endTime" = '00:00' WHERE id = $1`, [state.eventId])
    await db.end()
    await guest.reload()
    const file = await download(guest, () => guest.getByRole('button', { name: 'Télécharger l’attestation' }).click())
    state.certificate = await guest.evaluate(async () => {
      const list = JSON.parse(localStorage.getItem('r6-guest-registrations') ?? '[]')
      const g = list[0]
      const r = await fetch(`/api/registrations/${g.reference}`, { headers: { 'X-Registration-Token': g.token ?? g.accessToken } })
      return (await r.json()).documents?.certificate
    })
    expect(/^ATT-/.test(state.certificate ?? ''), 'code d’attestation absent')
    return `verrouillée avant la fin ; après la fin : ${file} (code ${state.certificate})`
  })

  await step('22. L’attestation est vérifiable publiquement, sans données privées', () => P.v, async () => {
    P.v = await actor(null)
    await P.v.goto(`${BASE}/verification?code=${state.certificate}`)
    await P.v.getByText(/authentique/).waitFor()
    const body = await P.v.locator('main').textContent()
    expect(!body.includes(GUEST.email) && !body.includes(GUEST.last) && !body.includes('Constantine'), 'données privées affichées')
    await P.v.goto(`${BASE}/verification?code=ATT-2026-FAUX0000`)
    await P.v.getByText(/introuvable|invalide|aucun/i).first().waitFor()
    return 'attestation authentique (titulaire masqué), faux code rejeté'
  })
}

main()
  .catch(() => {})
  .finally(async () => {
    await browser?.close()
    const ok = results.filter((r) => r.ok).length
    console.log(`\n${ok}/${results.length} étapes réussies — captures dans ${OUT}`)
    const fs = await import('node:fs')
    fs.writeFileSync(join(OUT, 'results.json'), JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))
    process.exit(results.every((r) => r.ok) && results.length > 0 ? 0 : 1)
  })
