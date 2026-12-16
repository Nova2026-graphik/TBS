/**
 * DELETE /api/admin/session — fermeture de session.
 *
 * Effacer le cookie ne suffit pas : le jeton est sans état et restait valable
 * jusqu'à son expiration, pour quiconque en avait gardé une copie. Il est
 * donc inscrit comme révoqué — cf. `utils/adminRevocation.ts`.
 */
import { useDb } from '../../database/client'
import { revokeSession } from '../../utils/adminRevocation'
import { SESSION_COOKIE_DEV, tokenExpiry, verifySessionToken } from '../../utils/adminSession'
import { adminCookieName, requireAdminEnabled } from '../../utils/requireAdmin'

export default defineEventHandler(async (event) => {
  const password = requireAdminEnabled()
  const name = adminCookieName()
  const token = getCookie(event, name)

  const db = useDb()
  const expiresAt = tokenExpiry(token)
  if (db && token && expiresAt && verifySessionToken(token, password)) {
    await revokeSession(db, token, expiresAt)
  }

  deleteCookie(event, name, { path: '/', secure: !import.meta.dev, httpOnly: true, sameSite: 'strict' })
  // Ancien nom, d'avant le préfixe `__Host-` : on ne laisse rien traîner.
  if (name !== SESSION_COOKIE_DEV) deleteCookie(event, SESSION_COOKIE_DEV, { path: '/' })

  return { ok: true }
})
