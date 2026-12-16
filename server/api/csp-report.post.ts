/**
 * POST /api/csp-report — point de collecte des violations de la politique.
 *
 * Le navigateur y poste tout seul, sans que rien du site ne l'appelle. Quatre
 * précautions en découlent :
 *
 *  - **rien n'est cru.** L'adresse est publique et accepte n'importe quel
 *    corps ; ce qui n'est pas un rapport est ignoré en silence, et ce qui en
 *    est un est nettoyé avant d'atteindre le journal (`cspReport.ts`) ;
 *  - **on n'inonde pas.** Une page cassée produit la même violation à chaque
 *    visite ; la fenêtre d'alertes n'en retient qu'une par quart d'heure et
 *    par signature, dans une carte **bornée** et distincte de celle des
 *    erreurs serveur — des rapports inventés ne font pas taire les vraies
 *    pannes ;
 *  - **on ne lit pas l'illimité.** La taille est contrôlée avant la lecture,
 *    ici et dans `server/middleware/api-guard.ts` ;
 *  - **rien de personnel ne sort.** Les URL sont réduites à leur chemin, la
 *    chaîne de requête retirée.
 *
 * La réponse est un 204 dans tous les cas : le navigateur n'attend rien, et
 * distinguer les corps valides des autres renseignerait qui sonde l'adresse.
 */
import { parseCspReport, formatViolation, violationSignature } from '../utils/cspReport'
import { createAlertWindow } from '../utils/errorReporter'

/** Au-delà, ce n'est plus un rapport de violation. */
const MAX_BODY_BYTES = 16_384

/** Fenêtre propre aux violations — cf. l'en-tête. */
const violations = createAlertWindow()

/** JSON permissif : un corps illisible n'est pas une erreur, c'est du bruit. */
function lireJson(source: string): unknown {
  try {
    return JSON.parse(source)
  }
  catch {
    return null
  }
}

export default defineEventHandler(async (event) => {
  setResponseStatus(event, 204)

  // La longueur annoncée suffit à écarter un corps démesuré sans le lire.
  const annoncee = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (annoncee > MAX_BODY_BYTES) return null

  const brut = await readRawBody(event, 'utf8').catch(() => null)

  if (brut && brut.length <= MAX_BODY_BYTES) {
    for (const violation of parseCspReport(lireJson(brut))) {
      if (violations.shouldAlert(violationSignature(violation))) {
        console.warn(formatViolation(violation))
      }
    }
  }

  return null
})
