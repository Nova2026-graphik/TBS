/**
 * Garde d'accès de l'espace de suivi.
 *
 * Deux refus, volontairement distincts :
 *
 *  - **404** quand aucun mot de passe valable n'est configuré. L'espace
 *    n'existe pas ; inutile d'annoncer à un visiteur qu'il existe une porte
 *    ailleurs ;
 *  - **401** quand le jeton manque, ne vaut rien, ou a été révoqué par une
 *    déconnexion.
 *
 * **Un mot de passe faible ferme l'espace.** Il n'était jusqu'ici qu'un
 * avertissement au journal, que personne ne lit : un `tbs2026` aurait gardé
 * les demandes de devis — noms, téléphones, adresses — derrière une
 * formalité. L'espace répond désormais 404, comme sans mot de passe, et le
 * journal dit pourquoi.
 */
import type { H3Event } from 'h3'
import { useDb } from '../database/client'
import { isSessionRevoked } from './adminRevocation'
import {
  isAdminEnabled,
  passwordWeakness,
  sessionCookieName,
  verifySessionToken,
} from './adminSession'

let warned = false

/** Mot de passe configuré et acceptable, ou `null` si l'espace est fermé. */
export function adminPassword(): string | null {
  const password = useRuntimeConfig().admin?.password
  if (!isAdminEnabled(password)) return null

  const weakness = passwordWeakness(password)
  if (weakness) {
    if (!warned) {
      warned = true
      console.error(
        `[admin] espace fermé : NUXT_ADMIN_PASSWORD refusé (${weakness}). `
        + 'Choisissez au moins douze caractères, sans mot évident en tête.',
      )
    }
    return null
  }

  return password
}

/** Nom du cookie de session pour ce serveur. */
export function adminCookieName(): string {
  return sessionCookieName(import.meta.dev)
}

/** Lève 404 si l'espace est fermé ; renvoie le mot de passe sinon. */
export function requireAdminEnabled(): string {
  const password = adminPassword()
  if (!password) {
    throw createError({ statusCode: 404, message: 'Page introuvable' })
  }
  return password
}

/** Lève 404, 401 ou 503 ; ne rend la main que si la requête est authentifiée. */
export async function requireAdmin(event: H3Event): Promise<void> {
  const password = requireAdminEnabled()
  const token = getCookie(event, adminCookieName())

  if (!token || !verifySessionToken(token, password)) {
    throw createError({ statusCode: 401, message: 'Session expirée' })
  }

  const db = useDb()
  if (!db) return

  let revoked: boolean
  try {
    revoked = await isSessionRevoked(db, token)
  }
  catch (error) {
    console.error('[admin] vérification de révocation impossible :', error)
    throw createError({ statusCode: 503, message: 'Service momentanément indisponible' })
  }

  if (revoked) throw createError({ statusCode: 401, message: 'Session expirée' })
}
