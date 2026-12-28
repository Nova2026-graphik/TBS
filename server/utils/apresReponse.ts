/**
 * Laisse finir un travail une fois la réponse partie.
 *
 * Sur un serveur permanent, il n'y a rien à faire : le processus vit. Vercel,
 * lui, met l'instance en pause dès qu'elle a répondu, et ce qui restait à
 * faire s'arrête là où il en était — un courriel d'alerte, par exemple, au
 * milieu de sa connexion.
 *
 * `event.waitUntil` de Nitro ne suffit pas : le préréglage `vercel` ne le
 * relie pas à la plate-forme (nitropack 2.14), la promesse est rangée et
 * personne ne l'attend. On s'adresse donc au contexte de requête que Vercel
 * expose, comme le fait sa propre bibliothèque, `@vercel/functions` — une
 * ligne ne justifiait pas la dépendance.
 */
const CONTEXTE_VERCEL = Symbol.for('@vercel/request-context')

interface ContexteVercel {
  get?: () => { waitUntil?: (travail: Promise<unknown>) => void } | undefined
}

export function apresReponse(travail: Promise<unknown>): void {
  const contexte = (globalThis as { [CONTEXTE_VERCEL]?: ContexteVercel })[CONTEXTE_VERCEL]
  contexte?.get?.()?.waitUntil?.(travail)
}
