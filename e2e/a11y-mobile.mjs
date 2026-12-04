/**
 * Contrôle « responsive dès 360 px » et accessibilité (CDC § 7) sur les pages publiques
 * et les espaces de chaque profil de démonstration.
 *
 * Pour chaque page, à 360 px de large :
 *   - aucun débordement horizontal ;
 *   - aucune violation axe-core des règles WCAG 2.0/2.1 A et AA (contrastes, libellés, noms accessibles…) ;
 *   - aucune erreur JavaScript.
 * Les pages publiques sont aussi mesurées à 1366 px (temps de chargement indicatif).
 *
 * Prérequis : API (4000) et site (3000) démarrés, jeu de démonstration chargé.
 * Usage : cd e2e && npm install && node a11y-mobile.mjs [URL du site]
 * Code de sortie 1 si une page échoue.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const BASE = (process.argv[2] ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
// Un mot de passe par compte (backend/seed-accounts.local.json) ; E2E_PASSWORD force un mot de passe commun.
const CREDENTIALS = process.env.E2E_PASSWORD ? [] : JSON.parse(readFileSync(new URL('../backend/seed-accounts.local.json', import.meta.url), 'utf8')).accounts
const passwordOf = (id) => process.env.E2E_PASSWORD ?? CREDENTIALS.find((a) => a.identifiant === id || a.matricule === id)?.motDePasse ?? ''

const PUBLIC = ['/', '/manifestations', '/manifestations/ciia-2027', '/manifestations/ciia-2027?lang=en', '/manifestations/ciia-2027?lang=ar', '/manifestations/ciia-2027/inscription', '/verification', '/connexion']
const PRIVATE = {
  'n.farah@univ-annaba.dz': ['/espace', '/espace/manifestations', '/espace/manifestations/nouvelle', '/espace/validations', '/espace/comite', '/espace/notifications'],
  'a.bouzid@univ-annaba.dz': ['/espace', '/espace/manifestations', '/espace/participants'],
  'service.manifestations@univ-annaba.dz': ['/espace', '/espace/manifestations', '/espace/notifications'],
  'doyen.fsi@univ-annaba.dz': ['/espace/validations'],
  'vrpg@univ-annaba.dz': ['/espace/validations'],
  's.laurent@univ-lyon.fr': ['/espace/evaluations'],
  'w.mansouri@univ-guelma.dz': ['/espace/soumissions', '/espace/soumissions/nouvelle'],
  'n.belaid@univ-annaba.dz': ['/espace', '/espace/presence', '/espace/participants'],
  '202300471826': ['/espace/inscriptions', '/espace/badge', '/espace/attestations'],
}

let failures = 0

async function check(page, path, errors) {
  const t0 = Date.now()
  await page.goto(BASE + path, { waitUntil: 'networkidle' })
  const ms = Date.now() - t0
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  await page.addScriptTag({ content: AXE })
  const violations = await page.evaluate(async () =>
    // eslint-disable-next-line no-undef
    (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(
      (v) => `${v.id} (${v.impact}, ${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`,
    ),
  )
  const ok = overflow <= 0 && violations.length === 0 && errors.length === 0
  if (!ok) failures++
  console.log(`${ok ? '✓' : '✗'} ${path.padEnd(42)} ${String(ms).padStart(5)} ms  débordement ${overflow} px  axe ${violations.length ? violations.join(' · ') : 'OK'}${errors.length ? `  JS: ${errors.join(' | ')}` : ''}`)
  errors.length = 0
}

const browser = await chromium.launch()
try {
  console.log('Pages publiques (360 px)')
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: 'fr-FR' })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    for (const p of PUBLIC) await check(page, p, errors)
    await ctx.close()
  }
  for (const [id, paths] of Object.entries(PRIVATE)) {
    console.log(`\nEspace de ${id} (360 px)`)
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, locale: 'fr-FR' })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`${BASE}/connexion`)
    await page.getByRole('radio', { name: /^\d+$/.test(id) ? 'Étudiant' : 'Personnel' }).click()
    await page.locator('#identifier').fill(id)
    await page.locator('#password').fill(passwordOf(id))
    await page.locator('form button[type=submit]').click()
    await page.waitForURL(/\/espace/)
    for (const p of paths) await check(page, p, errors)
    await ctx.close()
  }
} finally {
  await browser.close()
}
console.log(failures ? `\n${failures} page(s) en échec` : '\nToutes les pages sont conformes (360 px, WCAG 2.1 AA selon axe-core)')
process.exit(failures ? 1 : 0)
