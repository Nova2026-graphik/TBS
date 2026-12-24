import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { pageInteractive } from './utils'

/**
 * Réseau instable.
 *
 * Le site se lit surtout sur mobile, à Lomé, où perdre un fichier pendant un
 * chargement est ordinaire. Chaque page arrive complète du build : rien de ce
 * qui se perd ensuite ne doit la remplacer par une page d'erreur, ni effacer
 * ce que le visiteur a saisi.
 */
const SAISIE = {
  name: 'Ama Koffi',
  phone: '90 11 22 33',
  email: 'ama@example.tg',
  eventDate: '2030-03-06',
  guestCount: '100',
  message: 'Cent chaises pour un samedi.',
}

async function remplir(page: Page) {
  for (const [champ, valeur] of Object.entries(SAISIE)) {
    await page.locator(`#field-${champ}`).fill(valeur)
  }
  await page.locator('#field-requestType').selectOption('Réception privée')
}

/** Envoie le formulaire et rend ce que le serveur aurait reçu. */
async function envoyer(page: Page): Promise<Record<string, unknown>> {
  let recu: Record<string, unknown> | undefined
  await page.route('**/api/quotes', async (route) => {
    recu = route.request().postDataJSON()
    await route.fulfill({ json: { ok: true } })
  })
  // Avant l'arrivée du code, le bouton ne fait rien : on insiste, comme un visiteur.
  await expect(async () => {
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click({ timeout: 1000 })
    await expect(page.getByRole('heading', { name: 'Demande envoyée' })).toBeVisible({ timeout: 1000 })
  }).toPass()
  return recu!
}

/** Le formulaire vide répond, en français : la page a retrouvé son code et ses textes. */
async function validerFormulaireVide(page: Page, perdu: string) {
  await expect(async () => {
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click({ timeout: 1000 })
    await expect(page.getByRole('alert')).toContainText('3 champs à corriger', { timeout: 1000 })
  }, perdu).toPass({ timeout: 20_000 })
}

/** Perd les premières demandes de chaque adresse visée. */
async function perdre(page: Page, motif: string, fois: number) {
  const vues = new Map<string, number>()
  await page.route(motif, async (route) => {
    const adresse = route.request().url()
    const deja = vues.get(adresse) ?? 0
    vues.set(adresse, deja + 1)
    await (deja < fois ? route.abort('connectionreset') : route.continue())
  })
}

/** Ouvre la page de contact sans son code, et rend de quoi le laisser arriver. */
async function ouvrirSansLeCode(page: Page): Promise<() => void> {
  let liberer = () => {}
  const codeArrive = new Promise<void>((resolve) => {
    liberer = resolve
  })
  await page.route('**/_nuxt/*.js', async (route) => {
    await codeArrive
    await route.continue()
  })
  await page.goto('/contact', { waitUntil: 'commit' })
  return liberer
}

test.describe('formulaire de devis', () => {
  test('la saisie commencée avant l’arrivée du code est gardée', async ({ page }) => {
    const laisserArriverLeCode = await ouvrirSansLeCode(page)
    await remplir(page)

    // Un envoi trop pressé rechargeait la page, et vidait le formulaire.
    await page.getByRole('button', { name: 'Envoyer ma demande' }).click()
    await expect(page.locator('#field-name')).toHaveValue(SAISIE.name)
    expect(new URL(page.url()).search).toBe('')

    laisserArriverLeCode()
    expect(await envoyer(page)).toMatchObject({
      ...SAISIE,
      guestCount: 100,
      requestType: 'Réception privée',
    })
  })

  test('la branche choisie avant l’arrivée du code est gardée', async ({ page }) => {
    const laisserArriverLeCode = await ouvrirSansLeCode(page)
    const etudes = page.getByRole('radio', { name: /Études/ })
    await etudes.check({ force: true })

    laisserArriverLeCode()
    // Ses champs le montrent : une étude n'a pas de nombre d'invités.
    await expect(page.locator('#field-guestCount')).toBeHidden()
    await expect(etudes).toBeChecked()
  })

  test('réseau coupé pendant le chargement : la page se répare, la saisie reste', async ({ page }) => {
    let coupe = false
    await page.route('**/*', route => coupe ? route.abort('internetdisconnected') : route.continue())
    page.once('response', () => {
      coupe = true
    })

    await page.goto('/contact', { waitUntil: 'commit' })
    await remplir(page)
    await page.waitForTimeout(1500)
    coupe = false

    expect(await envoyer(page)).toMatchObject({ ...SAISIE, guestCount: 100 })
    // La feuille de style est revenue aussi : c'est elle qui masque ce lien.
    await expect(page.getByText('Aller au contenu')).toHaveCSS('position', 'absolute')
  })
})

test.describe('fichiers perdus au chargement', () => {
  // Un fichier à la fois : perdus tous ensemble, celui de la page suffisait à
  // déclencher le rechargement de Nuxt, qui ne couvre pas ceux du gabarit.
  test('le code : la page est rechargée, jamais remplacée par une erreur', async ({ browser, request }) => {
    const html = await (await request.get('/contact')).text()
    const fichiers = [...html.matchAll(/<link rel="modulepreload"[^>]*href="([^"]+)"/g)].map(([, adresse]) => adresse!)
    expect(fichiers.length).toBeGreaterThan(3)

    await Promise.all(fichiers.map(async (fichier) => {
      const page = await browser.newPage()
      await perdre(page, `**${fichier}`, 2)
      await page.goto('/contact')
      await validerFormulaireVide(page, fichier)
      await page.close()
    }))
  })

  test('les textes : redemandés jusqu’à leur arrivée', async ({ page }) => {
    await perdre(page, '**/_i18n/**', 3)
    await page.goto('/contact')
    await validerFormulaireVide(page, 'textes')
  })

  test('les textes de l’autre langue : la page visée est chargée en entier', async ({ page }) => {
    await page.goto('/services')
    await pageInteractive(page)
    await perdre(page, '**/_i18n/**/en/**', 2)

    await page.getByRole('link', { name: 'English' }).first().click()
    await expect(page.locator('html')).toHaveAttribute('lang', /^en/)
    await expect(page.locator('body')).not.toContainText('nav.services')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Four divisions/)
  })

  test('les images : la photo d’origine prend le relais de l’optimiseur', async ({ page }) => {
    // 402 : la réponse de Vercel une fois son quota mensuel épuisé.
    await page.route('**/_ipx/**', route => route.fulfill({ status: 402, body: '' }))
    await page.goto('/')
    await pageInteractive(page)

    const logo = page.locator('header img').first()
    await expect(logo).toHaveAttribute('src', /^\/images\//)
    await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  })
})

test('contenu du site injoignable : la page visée est chargée en entier', async ({ page }) => {
  await page.route('**/api/site-content**', route => route.abort('connectionreset'))
  await page.goto('/mentions-legales')
  await pageInteractive(page)

  await page.locator('header').getByRole('link', { name: 'Nos services' }).click()
  await expect(page).toHaveURL(/\/services$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Quatre branches/)
})
