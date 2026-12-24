/**
 * POST /api/quotes — enregistrement d'une demande de devis.
 *
 * Défenses en place :
 *  - validation stricte (Zod) et normalisation avant écriture ;
 *  - champ piège `company` : rempli = robot, on renvoie 200 sans écrire ;
 *  - délai minimum de remplissage (`elapsedMs`) ;
 *  - limitation de débit par empreinte d'IP — cf. `utils/empreinteIp.ts` —,
 *    comptée en base sur une fenêtre glissante d'une heure, et sur une IP qui
 *    n'est lue dans un en-tête que derrière un proxy déclaré de confiance,
 *    cf. `utils/clientIp.ts` ;
 *  - envoi répété reconnu et rendu sans seconde écriture. Le quota, cette
 *    recherche et l'écriture se font d'un bloc, sans quoi des envois
 *    simultanés passent tous — cf. `utils/quoteAdmission.ts` ;
 *  - accusés de réception plafonnés par adresse et par jour — cf.
 *    `utils/quoteGuards.ts`.
 *
 * Sans base de données, la demande est journalisée côté serveur et la
 * réponse reste un succès : le formulaire ne casse jamais en production.
 *
 * Une fois la demande acquise, l'équipe est alertée par e-mail et le
 * demandeur reçoit un accusé de réception. L'envoi est borné dans le temps et
 * ne peut jamais faire échouer la requête — cf. `utils/quoteNotification.ts`.
 */
import { useDb } from '../database/client'
import { empreinteVisiteur } from '../utils/empreinteIp'
import { admettreDevis } from '../utils/quoteAdmission'
import type { Admission } from '../utils/quoteAdmission'
import { countAcknowledgements, shouldAcknowledge } from '../utils/quoteGuards'
import { notifyQuote } from '../utils/quoteNotification'
import { isQuoteRateLimited } from '../utils/rateLimit'
import { formatIssues, looksAutomated, quoteSchema } from '../utils/quoteValidation'

/**
 * Les champs propres à la branche précèdent le besoin, une ligne chacun.
 * Vides ou absents, le message est rendu tel quel.
 */
function avecDetails(message: string, details?: Record<string, string>): string {
  const lignes = Object.entries(details ?? {})
    .filter(([, v]) => v.length > 0)
    .map(([k, v]) => `${k} : ${v}`)
  return lignes.length ? [...lignes, '', message].join('\n') : message
}

function tropDeDemandes() {
  return createError({
    statusCode: 429,
    message: 'Trop de demandes. Réessayez dans une heure ou appelez-nous.',
  })
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const body = await readBody(event)
  const parsed = quoteSchema.safeParse(body)

  if (!parsed.success) {
    throw createError({
      statusCode: 422,
      message: 'Formulaire invalide',
      // Format compact { champ: message } directement exploitable par le front.
      data: { errors: formatIssues(parsed.error) },
    })
  }

  const payload = parsed.data

  // Robot : champ piège rempli, ou formulaire envoyé trop vite. On renvoie un
  // succès silencieux pour ne pas renseigner l'attaquant.
  if (looksAutomated(payload)) {
    return { ok: true, id: null }
  }

  const db = useDb()

  /**
   * Sans adresse fiable, la demande passe sans être comptée : ranger tous les
   * anonymes sous une même clé reviendrait à les faire se limiter les uns les
   * autres, et un seul robot suffirait à fermer le formulaire à tout le monde.
   * Le piège et le délai minimum restent en place pour ce cas.
   */
  const ipHash = empreinteVisiteur(event)
  const limit = Number(config.quoteRateLimitPerHour || 10)

  // Premier tri, à peu de frais. Le compte qui décide est celui d'`admettreDevis`.
  if (ipHash && (await isQuoteRateLimited(db, ipHash, limit)).limited) throw tropDeDemandes()

  const record = {
    name: payload.name,
    phone: payload.phone,
    email: payload.email || null,
    branch: payload.branch,
    requestType: payload.requestType,
    eventDate: payload.eventDate || null,
    guestCount: payload.guestCount ?? null,
    location: payload.location || null,
    message: avecDetails(payload.message, payload.details),
    ipHash,
    userAgent: getRequestHeader(event, 'user-agent')?.slice(0, 400) ?? null,
  }

  let id: string | null = null
  let persisted = false

  if (db) {
    let admission: Admission
    try {
      admission = await admettreDevis(db, record, limit)
    }
    catch (error) {
      console.error('[devis] écriture impossible :', error)
      throw createError({
        statusCode: 500,
        message: 'Envoi impossible pour l\'instant. Appelez-nous au (+228) 90 10 85 10.',
      })
    }

    if (admission.etat === 'quota') throw tropDeDemandes()

    // Envoi répété — double clic, nouvel essai après une connexion coupée : la
    // demande est déjà là, on la rend sans la notifier une seconde fois.
    if (admission.etat === 'doublon') {
      return { ok: true, id: admission.id, persisted: true, notified: false, duplicate: true }
    }

    id = admission.id
    persisted = true
  }
  else {
    // Pas de base configurée : on trace pour que la demande ne soit pas perdue,
    // même si l'e-mail ne part pas non plus.
    console.info('[devis] nouvelle demande (hors base) :', {
      ...record,
      ipHash: undefined,
    })
  }

  /**
   * L'accusé ne part que sous les plafonds de `quoteGuards.ts`. Sans base,
   * rien ne permet de compter : on garde le comportement d'avant. Une erreur
   * de comptage, elle, retient l'accusé — c'est une politesse, pas le service,
   * et c'est lui qu'un abus viserait.
   */
  let acknowledge = Boolean(record.email)
  if (db && record.email) {
    try {
      acknowledge = shouldAcknowledge(await countAcknowledgements(db, record.email))
      if (!acknowledge) console.warn('[devis] plafond d\'accusés atteint : accusé non envoyé')
    }
    catch (error) {
      acknowledge = false
      console.error('[devis] comptage des accusés impossible, accusé retenu :', error)
    }
  }

  // L'envoi est attendu — chaque message est plafonné à 8 s — pour que la
  // réponse dise la vérité sur la notification. Il ne lève jamais : la demande
  // est acquise, elle ne doit pas être perdue pour un prestataire mal luné.
  const notification = await notifyQuote({
    notice: {
      name: record.name,
      phone: record.phone,
      email: record.email,
      branch: record.branch,
      requestType: record.requestType,
      eventDate: record.eventDate,
      guestCount: record.guestCount,
      location: record.location,
      message: record.message,
      persisted,
      receivedAt: new Date(),
    },
    notifyEmail: config.notifyEmail,
    transport: config.mail,
    acknowledge,
    contact: {
      phonePrimary: config.public.phonePrimary,
      phoneSecondary: config.public.phoneSecondary,
      whatsapp: config.public.whatsapp,
      siteUrl: config.public.siteUrl,
    },
  })

  if (notification.sent.length) {
    console.info('[devis] notification envoyée :', notification.sent.join(', '))
  }
  if (notification.failed.configuration) {
    console.warn('[devis] notification non configurée :', notification.failed.configuration)
  }
  else if (Object.keys(notification.failed).length) {
    console.error('[devis] notification en échec :', notification.failed)
  }

  return { ok: true, id, persisted, notified: notification.sent.length > 0 }
})
