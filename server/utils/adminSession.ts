/**
 * Session de l'espace de suivi des devis.
 *
 * Un seul secret partagé, pas de comptes : l'écran sert à deux ou trois
 * personnes chez TBS, et gérer des utilisateurs coûterait plus cher que le
 * problème ne vaut. Le mot de passe n'est jamais stocké ni transmis en
 * clair au-delà de l'envoi du formulaire ; le navigateur ne garde qu'un jeton
 * signé, sans droit de le forger.
 *
 * Rien de maison dans la cryptographie : HMAC-SHA256 sur une date
 * d'expiration, comparaison à temps constant. La clé dérive du mot de passe,
 * ce qui évite une seconde variable d'environnement — et fait qu'un
 * changement de mot de passe déconnecte tout le monde, ce qui est le
 * comportement attendu.
 *
 * La dérivation passe par **scrypt**, pas par un simple HMAC. Un jeton est
 * une date suivie de sa signature : qui en tient un — cookie volé sur un poste
 * partagé, capture d'écran des outils de développement — pouvait essayer des
 * mots de passe hors ligne, au rythme de plusieurs millions par seconde pour
 * un SHA-256, puis forger des sessions à volonté une fois le bon trouvé.
 * scrypt coûte ~80 ms et 32 Mo par essai : la même attaque devient environ
 * cent mille fois plus lente. Le serveur, lui, ne paie ce prix qu'une fois
 * par instance — la clé est gardée en mémoire.
 *
 * **Sans `NUXT_ADMIN_PASSWORD`, l'espace n'existe pas** : les routes
 * répondent 404. Un déploiement qui oublie la variable n'ouvre pas un accès
 * libre aux demandes de devis.
 */
import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto'

/** Durée d'une session : une journée de travail. */
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000

/**
 * Nom du cookie de session, en production.
 *
 * Le préfixe `__Host-` est une garantie du navigateur, pas une convention : un
 * tel cookie n'est accepté que `Secure`, sur le chemin `/` et **sans
 * `Domain`**. Un sous-domaine compromis — ou repris après un enregistrement
 * DNS oublié — ne peut donc ni l'écraser ni en poser un à sa place pour fixer
 * la session d'un membre de l'équipe.
 */
export const SESSION_COOKIE = '__Host-tbs_admin'

/** En développement, servi en HTTP : `__Host-` exige `Secure`, on s'en passe. */
export const SESSION_COOKIE_DEV = 'tbs_admin'

/** Le nom du cookie selon l'environnement. */
export function sessionCookieName(dev: boolean): string {
  return dev ? SESSION_COOKIE_DEV : SESSION_COOKIE
}

/** Longueur minimale exigée du mot de passe, au démarrage. */
export const MIN_PASSWORD_LENGTH = 12

/** `true` si l'espace de suivi est activé. */
export function isAdminEnabled(password: string | undefined): password is string {
  return typeof password === 'string' && password.length > 0
}

/** Clés déjà dérivées — une par mot de passe, quelques-unes au plus. */
const derivedKeys = new Map<string, Buffer>()

/**
 * Clé de signature dérivée du mot de passe — cf. l'en-tête pour le choix de
 * scrypt. Le sel change avec le format (`v2`) : les jetons signés par la
 * version précédente ne valent plus rien, ce qui déconnecte une fois.
 */
function signingKey(password: string): Buffer {
  const cached = derivedKeys.get(password)
  if (cached) return cached

  const key = scryptSync(password, 'tbs-admin-session-v2', 32, {
    N: 2 ** 15,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  })

  if (derivedKeys.size >= 4) derivedKeys.clear()
  derivedKeys.set(password, key)
  return key
}

function sign(payload: string, password: string): string {
  return createHmac('sha256', signingKey(password)).update(payload).digest('base64url')
}

/** Comparaison à temps constant — une comparaison naïve fuit le préfixe correct. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  // `timingSafeEqual` exige des longueurs égales ; on compare d'abord une
  // empreinte, de longueur fixe, pour ne pas révéler la longueur attendue.
  const hashA = createHmac('sha256', 'compare').update(bufA).digest()
  const hashB = createHmac('sha256', 'compare').update(bufB).digest()
  return timingSafeEqual(hashA, hashB)
}

/** Vérifie le mot de passe saisi. */
export function isPasswordValid(candidate: string, password: string): boolean {
  return safeEqual(candidate, password)
}

/** Fabrique un jeton valable jusqu'à `expiresAt`. */
export function createSessionToken(password: string, expiresAt: number): string {
  const payload = String(expiresAt)
  return `${payload}.${sign(payload, password)}`
}

/** Date d'expiration portée par un jeton, ou `null` s'il est illisible. */
export function tokenExpiry(token: string | undefined): number | null {
  if (!token) return null
  const separator = token.lastIndexOf('.')
  if (separator <= 0) return null
  const expiresAt = Number(token.slice(0, separator))
  return Number.isFinite(expiresAt) ? expiresAt : null
}

/**
 * Empreinte d'un jeton, pour le retenir révoqué sans le stocker lui-même : la
 * table des révocations ne doit pas devenir une réserve de jetons valables.
 */
export function tokenFingerprint(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** `true` si le jeton est authentique et non expiré. */
export function verifySessionToken(
  token: string | undefined,
  password: string,
  now = Date.now(),
): boolean {
  if (!token) return false

  const separator = token.lastIndexOf('.')
  if (separator <= 0) return false

  const payload = token.slice(0, separator)
  const signature = token.slice(separator + 1)

  if (!safeEqual(signature, sign(payload, password))) return false

  const expiresAt = Number(payload)
  return Number.isFinite(expiresAt) && expiresAt > now
}

/**
 * Défauts refusés. Un mot de passe court ou évident sur une page publique
 * n'est pas une protection, c'est une formalité : avec l'un d'eux, l'espace
 * reste **fermé** — cf. `requireAdmin.ts`.
 */
export function passwordWeakness(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `moins de ${MIN_PASSWORD_LENGTH} caractères`
  }
  if (/^(admin|password|motdepasse|tbs)/i.test(password)) {
    return 'commence par un mot évident'
  }
  return null
}
