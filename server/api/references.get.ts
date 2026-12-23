/**
 * Références d'un domaine : `/api/references?domaine=informatique&locale=fr`.
 *
 * Appelée au pré-rendu, une fois par page de domaine, qui fige la réponse dans
 * son payload. À l'exécution, elle ne sert que si ce payload n'arrive pas.
 */
import { contenuDuSite } from '../utils/contenuSite'
import { parseLocale } from '../utils/repository'

export default defineEventHandler(async (event) => {
  const { domaine, locale } = getQuery(event)
  const { equipment } = await contenuDuSite(parseLocale(locale))
  return equipment.data.filter(reference => reference.domain === domaine)
})
