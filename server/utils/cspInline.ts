/**
 * Empreintes CSP des scripts et styles **en ligne** d'un document HTML.
 *
 * Nuxt écrit dans chaque page trois blocs que la CSP doit laisser passer :
 * la carte d'imports, `window.__NUXT__.config` — qui porte l'identifiant de
 * build, donc change à **chaque** compilation — et les styles des composants,
 * insérés en `<style>` pour l'affichage immédiat. Une empreinte relevée à la
 * main ne survit pas au build suivant ; c'est pourquoi la CSP ne pouvait pas
 * devenir bloquante. Ces fonctions servent aux deux points de relevé :
 *
 *  - au build, sur chaque page pré-rendue (`nuxt.config.ts`, hook
 *    `prerender:generate`) : les empreintes rejoignent l'en-tête figé des
 *    pages statiques et la configuration d'exécution ;
 *  - à l'exécution, sur chaque page rendue par le serveur (plugin
 *    `security-headers`, hook `render:response`) : la politique de la réponse
 *    couvre exactement ce que la réponse contient.
 *
 * Seul le contenu **exécutable** est relevé. Le JSON-LD et la charge utile de
 * Nuxt (`application/json`) ne sont pas soumis à `script-src` : les hacher
 * gonflerait l'en-tête d'une empreinte par page sans rien protéger.
 */
import { createHash } from 'node:crypto'

/**
 * Types de `<script>` que le navigateur exécute ou interprète sous
 * `script-src` — HTML Living Standard, « JavaScript MIME type essence
 * match », plus les trois types spéciaux.
 */
const EXECUTABLE_SCRIPT_TYPES = new Set([
  '',
  'module',
  'importmap',
  'speculationrules',
  'application/ecmascript',
  'application/javascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript',
])

const INLINE_SCRIPT = /<script(\s[^>]*)?>([\s\S]*?)<\/script\s*>/gi
const INLINE_STYLE = /<style(\s[^>]*)?>([\s\S]*?)<\/style\s*>/gi
const HAS_SRC = /(?:^|\s)src\s*=/i
const TYPE_ATTRIBUTE = /(?:^|\s)type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i

/** Source de CSP `'sha256-…'` — le navigateur hache le texte exact du bloc. */
export function cspHash(source: string): string {
  return `'sha256-${createHash('sha256').update(source, 'utf8').digest('base64')}'`
}

/** `true` si le bloc `<script>` décrit par ces attributs est exécuté en ligne. */
function isInlineExecutable(attributes: string): boolean {
  if (HAS_SRC.test(attributes)) return false
  const match = attributes.match(TYPE_ATTRIBUTE)
  const type = (match?.[1] ?? match?.[2] ?? match?.[3] ?? '')
    .split(';')[0]!
    .trim()
    .toLowerCase()
  return EXECUTABLE_SCRIPT_TYPES.has(type)
}

export interface InlineHashes {
  scripts: string[]
  styles: string[]
}

/** Relève les empreintes des scripts exécutables et des styles en ligne. */
export function collectInlineHashes(html: string): InlineHashes {
  const scripts = new Set<string>()
  const styles = new Set<string>()

  if (html.includes('<script') || html.includes('<SCRIPT')) {
    for (const [, attributes = '', body = ''] of html.matchAll(INLINE_SCRIPT)) {
      if (isInlineExecutable(attributes)) scripts.add(cspHash(body))
    }
  }

  if (html.includes('<style') || html.includes('<STYLE')) {
    for (const [, , body = ''] of html.matchAll(INLINE_STYLE)) styles.add(cspHash(body))
  }

  return { scripts: [...scripts].sort(), styles: [...styles].sort() }
}

/**
 * Réunit des listes d'empreintes — variables d'environnement séparées par
 * des virgules, ou tableaux — en une liste triée et sans doublon, au format
 * attendu par `buildContentSecurityPolicy`.
 */
export function mergeHashLists(...lists: Array<string | readonly string[] | undefined>): string {
  const merged = new Set<string>()
  for (const list of lists) {
    const items = typeof list === 'string' ? list.split(',') : (list ?? [])
    for (const item of items) {
      const hash = item.trim().replace(/^'|'$/g, '')
      if (hash) merged.add(hash)
    }
  }
  return [...merged].sort().join(',')
}
