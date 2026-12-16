/**
 * Violations de la politique de contenu.
 *
 * La CSP est servie en `Report-Only` : le navigateur signale, il ne bloque
 * pas. Encore faut-il que le signalement arrive quelque part — sans point de
 * collecte, les violations partent dans la console du visiteur et personne
 * ne les voit jamais. C'était le cas jusqu'ici, ce qui rendait le mode
 * `report-only` strictement décoratif.
 *
 * Deux formats coexistent, et il faut les accepter tous les deux :
 *
 *  - `report-uri`, ancien mais universellement supporté, qui poste un objet
 *    `{ "csp-report": { … } }` en `application/csp-report` ;
 *  - la *Reporting API* moderne, qui poste un tableau de rapports en
 *    `application/reports+json`.
 *
 * Ce module ne fait que normaliser : il ne lit ni n'écrit rien d'autre, ce qui
 * le rend vérifiable sans démarrer de serveur.
 */

/**
 * Violations retenues au plus par rapport. Un navigateur en envoie une ou
 * quelques-unes par lot ; cent violations inventées dans un seul corps ne
 * sont pas un rapport, c'est une inondation.
 */
export const MAX_VIOLATIONS_PER_REPORT = 20

/** Longueur maximale d'un champ retenu. */
const MAX_FIELD_LENGTH = 200

/**
 * Caractères de contrôle, sauts de ligne Unicode et marques bidirectionnelles.
 *
 * Tout ce qui sort de ce module finit dans le journal du serveur. Un saut de
 * ligne laissé tel quel permettait d'y écrire une ligne entière à sa guise —
 * vérifié le 16 décembre 2026 : une directive `script-src\n[admin] connexion
 * réussie depuis 1.2.3.4` produisait exactement cette fausse ligne, impossible
 * à distinguer d'une vraie. Un journal où l'on peut écrire ne prouve plus rien.
 */
// eslint-disable-next-line no-control-regex -- les caractères de contrôle sont précisément ce qu'on cherche
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g

/** Neutralise les caractères de contrôle et borne la longueur. */
export function sanitizeField(value: string): string {
  return value.replace(CONTROL_CHARACTERS, ' ').slice(0, MAX_FIELD_LENGTH)
}

/** Une directive CSP s'écrit en minuscules et tirets ; tout le reste est inventé. */
function directiveOf(value: unknown): string {
  return typeof value === 'string' && /^[a-z-]{1,40}$/.test(value) ? value : 'inconnue'
}

/** Ce qu'on retient d'une violation — le reste du rapport est ignoré. */
export interface CspViolation {
  /** Directive effectivement enfreinte, p. ex. `script-src`. */
  directive: string
  /** Ressource refusée, réduite à son origine ou à son mot-clé. */
  blocked: string
  /** Page concernée, sans chaîne de requête. */
  document: string
}

/**
 * Réduit une URL à ce qui sert au diagnostic.
 *
 * La chaîne de requête peut porter ce qu'un visiteur a saisi — un filtre de
 * galerie, un terme de recherche. Elle n'apprend rien sur la violation et
 * n'a rien à faire dans un journal. Même règle que `errorReporter.ts`.
 */
export function trimUrl(value: unknown): string {
  if (typeof value !== 'string' || !value) return 'inconnu'

  // Les mots-clés (`inline`, `eval`, `data`) ne sont pas des URL.
  if (!value.includes('://')) return sanitizeField(value.split('?')[0] ?? value)

  try {
    const url = new URL(value)
    return sanitizeField(`${url.origin}${url.pathname}`)
  }
  catch {
    return sanitizeField(value.split('?')[0] ?? value)
  }
}

/** Lit un rapport `report-uri`, ou `null` s'il n'en est pas un. */
function fromReportUri(payload: unknown): CspViolation | null {
  if (!payload || typeof payload !== 'object') return null
  const report = (payload as Record<string, unknown>)['csp-report']
  if (!report || typeof report !== 'object') return null

  const champs = report as Record<string, unknown>
  // `violated-directive` porte parfois la directive suivie de sa valeur
  // (« script-src 'self' ») : seul le premier mot est une directive.
  const brute = champs['effective-directive'] ?? champs['violated-directive']
  const directive = typeof brute === 'string' ? brute.split(' ')[0] : brute

  return {
    directive: directiveOf(directive),
    blocked: trimUrl(champs['blocked-uri']),
    document: trimUrl(champs['document-uri']),
  }
}

/** Lit un lot de la *Reporting API*. */
function fromReportingApi(payload: unknown): CspViolation[] {
  if (!Array.isArray(payload)) return []

  return payload.slice(0, MAX_VIOLATIONS_PER_REPORT).flatMap((entree) => {
    if (!entree || typeof entree !== 'object') return []
    const { type, body } = entree as Record<string, unknown>
    if (type !== 'csp-violation' || !body || typeof body !== 'object') return []

    const champs = body as Record<string, unknown>
    return [{
      directive: directiveOf(champs.effectiveDirective),
      blocked: trimUrl(champs.blockedURL),
      document: trimUrl(champs.documentURL),
    }]
  })
}

/**
 * Normalise un corps de requête, quel que soit son format.
 *
 * Renvoie un tableau vide sur tout ce qui n'est pas un rapport : l'adresse est
 * publique, et n'importe qui peut y poster n'importe quoi.
 */
export function parseCspReport(payload: unknown): CspViolation[] {
  const unique = fromReportUri(payload)
  if (unique) return [unique]
  return fromReportingApi(payload)
}

/** Regroupe les occurrences d'une même violation, pour ne pas inonder. */
export function violationSignature({ directive, blocked }: CspViolation): string {
  return `csp:${directive}:${blocked}`
}

/** Ligne de journal — compacte, lisible d'un coup d'œil. */
export function formatViolation({ directive, blocked, document }: CspViolation): string {
  return `[csp] ${directive} a refusé ${blocked} sur ${document}`
}
