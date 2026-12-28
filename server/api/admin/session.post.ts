/**
 * POST /api/admin/session — ouverture de session.
 *
 * Limité en débit par adresse : sans cela, un mot de passe unique se casse à
 * l'essai. Le refus ne distingue jamais « mot de passe faux » de « aucun mot
 * de passe fourni ».
 *
 * Le compte est tenu en base — partagé par toutes les instances — et ne
 * retient que les **échecs**. En mémoire, il ne valait rien en serverless ; et
 * en comptant aussi les réussites, dix connexions légitimes dans l'heure
 * verrouillaient l'accès à qui s'en sert normalement.
 *
 * La tentative se réserve **avant** la vérification et se rend en cas de
 * succès : notée après coup, elle laissait passer tout ce qui arrivait en même
 * temps — cf. `reserveAdminAttempt`.
 */
import { z } from 'zod'
import {
  createSessionToken,
  isPasswordValid,
  SESSION_TTL_MS,
} from '../../utils/adminSession'
import { useDb } from '../../database/client'
import { empreinteVisiteur } from '../../utils/empreinteIp'
import { reserveAdminAttempt } from '../../utils/rateLimit'
import { adminCookieName, requireAdminEnabled } from '../../utils/requireAdmin'

/** Dix essais par heure et par adresse : large pour un humain, court pour un robot. */
const MAX_ATTEMPTS_PER_HOUR = 10

const schema = z.object({ password: z.string().min(1).max(200) })

export default defineEventHandler(async (event) => {
  const password = requireAdminEnabled()

  // Sans adresse fiable, un seul quota pour tous : ici, mieux vaut un accès
  // fermé qu'une porte sans limite.
  const key = `admin:${(empreinteVisiteur(event) ?? 'inconnue').slice(0, 32)}`

  const tentative = await reserveAdminAttempt(useDb(), key, MAX_ATTEMPTS_PER_HOUR)
  if (tentative.limited) {
    throw createError({
      statusCode: 429,
      message: 'Trop de tentatives. Réessayez dans une heure.',
    })
  }

  const parsed = schema.safeParse(await readBody(event))
  if (!parsed.success || !isPasswordValid(parsed.data.password, password)) {
    throw createError({ statusCode: 401, message: 'Mot de passe incorrect' })
  }

  await tentative.release()

  const expiresAt = Date.now() + SESSION_TTL_MS
  setCookie(event, adminCookieName(), createSessionToken(password, expiresAt), {
    httpOnly: true,
    sameSite: 'strict',
    secure: !import.meta.dev,
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  })

  return { ok: true, expiresAt }
})
