/**
 * Repli sur la photo d'origine quand l'optimiseur d'images refuse.
 *
 * Sur Vercel, l'optimiseur a un quota mensuel. Une fois celui-ci épuisé, il
 * répond 402 à toute image qui n'est pas déjà en cache, et la page n'affiche
 * plus que des textes de remplacement. Les originaux, eux, sont de simples
 * fichiers : plus lourds, mais toujours là.
 */
export default defineNuxtPlugin(() => {
  function secourir(image: HTMLImageElement) {
    const origine = imageOrigine(image.currentSrc || image.src)
    if (!origine) return
    image.removeAttribute('srcset')
    image.src = origine
  }

  // L'événement `error` d'une image ne remonte pas : on l'écoute en capture.
  document.addEventListener('error', (event) => {
    if (event.target instanceof HTMLImageElement) secourir(event.target)
  }, true)

  // Les premières images ont pu échouer avant l'arrivée de ce code.
  for (const image of document.images) {
    if (image.complete && !image.naturalWidth) secourir(image)
  }
})
