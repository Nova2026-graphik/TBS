/**
 * Contenu du site, demandé d'avance là où la page ne l'embarque pas.
 *
 * Un article ou une page légale n'en a pas l'usage, mais presque tous leurs
 * liens mènent à une page qui en a besoin. On le demande donc quand le premier
 * d'entre eux devient visible, au moment où Nuxt charge le code de la page
 * visée : le clic n'attend rien. Ailleurs, il est déjà là.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const demandees = new Set<string>()

  nuxtApp.hook('link:prefetch', () => {
    const langue = nuxtApp.$i18n.locale.value
    if (demandees.has(langue)) return
    demandees.add(langue)

    onNuxtReady(() => {
      // Un échec ici ne coûte rien : la page visée redemandera.
      nuxtApp.runWithContext(() => chargerContenu(langue)).catch(() => {})
    })
  })
})
