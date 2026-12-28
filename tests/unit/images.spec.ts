import { globSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { imageOrigine } from '../../app/utils/imageOrigine'
import { QUALITE_PHOTO, QUALITE_VIGNETTE } from '../../app/utils/imageSizes'

/**
 * L'optimiseur de Vercel refuse toute qualité hors de sa liste, et une image
 * sans qualité lui en demande 100 : elle ne s'afficherait pas. Rien ne le
 * montre en local, où IPX accepte tout.
 */
describe('qualité des images', () => {
  const balises = globSync('app/**/*.vue').flatMap(fichier =>
    [...readFileSync(fichier, 'utf8').matchAll(/<NuxtImg\b[^>]*?\/>/gs)]
      .map(([balise], rang) => [`${fichier} n° ${rang + 1}`, balise] as const),
  )

  it('trouve les images du site', () => {
    expect(balises.length).toBeGreaterThan(30)
  })

  it.each(balises)('%s porte un préréglage ou une qualité permise', (_nom, balise) => {
    if (/\spreset="(card|hero)"/.test(balise)) return
    expect([QUALITE_VIGNETTE, QUALITE_PHOTO]).toContain(Number(balise.match(/\squality="(\d+)"/)?.[1]))
  })
})

describe('imageOrigine', () => {
  it('retrouve la photo derrière une adresse de Vercel', () => {
    expect(imageOrigine('https://www.tbstogo.com/_vercel/image?url=%2Fimages%2Freferences%2Fag%2FK3.webp&w=640&q=60'))
      .toBe('/images/references/ag/K3.webp')
  })

  it('retrouve la photo derrière une adresse d’IPX', () => {
    expect(imageOrigine('http://127.0.0.1:3000/_ipx/f_webp&q_74&s_640x427/images/hero-reception.jpg'))
      .toBe('/images/hero-reception.jpg')
  })

  it('ne rend rien pour une photo déjà d’origine : le repli ne tourne pas en rond', () => {
    expect(imageOrigine('https://www.tbstogo.com/images/hero-reception.jpg')).toBeNull()
    expect(imageOrigine('')).toBeNull()
  })

  it.each([
    '/_vercel/image?url=https%3A%2F%2Fexemple.com%2Fimages%2Fa.png&w=640&q=74',
    '/_vercel/image?url=%2F%2Fexemple.com%2Fimages%2Fa.png&w=640&q=74',
    '/_vercel/image?url=%2Fapi%2Fadmin%2Fquotes&w=640&q=74',
    '/_vercel/image?w=640&q=74',
    '/_ipx/f_webp/https://exemple.com/images/a.png',
  ])('ignore %s', (adresse) => {
    expect(imageOrigine(adresse)).toBeNull()
  })
})
