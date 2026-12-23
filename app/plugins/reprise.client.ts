/**
 * Un fichier de code perdu au chargement ne coûte plus la page.
 *
 * Nuxt remplaçait alors la page — affichée, lisible — par une page d'erreur :
 * sur un réseau mobile, une coupure d'une seconde suffisait.
 *
 * On garde donc la page rendue au build, dont les liens fonctionnent, et on
 * recharge dès que le site répond de nouveau. Une fois par minute au plus : si
 * le fichier manque toujours, la page reste telle quelle.
 */
const ATTENTE_MAX_MS = 15_000
const PAUSE_MS = 60_000

const siteJoignable = () =>
  fetch(window.location.href, { method: 'HEAD', cache: 'no-store' }).then(reponse => reponse.ok, () => false)

export default defineNuxtPlugin({
  name: 'reprise',
  // Avant le routeur, qui demande le code de la page dès son installation.
  order: -30,

  setup(nuxtApp) {
    let codePerdu = false
    let reprise: Promise<void> | undefined

    async function recharger() {
      for (let attente = 1_000; !await siteJoignable(); attente = Math.min(attente * 2, ATTENTE_MAX_MS)) {
        await new Promise(resolve => setTimeout(resolve, attente))
      }
      reloadNuxtApp({ ttl: PAUSE_MS })
      await new Promise(() => {})
    }

    const reprendre = () => {
      if (codePerdu) return reprise ??= recharger()
    }

    nuxtApp.hook('app:chunkError', () => {
      codePerdu ||= !!nuxtApp.isHydrating
    })
    // Nuxt attend la fin de ces deux étapes avant, respectivement, de rendre
    // la page interactive et d'afficher la page d'erreur.
    nuxtApp.hook('app:created', reprendre)
    nuxtApp.hook('app:error', reprendre)
  },
})
