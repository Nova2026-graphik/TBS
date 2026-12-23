/**
 * Contenu public d'une langue, lu dans la base au plus une fois toutes les dix
 * minutes par instance.
 *
 * Les routes publiques y puisent toutes. Le cache est posé ici, sur la donnée,
 * et non sur chaque réponse : une réponse mise en cache se contourne d'un
 * simple en-tête `Range`, et chaque contournement coûtait huit requêtes à la
 * base.
 */
import {
  getBranches,
  getDomains,
  getEquipment,
  getFaqItems,
  getGalleryItems,
  getRentalCategories,
  getServiceBlocks,
  getTestimonials,
} from './repository'
import type { ContentLocale } from './repository'

export const contenuDuSite = defineCachedFunction(
  async (locale: ContentLocale) => {
    const [branches, categories, services, domains, equipment, gallery, testimonials, faq]
      = await Promise.all([
        getBranches(locale),
        getRentalCategories(locale),
        getServiceBlocks(locale),
        getDomains(locale),
        getEquipment(locale),
        getGalleryItems(locale),
        getTestimonials(locale),
        getFaqItems(locale),
      ])

    return { branches, categories, services, domains, equipment, gallery, testimonials, faq }
  },
  {
    name: 'contenu-site',
    maxAge: 60 * 10,
    swr: true,
    getKey: (locale: ContentLocale) => cleDeContenu(locale),
  },
)

/**
 * Clé de cache d'un contenu : le build, puis la langue.
 *
 * Sans la langue, la première réponse mise en cache serait servie aux deux
 * versions du site.
 *
 * L'identifiant du build est le point important : ce cache **survit aux
 * déploiements**. Une réponse d'hier, à laquelle manque un champ ajouté depuis,
 * était donc servie au pré-rendu du build suivant — qui la scellait dans la
 * page. La donnée neuve existait dans l'API, mais aucune page ne la montrait.
 *
 * Ce préfixe fut d'abord une version écrite à la main, `v1` puis `v2`, à
 * incrémenter à chaque changement de forme. Le procédé a tenu une seule
 * livraison : l'ajout des visuels aux références l'a oublié, et le site a
 * servi pendant une heure des références sans image. Une règle qui dépend de
 * la mémoire de qui livre n'est pas une règle.
 */
export function cleDeContenu(locale: ContentLocale): string {
  return `${useRuntimeConfig().app.buildId}-${locale}`
}
