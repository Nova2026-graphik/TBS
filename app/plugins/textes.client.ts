/**
 * Textes du site : la page ne démarre pas sans eux.
 *
 * `@nuxtjs/i18n` télécharge les textes avant de rendre la page interactive et
 * passe outre s'ils n'arrivent pas. Un seul fichier perdu, et la page déjà
 * affichée laissait place à une page d'erreur remplie de clés brutes
 * (`error.serverTitle`), sans retour possible.
 *
 * On insiste donc. D'ici là, la page rendue au build reste à l'écran, et ses
 * liens fonctionnent.
 */
const PREMIERE_ATTENTE_MS = 500
const ATTENTE_MAX_MS = 15_000

export default defineNuxtPlugin({
  name: 'textes',
  dependsOn: ['i18n:plugin:route-locale-detect'],

  async setup(nuxtApp) {
    const { $i18n, $router } = nuxtApp
    const manquants = () => !Object.keys($i18n.getLocaleMessage($i18n.locale.value)).length

    for (let attente = PREMIERE_ATTENTE_MS; manquants(); attente = Math.min(attente * 2, ATTENTE_MAX_MS)) {
      await new Promise(resolve => setTimeout(resolve, attente))
      // Pendant l'hydratation, le module refuse de redemander une langue.
      nuxtApp.isHydrating = false
      await $i18n.loadLocaleMessages($i18n.locale.value)
      nuxtApp.isHydrating = true
    }

    // Changement de langue : la page visée, chargée en entier, a ses textes.
    $router.beforeResolve((to) => {
      if (!manquants()) return
      window.location.assign(to.fullPath)
      return false
    })
  },
})
