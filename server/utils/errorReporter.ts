/**
 * Signalement des erreurs serveur.
 *
 * `console.error` était le seul dispositif, et personne ne lit les journaux
 * d'un hébergement mutualisé. Une panne de `/api/quotes` se traduit par des
 * devis perdus, en silence — exactement ce qu'il faut éviter.
 *
 * Deux règles tiennent ce module :
 *
 *  - **rien de personnel ne sort.** Le corps de la requête n'est jamais lu, la
 *    chaîne de requête est retirée du chemin, et les en-têtes ne sont pas
 *    joints. Une alerte sur une demande de devis ne doit pas republier la
 *    demande ;
 *  - **on n'inonde pas.** Une même panne se répète des centaines de fois par
 *    minute ; une signature d'erreur ne déclenche qu'une alerte par fenêtre.
 */

/** Délai minimal entre deux alertes portant la même signature. */
export const ALERT_WINDOW_MS = 15 * 60 * 1000

/** Au-delà, ce n'est plus une erreur serveur mais une requête mal formée. */
const SERVER_ERROR_THRESHOLD = 500

export interface ErrorContext {
  method?: string
  path?: string
  statusCode?: number
}

export interface ErrorReport {
  /** Regroupe les occurrences d'une même panne. */
  signature: string
  statusCode: number
  method: string
  /** Chemin sans chaîne de requête : elle peut porter des données saisies. */
  path: string
  message: string
  /** Pile tronquée — de quoi situer, pas de quoi tout relire. */
  stack?: string
  at: string
}

/**
 * `true` si l'erreur mérite une alerte. Les 4xx sont le fait du client — une
 * validation refusée, une page absente — et n'apprennent rien sur la santé du
 * service.
 */
export function isReportable(statusCode: number | undefined): boolean {
  return (statusCode ?? SERVER_ERROR_THRESHOLD) >= SERVER_ERROR_THRESHOLD
}

/** Construit un rapport sans donnée personnelle. */
export function buildErrorReport(
  error: unknown,
  context: ErrorContext = {},
  now = new Date(),
): ErrorReport {
  const err = error as { statusCode?: number, message?: string, stack?: string }
  const statusCode = context.statusCode ?? err?.statusCode ?? SERVER_ERROR_THRESHOLD
  const message = err?.message ?? String(error)
  const path = (context.path ?? '').split('?')[0] ?? ''
  const method = context.method ?? 'GET'

  return {
    signature: `${statusCode} ${method} ${path} ${message}`.slice(0, 200),
    statusCode,
    method,
    path,
    message: message.slice(0, 500),
    stack: err?.stack?.split('\n').slice(0, 8).join('\n'),
    at: now.toISOString(),
  }
}

/**
 * Signatures retenues au plus par une fenêtre d'alertes.
 *
 * La carte se remplit de ce que l'extérieur envoie : un chemin inconnu, une
 * violation de CSP inventée. Son ancienne purge parcourait **toute** la carte
 * à chaque nouvelle signature dès 500 entrées, sans rien pouvoir retirer tant
 * que les entrées avaient moins d'un quart d'heure : un coût quadratique.
 * Mesuré le 16 décembre 2026 sur le site compilé — deux mille rapports CSP de
 * cent violations inventées chacun ont tenu le processus à 100 % de CPU, la
 * mémoire est passée de 117 à 318 Mo, et `/api/health` a mis onze secondes à
 * répondre. Un déni de service à la portée d'un script de dix lignes.
 *
 * Désormais la carte a un plafond : pleine, elle se purge au plus une fois par
 * minute, et une signature nouvelle qui ne trouve pas de place est ignorée.
 * Coût et mémoire sont bornés quoi qu'on envoie.
 */
export const MAX_SIGNATURES = 1000

/** Intervalle minimal entre deux purges d'une fenêtre pleine. */
const PURGE_INTERVAL_MS = 60 * 1000

export interface AlertWindow {
  /** `true` si cette signature n'a pas déjà déclenché une alerte récemment. */
  shouldAlert: (signature: string, now?: number) => boolean
  /** Remet la fenêtre à zéro — utile aux tests. */
  reset: () => void
  /** Signatures retenues — utile aux tests. */
  size: () => number
}

/**
 * Une fenêtre d'alertes indépendante.
 *
 * Les erreurs serveur et les rapports CSP en ont chacun une : une inondation
 * de rapports inventés ne doit pas occuper la place des vraies pannes, ni les
 * faire taire.
 */
export function createAlertWindow(maxSignatures = MAX_SIGNATURES): AlertWindow {
  const lastAlertBySignature = new Map<string, number>()
  let lastPurge = Number.NEGATIVE_INFINITY

  function purge(now: number): void {
    for (const [key, at] of lastAlertBySignature) {
      if (now - at >= ALERT_WINDOW_MS) lastAlertBySignature.delete(key)
    }
  }

  return {
    shouldAlert(signature, now = Date.now()) {
      const previous = lastAlertBySignature.get(signature)
      if (previous !== undefined && now - previous < ALERT_WINDOW_MS) return false

      if (previous === undefined && lastAlertBySignature.size >= maxSignatures) {
        if (now - lastPurge >= PURGE_INTERVAL_MS) {
          lastPurge = now
          purge(now)
        }
        // Toujours pleine : on ne grandit pas, on se tait.
        if (lastAlertBySignature.size >= maxSignatures) return false
      }

      lastAlertBySignature.set(signature, now)
      return true
    },
    reset() {
      lastAlertBySignature.clear()
      lastPurge = Number.NEGATIVE_INFINITY
    },
    size: () => lastAlertBySignature.size,
  }
}

/** Fenêtre des erreurs serveur. */
const serverErrors = createAlertWindow()

/** `true` si cette signature d'erreur n'a pas déjà déclenché une alerte récemment. */
export function shouldAlert(signature: string, now = Date.now()): boolean {
  return serverErrors.shouldAlert(signature, now)
}

/** Remet le compteur d'alertes à zéro — utile aux tests. */
export function resetAlertWindow(): void {
  serverErrors.reset()
  alertEmails.reset()
}

/**
 * Courriels d'alerte au plus par heure, toutes signatures confondues.
 *
 * La fenêtre par signature n'empêche pas mille signatures différentes : un
 * chemin varié à chaque requête qui finirait en 500 enverrait mille courriels,
 * viderait le quota quotidien du prestataire — celui des notifications de
 * devis — et noierait la boîte de l'équipe. Au-delà du budget, l'erreur reste
 * journalisée ; seul le courriel saute.
 */
export const MAX_ALERT_EMAILS_PER_HOUR = 12

export interface Budget {
  /** `true` et consomme une unité s'il en reste dans la fenêtre glissante. */
  take: (now?: number) => boolean
  reset: () => void
}

export function createBudget(limit: number, windowMs: number): Budget {
  let taken: number[] = []
  return {
    take(now = Date.now()) {
      taken = taken.filter(at => now - at < windowMs)
      if (taken.length >= limit) return false
      taken.push(now)
      return true
    },
    reset() {
      taken = []
    },
  }
}

const alertEmails = createBudget(MAX_ALERT_EMAILS_PER_HOUR, 60 * 60 * 1000)

/** `true` si un courriel d'alerte peut encore partir dans l'heure. */
export function takeAlertEmail(now = Date.now()): boolean {
  return alertEmails.take(now)
}

/** Ligne unique, greppable, écrite même sans prestataire d'envoi configuré. */
export function formatLogLine(report: ErrorReport): string {
  return `[erreur] ${report.statusCode} ${report.method} ${report.path} — ${report.message}`
}

/** Corps de l'alerte envoyée à l'équipe technique. */
export function formatAlertBody(report: ErrorReport, siteUrl: string): string {
  return [
    `${report.statusCode} sur ${report.method} ${report.path}`,
    '',
    report.message,
    '',
    report.stack ?? '(pas de pile)',
    '',
    `Site : ${siteUrl}`,
    `Survenue le ${report.at}`,
    '',
    `Alerte unique par tranche de ${ALERT_WINDOW_MS / 60000} minutes pour une même erreur.`,
  ].join('\n')
}
