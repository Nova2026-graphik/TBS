/**
 * En-têtes de sécurité HTTP — source unique de vérité.
 *
 * Le plugin `server/plugins/security-headers.ts` applique ces valeurs à chaque
 * réponse. La politique vit ici, isolée de h3, pour rester lisible et
 * vérifiable sans démarrer le serveur.
 *
 * La CSP est **bloquante** par défaut en production. Les scripts et styles en
 * ligne de Nuxt y sont autorisés par empreinte, relevées automatiquement à
 * chaque build et à chaque rendu (`utils/cspInline.ts`) : plus aucune
 * empreinte à recopier à la main. `NUXT_SECURITY_CSP_MODE=report-only` reste
 * disponible pour observer une politique sans l'appliquer (README, « Sécurité »).
 */

/**
 * Gestionnaire `onerror` que `<NuxtImg>` sérialise côté serveur pour repérer
 * les images cassées avant l'hydratation (`@nuxt/image`, NuxtImg.vue). C'est le
 * seul attribut de type gestionnaire d'événement du rendu : on l'autorise par
 * empreinte plutôt que d'ouvrir `script-src-attr` à `'unsafe-inline'`.
 * Régénérer avec `npm run security:csp-hashes` si @nuxt/image change la chaîne.
 */
const NUXT_IMG_ONERROR_HASH = '\'sha256-bwK6T5wZVTANitXbrTsel7kl/PyCjCd/Dq5Qoz3imjM=\''

/** Carte de la page contact — seule origine tierce encadrée par le site. */
const OPENSTREETMAP_ORIGIN = 'https://www.openstreetmap.org'

/**
 * Où le navigateur poste les violations — cf. `server/api/csp-report.post.ts`.
 *
 * `report-uri` et non la *Reporting API* : la seconde exige un en-tête
 * `Reporting-Endpoints` portant une URL **absolue**, donc l'origine du site —
 * laquelle est justement fausse en production tant que l'issue #81 n'est pas
 * traitée. Un chemin relatif ne dépend de rien, et `report-uri` reste compris
 * par tous les navigateurs qui appliquent une CSP.
 *
 * Sans lui, `Report-Only` est décoratif : les violations partent dans la
 * console du visiteur et personne ne les voit.
 */
const CSP_REPORT_PATH = '/api/csp-report'

/**
 * Directives CSP. `'self'` partout : polices (`/_nuxt/fonts`), images (`/_ipx`),
 * scripts et styles sont tous auto-hébergés, aucun CDN n'est sollicité.
 */
const CSP_DIRECTIVES = {
  'default-src': ['\'self\''],
  // Aucune balise <base> : interdire l'injection d'une base d'URL.
  'base-uri': ['\'none\''],
  'object-src': ['\'none\''],
  // Doublon volontaire de X-Frame-Options, pour les navigateurs modernes.
  'frame-ancestors': ['\'none\''],
  // Le formulaire de devis poste sur /api/quotes, jamais ailleurs.
  'form-action': ['\'self\''],
  'script-src': ['\'self\''],
  'script-src-attr': ['\'unsafe-hashes\'', NUXT_IMG_ONERROR_HASH],
  'style-src': ['\'self\''],
  // Le rendu SSR de Vue émet des attributs `style` (transitions, révélations).
  'style-src-attr': ['\'unsafe-inline\''],
  'img-src': ['\'self\'', 'data:'],
  'font-src': ['\'self\''],
  // Hydratation : récupération de `_payload.json` et appels /api.
  'connect-src': ['\'self\''],
  'frame-src': [OPENSTREETMAP_ORIGIN],
  'media-src': ['\'self\''],
  'worker-src': ['\'self\''],
  'manifest-src': ['\'self\''],
} satisfies Record<string, string[]>

export interface SecurityHeadersOptions {
  /** `true` en développement : HSTS, cadrage et CSP sont alors relâchés. */
  dev: boolean
  /** `report-only` se contente de signaler ; toute autre valeur bloque. */
  cspMode?: string
  /**
   * Empreintes `sha256-…` des scripts en ligne autorisés, séparées par une
   * virgule. Celles des pages pré-rendues sont relevées au build ; sans elles,
   * le script `window.__NUXT__.config` serait bloqué et l'hydratation échouerait.
   */
  cspScriptHashes?: string
  /** Empreintes des blocs `<style>` en ligne (styles des composants, polices). */
  cspStyleHashes?: string
  /**
   * Origine du serveur de mesure d'audience, quand il y en a un. Sans elle, la
   * CSP bloquerait le script et sa balise — un ajout de mesure d'audience se
   * traduirait par une page muette et un diagnostic long.
   */
  analyticsOrigin?: string
}

/**
 * Options des en-têtes **figés au build** — pages pré-rendues servies par le
 * CDN, qui ne traversent jamais Nitro (cf. `nuxt.config.ts`). Lues dans
 * l'environnement de construction, avec les mêmes défauts que `runtimeConfig`.
 */
export function buildTimeSecurityOptions(
  env: Record<string, string | undefined> = process.env,
): SecurityHeadersOptions {
  return {
    dev: false,
    cspMode: env.NUXT_SECURITY_CSP_MODE ?? 'enforce',
    cspScriptHashes: env.NUXT_SECURITY_CSP_SCRIPT_HASHES ?? '',
    cspStyleHashes: env.NUXT_SECURITY_CSP_STYLE_HASHES ?? '',
    analyticsOrigin: env.NUXT_PUBLIC_ANALYTICS_HOST ?? '',
  }
}

/** Garde l'origine d'une URL de configuration, sans son chemin. */
function toOrigin(value: string | undefined): string | null {
  if (!value) return null
  try {
    return new URL(value).origin
  }
  catch {
    console.warn(`[securite] origine de mesure d'audience invalide : ${value}`)
    return null
  }
}

/** Une empreinte CSP valide : algorithme, tiret, base64 — rien d'autre. */
const CSP_HASH = /^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/

/**
 * Normalise une liste d'empreintes saisie en variable d'environnement.
 *
 * Tout ce qui n'est pas une empreinte est écarté : une valeur comme
 * `'unsafe-inline'` ou `https://autre-site` glissée dans la variable
 * rouvrirait la politique entière sans que rien ne le montre — et un `;`
 * y ajouterait des directives.
 */
function parseHashes(raw: string | undefined): string[] {
  const hashes: string[] = []
  for (const item of (raw ?? '').split(',')) {
    const hash = item.trim().replace(/^'|'$/g, '')
    if (!hash) continue
    if (CSP_HASH.test(hash)) hashes.push(`'${hash}'`)
    else console.warn(`[securite] empreinte CSP ignorée, format invalide : ${hash.slice(0, 80)}`)
  }
  return [...new Set(hashes)]
}

/**
 * `true` quand la politique doit bloquer plutôt que se contenter de signaler.
 *
 * Seule la valeur `report-only` désactive le blocage : une faute de frappe
 * dans la variable (`enforced`, `Enforce`, vide) laisse la protection en
 * place plutôt que de la retirer en silence.
 */
function isEnforced(options: SecurityHeadersOptions): boolean {
  return !options.dev && options.cspMode?.trim().toLowerCase() !== 'report-only'
}

/** Assemble la valeur d'un en-tête `Content-Security-Policy`. */
export function buildContentSecurityPolicy(options: SecurityHeadersOptions): string {
  // Les scripts en ligne de Nuxt sont autorisés par empreinte, jamais par
  // `'unsafe-inline'` : sans elles, la politique bloquante casse l'hydratation.
  const analytics = toOrigin(options.analyticsOrigin)

  const directives: Record<string, string[]> = {
    ...CSP_DIRECTIVES,
    'script-src': [
      ...CSP_DIRECTIVES['script-src'],
      ...parseHashes(options.cspScriptHashes),
      ...(analytics ? [analytics] : []),
    ],
    // Styles des composants et `@font-face` insérés en ligne par Nuxt.
    'style-src': [...CSP_DIRECTIVES['style-src'], ...parseHashes(options.cspStyleHashes)],
    // Le script d'analyse poste ses événements sur sa propre origine.
    'connect-src': [...CSP_DIRECTIVES['connect-src'], ...(analytics ? [analytics] : [])],
  }

  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(' ')}`)

  policy.push(`report-uri ${CSP_REPORT_PATH}`)

  // Les sous-ressources restent en HTTP si un lien absolu traîne : on force.
  // Le navigateur ignore cette directive dans une politique report-only et
  // journalise une erreur — on ne l'émet donc qu'en mode bloquant.
  if (isEnforced(options)) policy.push('upgrade-insecure-requests')

  return policy.join('; ')
}

/**
 * En-têtes à poser sur toutes les réponses, CSP exclue.
 *
 * En développement, `X-Frame-Options` et les politiques d'isolement sont
 * omises : elles casseraient l'iframe des Nuxt DevTools. HSTS n'a aucun sens
 * hors HTTPS et n'est donc envoyée qu'en production.
 */
export function buildSecurityHeaders(options: SecurityHeadersOptions): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy':
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), midi=(), interest-cohort=(), browsing-topics=()',
    'X-DNS-Prefetch-Control': 'off',
    'Origin-Agent-Cluster': '?1',
  }

  if (options.dev) return headers

  return {
    ...headers,
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
}

/** Nom de l'en-tête CSP selon le mode, ou `null` si la CSP est désactivée. */
export function contentSecurityPolicyHeaderName(
  options: SecurityHeadersOptions,
): 'Content-Security-Policy' | 'Content-Security-Policy-Report-Only' | null {
  // En dev, Vite injecte styles et modules à la volée : une CSP n'y apporte
  // rien et bloquerait le rechargement à chaud.
  if (options.dev) return null

  return isEnforced(options) ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only'
}

/**
 * Ressources auto-générées ou statiques : elles héritent des en-têtes de base
 * mais pas de la CSP, qui ne s'applique qu'aux documents.
 */
const STATIC_ASSET_PATH = /^\/(?:_nuxt|_ipx|images)\/|^\/(?:favicon\.ico|robots\.txt|sitemap[\w-]*\.xml)$/

/** `true` si la réponse mérite un en-tête CSP (documents et routes API). */
export function shouldSendContentSecurityPolicy(path: string): boolean {
  // `event.path` porte la chaîne de requête (`/_payload.json?_b=…`).
  return !STATIC_ASSET_PATH.test(path.split('?')[0] ?? path)
}
