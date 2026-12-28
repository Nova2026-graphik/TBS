/**
 * Textes du site, téléchargés en même temps que le code.
 *
 * Le navigateur ne les découvrait qu'une fois le code reçu et exécuté : un
 * aller-retour de plus avant que la page ne réponde. Priorité basse, pour ne
 * rien prendre aux photos ni aux styles.
 *
 * Les deux constantes sont inscrites au build par `@nuxtjs/i18n` et ne font pas
 * partie de son interface publique : si elles disparaissent, la page se passe
 * du préchargement.
 */
declare const __I18N_SERVER_ROUTE__: string | undefined
declare const __I18N_LOCALE_HASHES__: Record<string, string> | undefined

export default defineNuxtPlugin({
  name: 'textes-prechargement',
  dependsOn: ['i18n:plugin:route-locale-detect'],

  setup({ $i18n }) {
    if (typeof __I18N_SERVER_ROUTE__ === 'undefined' || typeof __I18N_LOCALE_HASHES__ === 'undefined') return
    const langue = $i18n.locale.value

    useHead({
      link: [{
        rel: 'preload',
        as: 'fetch',
        crossorigin: 'anonymous',
        fetchpriority: 'low',
        href: `${__I18N_SERVER_ROUTE__}/${__I18N_LOCALE_HASHES__[langue]}/${langue}/messages.json`,
      }],
    })
  },
})
