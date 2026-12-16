/**
 * Module local — empreintes CSP relevées à chaque build.
 *
 * Le problème qu'il règle : chaque page porte `window.__NUXT__.config`, dont
 * l'identifiant de build change à **chaque** compilation, et des blocs
 * `<style>` en ligne. Une CSP bloquante doit les nommer par empreinte. Les
 * recopier à la main dans une variable d'environnement ne pouvait pas
 * marcher : l'empreinte relevée sur un build local ne correspond jamais à
 * celle du build de Vercel. La CSP restait donc en `Report-Only`, c'est-à-dire
 * sans effet contre une injection de script.
 *
 * Ici, rien à recopier :
 *
 *  1. pendant le pré-rendu, chaque page HTML produite est lue
 *     (`prerender:generate`) et ses empreintes sont relevées ;
 *  2. les pages que le serveur rend à la demande (`/admin`, page d'erreur) ne
 *     sont pas pré-rendues : on les rend une fois, à blanc, avec le même
 *     moteur que le pré-rendu, pour relever aussi les leurs. Sur Vercel,
 *     l'en-tête figé s'applique également à ces réponses-là ;
 *  3. avant que le serveur ne soit compilé (`rollup:before`), les empreintes
 *     sont écrites dans l'en-tête CSP des `routeRules` — que le préréglage
 *     Vercel fige dans `.vercel/output/config.json` — et dans `runtimeConfig`,
 *     que le plugin `security-headers` lit à l'exécution.
 *
 * Si le pré-rendu n'a rien produit, la politique figée repasse en
 * `Report-Only`, bruyamment : un site sans empreintes avec une CSP bloquante
 * serait une page blanche.
 */
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { defineNuxtModule, useLogger } from '@nuxt/kit'
import type { Nitro } from 'nitropack'
import { collectInlineHashes, mergeHashLists } from '../server/utils/cspInline'
import {
  buildContentSecurityPolicy,
  buildTimeSecurityOptions,
  contentSecurityPolicyHeaderName,
} from '../server/utils/securityHeaders'

/**
 * Pages rendues à la demande, à sonder pendant le build. L'identifiant de la
 * fiche n'existe pas : seule la coquille compte, les données de l'espace de
 * suivi sont chargées côté navigateur (`server: false`).
 */
const PAGES_A_LA_DEMANDE = [
  '/admin',
  '/admin/00000000-0000-4000-8000-000000000000',
  '/__csp-sonde-page-introuvable',
  '/en/__csp-sonde-page-introuvable',
]

/**
 * Journal de Nuxt et non de Nitro : depuis Nuxt 4.7, Nitro ne journalise plus
 * que les avertissements pendant un build de production, et la ligne de bilan
 * disparaissait du journal de déploiement.
 */
const logger = useLogger('csp')

const CSP_HEADER_NAMES = new Set(['content-security-policy', 'content-security-policy-report-only'])

interface Releve {
  scripts: Set<string>
  styles: Set<string>
  pages: number
}

function ajouter(releve: Releve, html: string): void {
  const { scripts, styles } = collectInlineHashes(html)
  for (const hash of scripts) releve.scripts.add(hash)
  for (const hash of styles) releve.styles.add(hash)
  releve.pages++
}

type LocalFetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<Response>

/** Rend les pages à la demande avec le serveur du pré-rendu, déjà démarré. */
async function sonder(renderer: Nitro, releve: Releve): Promise<void> {
  const entryFileNames = renderer.options.rollupConfig?.output?.entryFileNames
  const fichier = typeof entryFileNames === 'string' ? entryFileNames : 'index.mjs'
  const entree = pathToFileURL(resolve(renderer.options.output.serverDir, fichier)).href
  const { localFetch } = (await import(entree)) as { localFetch: LocalFetch }

  for (const page of PAGES_A_LA_DEMANDE) {
    const reponse = await localFetch(page, { headers: { accept: 'text/html' } })
    const type = reponse.headers.get('content-type') ?? ''
    if (!type.includes('html')) {
      logger.warn(`${page} : réponse ${reponse.status} non HTML, ignorée`)
      continue
    }
    ajouter(releve, await reponse.text())
  }
}

/** Réécrit l'en-tête CSP de toutes les règles qui en portent un. */
function reecrireRegles(rules: Record<string, { headers?: Record<string, string> }> | undefined, nom: string, valeur: string): number {
  let reecrites = 0
  for (const rule of Object.values(rules ?? {})) {
    const headers = rule?.headers
    if (!headers) continue
    for (const cle of Object.keys(headers)) {
      if (!CSP_HEADER_NAMES.has(cle.toLowerCase())) continue
      // En place : plusieurs règles partagent le même objet d'en-têtes.
      Reflect.deleteProperty(headers, cle)
      headers[nom] = valeur
      reecrites++
    }
  }
  return reecrites
}

export default defineNuxtModule({
  meta: { name: 'csp-empreintes' },
  setup(_options, nuxt) {
    if (nuxt.options.dev) return

    nuxt.hook('nitro:init', (nitro) => {
      const releve: Releve = { scripts: new Set(), styles: new Set(), pages: 0 }
      let renderer: Nitro | undefined
      let sondage: Promise<void> | undefined

      nitro.hooks.hook('prerender:init', (instance) => {
        renderer = instance
      })

      nitro.hooks.hook('prerender:generate', async (route) => {
        // Le serveur du pré-rendu tourne : c'est le moment de sonder.
        sondage ??= renderer
          ? sonder(renderer, releve).catch((error: unknown) => {
              logger.warn(`sondage des pages à la demande impossible : ${String(error)}`)
            })
          : Promise.resolve()
        await sondage

        if (route.error || !route.fileName?.endsWith('.html')) return
        const html = route.contents
        if (html) ajouter(releve, html)
      })

      nitro.hooks.hook('rollup:before', () => {
        const options = buildTimeSecurityOptions()
        const vide = releve.scripts.size === 0

        if (vide && contentSecurityPolicyHeaderName(options) === 'Content-Security-Policy') {
          logger.warn(
            'aucune page relevée au pré-rendu : la politique figée repasse en Report-Only '
            + 'pour ne pas bloquer les scripts de Nuxt.',
          )
          options.cspMode = 'report-only'
        }

        const scripts = mergeHashLists([...releve.scripts])
        const styles = mergeHashLists([...releve.styles])
        options.cspScriptHashes = mergeHashLists(options.cspScriptHashes, scripts)
        options.cspStyleHashes = mergeHashLists(options.cspStyleHashes, styles)

        const nom = contentSecurityPolicyHeaderName(options)
        if (nom) {
          const valeur = buildContentSecurityPolicy(options)
          reecrireRegles(nitro.options.routeRules, nom, valeur)
          reecrireRegles(nitro.options.runtimeConfig.nitro?.routeRules, nom, valeur)
        }

        const security = nitro.options.runtimeConfig.security as Record<string, unknown>
        security.cspBuildScriptHashes = scripts
        security.cspBuildStyleHashes = styles

        logger.success(
          `${releve.pages} page(s) relevée(s) : ${releve.scripts.size} script(s) `
          + `et ${releve.styles.size} style(s) en ligne autorisés par empreinte`,
        )
      })
    })
  },
})
