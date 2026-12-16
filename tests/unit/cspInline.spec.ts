import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { collectInlineHashes, cspHash, mergeHashLists } from '../../server/utils/cspInline'

const sha = (texte: string) => `'sha256-${createHash('sha256').update(texte, 'utf8').digest('base64')}'`

describe('relevé des blocs en ligne', () => {
  it('hache le texte exact du bloc, comme le navigateur', () => {
    expect(cspHash('window.__NUXT__={}')).toBe(sha('window.__NUXT__={}'))
  })

  it('relève la carte d’imports, la configuration de Nuxt et les styles', () => {
    const html = [
      '<script type="importmap">{"imports":{}}</script>',
      '<script>window.__NUXT__={};window.__NUXT__.config={}</script>',
      '<style>.a{color:red}</style>',
      '<style media="print">.b{}</style>',
    ].join('')
    const { scripts, styles } = collectInlineHashes(html)
    expect(scripts).toEqual([sha('{"imports":{}}'), sha('window.__NUXT__={};window.__NUXT__.config={}')].sort())
    expect(styles).toEqual([sha('.a{color:red}'), sha('.b{}')].sort())
  })

  it('ignore les scripts externes et les données — JSON-LD, charge utile de Nuxt', () => {
    const html = [
      '<script type="module" src="/_nuxt/entry.js"></script>',
      '<script src = "/a.js"></script>',
      '<script type="application/ld+json">{"@type":"Organization"}</script>',
      '<script type="application/json" data-nuxt-data="nuxt-app">[{}]</script>',
    ].join('')
    expect(collectInlineHashes(html).scripts).toEqual([])
  })

  it('ne confond pas `data-src` avec `src`', () => {
    expect(collectInlineHashes('<script data-src="x">go()</script>').scripts).toEqual([sha('go()')])
  })

  it('compte comme exécutables les types JavaScript, quelle que soit la casse', () => {
    const html = '<script type="Text/JavaScript">a()</script><script type=\'module\'>b()</script><script type=speculationrules>{}</script>'
    expect(collectInlineHashes(html).scripts).toHaveLength(3)
  })

  it('dédoublonne', () => {
    expect(collectInlineHashes('<style>x</style><style>x</style>').styles).toHaveLength(1)
  })
})

describe('fusion des listes d’empreintes', () => {
  it('fusionne variables d’environnement et tableaux, sans guillemets ni doublons', () => {
    expect(mergeHashLists('sha256-B, \'sha256-A\'', ['\'sha256-A\'', 'sha256-C'], undefined, ''))
      .toBe('sha256-A,sha256-B,sha256-C')
  })
})
