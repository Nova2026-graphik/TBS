/**
 * Règles d'admission des requêtes d'API — appliquées par
 * `server/middleware/api-guard.ts`, isolées ici pour s'éprouver sans serveur.
 *
 * **Taille.** h3 lit un corps de requête jusqu'au bout, sans plafond : un
 * corps de 8 Mo était reçu, gardé en mémoire puis analysé avant que Zod ne
 * dise qu'il ne valait rien (mesuré le 16 décembre 2026). Le plus gros corps
 * légitime du site — une demande de devis pleine — tient en une dizaine de
 * kilo-octets ; au-delà de 32, la requête est refusée **avant** d'être lue.
 *
 * **Origine.** Un site tiers pouvait faire poster le formulaire de devis par
 * le navigateur de ses propres visiteurs : chaque visiteur apportait sa
 * propre adresse IP, donc son propre quota, et la limitation de débit ne
 * voyait rien. Les navigateurs annoncent d'où vient une requête
 * (`Sec-Fetch-Site`, à défaut `Origin`) : une écriture qui ne vient pas du
 * site lui-même est refusée. Un client sans navigateur — `curl`, un robot —
 * n'envoie ni l'un ni l'autre et reste soumis aux autres défenses : il ne
 * peut pas, lui, emprunter l'adresse d'un tiers.
 *
 * **Format.** Le site n'envoie que du JSON. Exiger `application/json` ferme
 * la dernière porte des formulaires HTML : ils ne savent pas produire ce
 * type, et un `fetch` qui le produit vers une autre origine déclenche une
 * vérification préalable (CORS) que le serveur ne satisfait jamais.
 */

/** Corps maximal accepté par l'API, en octets. */
export const MAX_API_BODY_BYTES = 32 * 1024

/** Méthodes qui écrivent, et peuvent porter un corps. */
export const WRITE_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Routes que le navigateur appelle de lui-même, hors de toute page du site :
 * les rapports de CSP. Ni origine ni JSON n'y sont exigés — le navigateur
 * poste `application/csp-report` —, la taille reste plafonnée.
 */
export const BROWSER_ENDPOINTS: ReadonlySet<string> = new Set(['/api/csp-report'])

export interface OriginHeaders {
  /** `Sec-Fetch-Site`, posé par le navigateur et non modifiable par un script. */
  secFetchSite?: string | null
  /** `Origin`, à défaut. */
  origin?: string | null
}

/**
 * `true` si un navigateur annonce que la requête vient d'ailleurs que du site
 * lui-même. `same-site` est refusé aussi : un sous-domaine n'est pas le site.
 */
export function isCrossOriginRequest(headers: OriginHeaders, host: string): boolean {
  const site = headers.secFetchSite?.trim().toLowerCase()
  if (site) return site !== 'same-origin' && site !== 'none'

  const origin = headers.origin?.trim()
  if (!origin) return false
  // Document sans origine : iframe isolée, `data:`, redirection opaque.
  if (origin === 'null') return true

  try {
    return new URL(origin).host.toLowerCase() !== host.trim().toLowerCase()
  }
  catch {
    return true
  }
}

/** `true` pour `application/json`, avec ou sans paramètre de jeu de caractères. */
export function isJsonContentType(value: string | null | undefined): boolean {
  return /^application\/json\s*(?:;|$)/i.test(value?.trim() ?? '')
}

/**
 * Longueur annoncée du corps : `null` si l'en-tête manque, `NaN` s'il ne
 * ressemble à rien — ce qui doit être refusé, pas ignoré.
 */
export function declaredLength(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  return /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN
}
