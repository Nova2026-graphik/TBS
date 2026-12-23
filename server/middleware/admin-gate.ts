/**
 * Sans mot de passe configuré, `/admin` n'existe pas — page comprise.
 *
 * La garde des routes `/api/admin/*` suffisait à protéger les données, mais
 * l'écran se serait affiché, vide, en promettant un espace inaccessible. Mieux
 * vaut une page introuvable : rien à deviner, rien à chercher.
 *
 * Ce middleware ne couvre que des routes rendues à la volée — `/admin` est
 * explicitement exclu du pré-rendu.
 *
 * Le routeur de Vue ignore la casse ; cette garde et la règle de route qui
 * pose `noindex`, non. `/ADMIN` affichait donc l'écran en passant à côté des
 * deux : elle est ramenée à l'adresse que tout le monde reconnaît.
 */
import { adminPassword } from '../utils/requireAdmin'

export default defineEventHandler((event) => {
  const path = event.path.split('?')[0] ?? ''
  const canonique = path.toLowerCase()
  if (canonique !== '/admin' && !canonique.startsWith('/admin/')) return

  if (!adminPassword()) {
    throw createError({ statusCode: 404, message: 'Page introuvable' })
  }

  if (path !== canonique) {
    return sendRedirect(event, canonique + event.path.slice(path.length), 301)
  }
})
