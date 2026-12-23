/**
 * Le code du site perdu en entier : `reprise.client.ts` n'est pas arrivé non
 * plus. Un navigateur ne redemande jamais un fichier perdu ; la page restait
 * donc inerte et sans mise en forme — menu fermé, formulaire muet — même
 * réseau revenu.
 *
 * Ces quelques lignes voyagent dans la page et redemandent le code et la
 * feuille de style, de moins en moins souvent, jusqu'à les recevoir. Sans
 * recharger : ce qui a été saisi entre-temps reste. Leur empreinte entre
 * d'elle-même dans la CSP (`modules/csp-empreintes.ts`).
 *
 * Ne pas ajouter `strict-dynamic` à cette CSP : une balise injectée, refusée
 * aujourd'hui, serait alors recréée par ces lignes et acceptée.
 */
const REDEMANDER = `
addEventListener('error', ({ target: perdu }) => {
  if (perdu.type !== 'module' && perdu.rel !== 'stylesheet') return
  const attente = perdu.attente || 1000
  setTimeout(() => {
    const neuf = document.createElement(perdu.tagName)
    for (const { name, value } of perdu.attributes) neuf.setAttribute(name, value)
    neuf.attente = Math.min(attente * 2, 15000)
    perdu.replaceWith(neuf)
  }, attente)
}, true)
`

export default defineNuxtPlugin({
  name: 'reprise-code',
  setup() {
    useHead({ script: [{ key: 'reprise', innerHTML: REDEMANDER.trim().replace(/\n\s*/g, '\n') }] })
  },
})
