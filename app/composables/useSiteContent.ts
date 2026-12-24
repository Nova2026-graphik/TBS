import type {
  Branch,
  Domain,
  Equipment,
  FaqItem,
  GalleryItem,
  RentalCategory,
  ServiceBlock,
  Testimonial,
} from '#shared/types'
import type { Effectifs } from '#shared/utils/compteurs'

type Langue = 'fr' | 'en'

interface SiteContent {
  branches: Branch[]
  categories: RentalCategory[]
  services: ServiceBlock[]
  domains: Domain[]
  effectifs: Effectifs
  gallery: GalleryItem[]
  testimonials: Testimonial[]
  faq: FaqItem[]
  locale: Langue
  source: 'database' | 'static'
}

/**
 * Un `useState`, et non un `useAsyncData` : l'état est écrit une fois dans le
 * HTML de la page, alors que les données vont dans son `_payload.json`, que
 * Nuxt télécharge d'avance pour **chaque lien visible**. Le même contenu
 * arrivait ainsi en trente copies — 700 Ko pour qui parcourait l'accueil
 * jusqu'en bas.
 *
 * `shallowRef` : rien ne modifie ce contenu, le rendre réactif en profondeur
 * serait du temps perdu à l'hydratation.
 *
 * L'identifiant de build dans la clé : quand un déploiement surprend un
 * visiteur, Nuxt recharge la page et lui rend l'état de la précédente.
 */
function useContenus() {
  const { buildId } = useRuntimeConfig().app
  return useState<Partial<Record<Langue, SiteContent>>>(`site-content-${buildId}`, () => shallowRef({}))
}

const enCours = new Map<Langue, Promise<SiteContent>>()

function demander(langue: Langue): Promise<SiteContent> {
  const deja = enCours.get(langue)
  if (deja) return deja
  const demande = $fetch<SiteContent>('/api/site-content', { query: { locale: langue } })
    .finally(() => enCours.delete(langue))
  enCours.set(langue, demande)
  return demande
}

/** Charge le contenu d'une langue s'il n'est pas déjà là. */
export async function chargerContenu(langue: Langue): Promise<void> {
  const contenus = useContenus()
  if (contenus.value[langue]) return
  const contenu = await demander(langue)
  contenus.value = { ...contenus.value, [langue]: contenu }
}

/**
 * Contenu du site, chargé une seule fois et partagé entre toutes les pages.
 *
 * La langue est lue une fois : en changer, c'est changer de page. Suivre
 * `locale` viderait la page quittée pendant que la suivante se charge.
 */
export async function useSiteContent() {
  const langue = useI18n().locale.value
  const { fullPath } = useRoute()
  const contenus = useContenus()

  try {
    await chargerContenu(langue)
  }
  catch (error) {
    // Au pré-rendu, mieux vaut un build qui échoue qu'une page vide en ligne.
    if (import.meta.server) throw error
    // Dans le navigateur, le HTML de la page visée embarque son contenu : on la
    // charge en entier, et la page quittée reste affichée d'ici là.
    window.location.assign(fullPath)
    await new Promise(() => {})
  }

  return { data: computed(() => contenus.value[langue]!) }
}

/** Références d'un domaine. Leur seule lectrice est sa page, qui les embarque. */
export function useReferences(domaine: string) {
  const langue = useI18n().locale.value
  return useAsyncData(
    `references-${langue}-${domaine}`,
    () => $fetch<Equipment[]>('/api/references', { query: { locale: langue, domaine } }),
    { default: () => [] },
  )
}

/** Coordonnées et informations de marque, issues de la runtime config. */
export function useSiteInfo() {
  const { public: cfg } = useRuntimeConfig()
  const { t } = useI18n()

  return {
    ...cfg,
    /** Numéro principal formaté pour l'affichage. */
    phoneDisplay: '(+228) 90 10 85 10',
    phoneSecondaryDisplay: '(+228) 97 80 08 80',
    whatsappUrl: `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(
      t('common.whatsappMessage'),
    )}`,
    hours: [
      { days: t('common.hoursWeek'), time: t('common.hoursWeekTime') },
      { days: t('common.hoursSunday'), time: t('common.hoursSundayTime') },
    ],
  }
}
