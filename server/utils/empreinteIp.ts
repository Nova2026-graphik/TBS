/**
 * Empreinte de l'adresse d'un visiteur, pour compter ses envois sans la garder.
 *
 * Un SHA-256 nu ne cache rien ici. Il n'existe que quatre milliards d'adresses
 * IPv4 : les essayer toutes prend moins de deux heures à un seul cœur, en
 * JavaScript — vérifié le 23 décembre 2026 — et une fraction de seconde à une
 * carte graphique. Qui aurait obtenu la table des devis en retrouvait donc les
 * adresses, alors que la politique de confidentialité annonce une empreinte
 * « irréversible ».
 *
 * D'où une clé, que la base ne contient pas. Elle dérive de secrets que le
 * serveur possède déjà, ce qui évite une variable de plus à renseigner :
 *
 *  - `CRON_SECRET` : c'est lui qui protège si seule l'URL de la base a fui ;
 *  - l'URL de la base, mot de passe compris : toujours présente quand une
 *    empreinte s'écrit, elle protège une sauvegarde ou un export égarés.
 *
 * Le mot de passe d'administration n'y entre pas, volontairement : une
 * empreinte dont on connaît l'adresse permettrait de l'essayer hors ligne, ce
 * que `adminSession.ts` s'applique à empêcher.
 *
 * Changer l'un de ces secrets change les empreintes. C'est sans conséquence :
 * elles ne servent qu'une heure, et `quoteRetention.ts` les efface ensuite.
 */
import { createHash, createHmac, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'
import { resolveConnectionString } from '../database/client'
import { getClientIp, parseTrustedProxy, rateLimitSubject } from './clientIp'

/**
 * Sans aucun secret, il n'y a pas de base non plus : l'empreinte ne quitte pas
 * la mémoire du processus, et une clé tirée au démarrage suffit.
 */
const cleEphemere = randomBytes(32)

/** Clé d'empreinte tirée des secrets disponibles. */
export function cleEmpreinte(secrets: readonly (string | undefined)[]): Buffer {
  const connus = secrets.filter(secret => Boolean(secret))
  if (connus.length === 0) return cleEphemere

  return createHash('sha256').update(['tbs-empreinte-ip-v1', ...connus].join('\0')).digest()
}

/** Empreinte de l'adresse — pour une IPv6, de son préfixe /64, cf. `rateLimitSubject`. */
export function empreinteIp(ip: string, cle: Buffer): string {
  return createHmac('sha256', cle).update(rateLimitSubject(ip)).digest('hex')
}

/**
 * Empreinte de l'auteur d'une requête, ou `null` quand son adresse n'est pas
 * connue de façon fiable — cf. `getClientIp`. À l'appelant de décider alors.
 */
export function empreinteVisiteur(event: H3Event): string | null {
  const { security } = useRuntimeConfig()
  const ip = getClientIp(event, {
    trustedProxy: parseTrustedProxy(security.trustedProxy),
    hops: Number(security.trustedProxyHops || 1),
  })

  return ip && empreinteIp(ip, cleEmpreinte([process.env.CRON_SECRET, resolveConnectionString()]))
}
