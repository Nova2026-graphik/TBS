/**
 * Contenu du site en une seule requête, catalogue excepté.
 *
 * Un seul appel évite sept aller-retours au chargement. Les références n'y
 * figurent que par leur **nombre**, domaine par domaine : leurs fiches pesaient
 * les trois quarts de la réponse, livrée avec chaque page, alors qu'une seule
 * les affiche — celle de leur domaine, qui les lit dans `/api/references`.
 *
 * La réponse est mise en cache dix minutes (SWR), et ses en-têtes permettent
 * au CDN d'en faire autant : le contenu éditorial bouge rarement.
 */
import { cleDeContenu, contenuDuSite } from '../utils/contenuSite'
import { parseLocale } from '../utils/repository'
import { effectifsPar } from '../../shared/utils/compteurs'

export default defineCachedEventHandler(
  async (event) => {
    const locale = parseLocale(getQuery(event).locale)
    const contenu = await contenuDuSite(locale)

    return {
      branches: contenu.branches.data,
      categories: contenu.categories.data,
      services: contenu.services.data,
      domains: contenu.domains.data,
      effectifs: effectifsPar(contenu.equipment.data, reference => reference.domain),
      gallery: contenu.gallery.data,
      testimonials: contenu.testimonials.data,
      faq: contenu.faq.data,
      locale,
      source: contenu.branches.source,
    }
  },
  {
    name: 'site-content',
    maxAge: 60 * 10,
    swr: true,
    getKey: event => cleDeContenu(parseLocale(getQuery(event).locale)),
  },
)
