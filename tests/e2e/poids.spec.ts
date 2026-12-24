import { expect, test } from '@playwright/test'
import { pageInteractive } from './utils'

/**
 * Poids des données.
 *
 * Nuxt télécharge d'avance les données de **chaque lien visible**. Quand elles
 * contenaient tout le contenu du site, parcourir l'accueil jusqu'en bas en
 * téléchargeait vingt-sept copies : 700 Ko. Aucun outil de mesure ne le
 * voyait, car aucun ne fait défiler la page.
 */
const PLAFONDS = {
  '/': 1_000,
  '/services': 1_000,
  '/galerie': 1_000,
  '/contact': 1_000,
  '/en': 1_000,
  '/conseils': 10_000,
  '/galerie/evenementiel/location-reception': 25_000,
} as const

test('les données d’une page ne contiennent que ce qui lui est propre', async ({ request }) => {
  for (const [page, plafond] of Object.entries(PLAFONDS)) {
    const reponse = await request.get(`${page === '/' ? '' : page}/_payload.json`)
    expect(reponse.status(), page).toBe(200)
    expect((await reponse.body()).length, page).toBeLessThan(plafond)
  }
})

test('le contenu du site n’est demandé qu’une fois, et seulement s’il manque', async ({ page }) => {
  const demandes: string[] = []
  page.on('request', (requete) => {
    if (requete.url().includes('/api/')) demandes.push(new URL(requete.url()).pathname)
  })

  // Cette page n'embarque pas le contenu ; la suivante en a besoin.
  await page.goto('/mentions-legales')
  await pageInteractive(page)
  await page.evaluate(() => document.body.setAttribute('data-meme-page', ''))

  const menu = page.locator('header')
  await menu.getByRole('link', { name: 'Nos services' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Quatre branches/)
  await menu.getByRole('link', { name: 'Galerie' }).click()
  await expect(page).toHaveURL(/\/galerie$/)
  await pageInteractive(page)

  await expect(page.locator('body')).toHaveAttribute('data-meme-page', '')
  expect(demandes).toEqual(['/api/site-content'])
})
