/**
 * Plugin Nitro — en-têtes de sécurité sur toutes les réponses.
 *
 * Pourquoi un plugin et non un middleware `server/middleware/` : Nitro
 * enregistre le gestionnaire d'assets publics comme premier middleware. Les
 * pages pré-rendues (`/`, `/contact`…) et les fichiers de `public/` sont donc
 * servis avant qu'un middleware applicatif ne s'exécute, et n'auraient reçu
 * aucun en-tête. Le hook `request` du plugin, lui, court en amont de toute la
 * pile : documents pré-rendus, assets et routes `/api` sont couverts.
 *
 * Attention : ce plugin ne couvre que ce qui traverse Nitro. Une page
 * pré-rendue servie directement par un CDN — le cas de Vercel, et celui de
 * `npm run generate` — n'y passe jamais. Ces réponses-là sont couvertes par
 * `routeRules` dans `nuxt.config.ts`, qui écrit les mêmes en-têtes dans la
 * sortie du build. Les deux mécanismes lisent la même politique, ici et dans
 * `utils/securityHeaders.ts` : une seule vérité, deux points d'application.
 */
import { collectInlineHashes, mergeHashLists } from '../utils/cspInline'
import {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  contentSecurityPolicyHeaderName,
  shouldSendContentSecurityPolicy,
} from '../utils/securityHeaders'
import type { SecurityHeadersOptions } from '../utils/securityHeaders'

/** Empreintes inconnues déjà signalées — une ligne de journal par bloc, pas par requête. */
const MAX_REPORTED_UNKNOWN = 100

export default defineNitroPlugin((nitroApp) => {
  const config = useRuntimeConfig()
  const { security } = config

  // Empreintes relevées au build (`modules/csp-empreintes.ts`), plus celles
  // qu'une variable d'environnement ajouterait.
  const options: SecurityHeadersOptions = {
    dev: import.meta.dev,
    cspMode: security.cspMode,
    cspScriptHashes: mergeHashLists(security.cspScriptHashes, security.cspBuildScriptHashes),
    cspStyleHashes: mergeHashLists(security.cspStyleHashes, security.cspBuildStyleHashes),
    analyticsOrigin: config.public.analytics?.host,
  }

  // La politique ne dépend que de la configuration : on l'assemble une fois.
  const headers = buildSecurityHeaders(options)
  const cspHeader = contentSecurityPolicyHeaderName(options)
  const csp = cspHeader ? buildContentSecurityPolicy(options) : ''

  const known = new Set(
    mergeHashLists(options.cspScriptHashes, options.cspStyleHashes)
      .split(',')
      .filter(Boolean)
      .map(hash => `'${hash}'`),
  )
  const reported = new Set<string>()

  nitroApp.hooks.hook('request', (event) => {
    setResponseHeaders(event, headers)

    if (cspHeader && shouldSendContentSecurityPolicy(event.path)) {
      setResponseHeader(event, cspHeader, csp)
    }
  })

  // Pages rendues à la demande (`/admin`, page d'erreur) : leurs blocs en
  // ligne ont été relevés au build. On ne les autorise **pas** réponse par
  // réponse — ce serait approuver aussi un script injecté, soit exactement
  // ce que la CSP doit arrêter. Un bloc inconnu est seulement signalé, une
  // fois : soit une page que le build n'a pas vue, soit une injection.
  nitroApp.hooks.hook('render:response', (response, { event }) => {
    // Au pré-rendu, le relevé est justement en cours : rien à signaler.
    if (import.meta.prerender) return
    if (!cspHeader || typeof response.body !== 'string') return
    if (!shouldSendContentSecurityPolicy(event.path)) return
    if (reported.size >= MAX_REPORTED_UNKNOWN) return

    const found = collectInlineHashes(response.body)
    for (const hash of [...found.scripts, ...found.styles]) {
      if (known.has(hash) || reported.has(hash)) continue
      reported.add(hash)
      console.warn(`[csp] bloc en ligne absent des empreintes du build sur ${event.path.split('?')[0]} : ${hash}`)
    }
  })
})
