/**
 * Diagnostic — empreintes CSP des scripts et styles en ligne des pages
 * pré-rendues.
 *
 *   npm run build
 *   npm run security:csp-hashes
 *
 * Plus rien à recopier : `modules/csp-empreintes.ts` relève ces empreintes à
 * chaque build et les inscrit lui-même dans la CSP. Ce script sert à vérifier
 * ce relevé, ou à comprendre une violation signalée par `/api/csp-report`.
 * Il partage le code du relevé (`server/utils/cspInline.ts`) : les deux ne
 * peuvent pas diverger.
 */
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { collectInlineHashes, cspHash } from '../server/utils/cspInline.ts'

const PUBLIC_DIR = '.output/public'

const EVENT_HANDLER = /\s(on[a-z]+)="([^"]*)"/gi

/** Les attributs HTML arrivent encodés ; le navigateur hache la valeur décodée. */
function decodeEntities(value) {
  return value
    .replaceAll('&#39;', '\'')
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

async function htmlFiles(dir) {
  const found = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...(await htmlFiles(path)))
    else if (entry.name.endsWith('.html')) found.push(path)
  }
  return found
}

const pages = await htmlFiles(PUBLIC_DIR).catch(() => {
  console.error(`Aucun rendu trouvé dans ${PUBLIC_DIR}. Lancez d'abord : npm run build`)
  process.exit(1)
})

/** empreinte → nombre de pages où le bloc apparaît. */
const scripts = new Map()
const styles = new Map()
const handlers = new Map()

const count = (map, hash) => map.set(hash, (map.get(hash) ?? 0) + 1)

for (const page of pages) {
  const html = await readFile(page, 'utf8')
  const found = collectInlineHashes(html)
  for (const hash of found.scripts) count(scripts, hash)
  for (const hash of found.styles) count(styles, hash)

  for (const [, attribute, value] of html.matchAll(EVENT_HANDLER)) {
    const hash = cspHash(decodeEntities(value))
    handlers.set(hash, [...new Set([...(handlers.get(hash) ?? []), attribute])])
  }
}

console.log(`${pages.length} page(s) analysée(s) dans ${PUBLIC_DIR}\n`)

console.log('Scripts en ligne (script-src) :')
for (const [hash, n] of scripts) console.log(`  ${hash}  (${n} page(s))`)

console.log('\nStyles en ligne (style-src) :')
for (const [hash, n] of styles) console.log(`  ${hash}  (${n} page(s))`)

console.log('\nCes empreintes sont inscrites automatiquement au build ; le journal')
console.log('du build les résume par une ligne « [csp] … page(s) relevée(s) ».')

if (handlers.size) {
  console.log('\nAttributs gestionnaires d\'événements (script-src-attr, déjà couverts')
  console.log('par securityHeaders.ts — à mettre à jour si une empreinte diffère) :')
  for (const [hash, attributes] of handlers) console.log(`  ${hash}  ${attributes.join(', ')}`)
}
