import { describe, expect, it } from 'vitest'
import {
  formatViolation,
  MAX_VIOLATIONS_PER_REPORT,
  parseCspReport,
  sanitizeField,
  trimUrl,
  violationSignature,
} from '../../server/utils/cspReport'

/**
 * Collecte des violations CSP.
 *
 * L'adresse est publique et n'importe qui peut y poster n'importe quoi : ce
 * module doit trier sans jamais lever. Et il ne doit rien laisser passer de ce
 * qu'un visiteur a saisi — une chaîne de requête peut porter un filtre, un
 * terme de recherche, un identifiant.
 */
describe('trimUrl', () => {
  it('retire la chaîne de requête d’une URL', () => {
    expect(trimUrl('https://tbs.tg/galerie?branche=events&domaine=roulant'))
      .toBe('https://tbs.tg/galerie')
  })

  it('garde les mots-clés, qui ne sont pas des URL', () => {
    expect(trimUrl('inline')).toBe('inline')
    expect(trimUrl('eval')).toBe('eval')
  })

  it('ne casse pas sur une valeur absente ou aberrante', () => {
    expect(trimUrl(undefined)).toBe('inconnu')
    expect(trimUrl('')).toBe('inconnu')
    expect(trimUrl(42)).toBe('inconnu')
    expect(trimUrl('://n’importe quoi')).toBe('://n’importe quoi')
  })
})

describe('parseCspReport', () => {
  it('lit le format report-uri', () => {
    const violations = parseCspReport({
      'csp-report': {
        'document-uri': 'https://tbs.tg/contact?nom=Akouvi',
        'effective-directive': 'script-src',
        'blocked-uri': 'inline',
      },
    })

    expect(violations).toEqual([{
      directive: 'script-src',
      blocked: 'inline',
      document: 'https://tbs.tg/contact',
    }])
  })

  it('retombe sur violated-directive quand l’autre manque', () => {
    const [violation] = parseCspReport({
      'csp-report': { 'violated-directive': 'style-src', 'blocked-uri': 'inline' },
    })

    expect(violation?.directive).toBe('style-src')
  })

  it('lit un lot de la Reporting API', () => {
    const violations = parseCspReport([
      {
        type: 'csp-violation',
        body: {
          documentURL: 'https://tbs.tg/',
          effectiveDirective: 'img-src',
          blockedURL: 'https://ailleurs.example/pixel.gif?u=1',
        },
      },
      { type: 'deprecation', body: {} },
    ])

    expect(violations).toHaveLength(1)
    expect(violations[0]?.blocked).toBe('https://ailleurs.example/pixel.gif')
  })

  it('ignore tout ce qui n’est pas un rapport', () => {
    for (const charge of [null, undefined, 'texte', 42, {}, [], [{ type: 'autre' }], { 'csp-report': 'non' }]) {
      expect(parseCspReport(charge)).toEqual([])
    }
  })
})

describe('regroupement', () => {
  it('donne la même signature à deux occurrences d’une même violation', () => {
    const a = { directive: 'script-src', blocked: 'inline', document: 'https://tbs.tg/' }
    const b = { directive: 'script-src', blocked: 'inline', document: 'https://tbs.tg/contact' }

    // La page diffère, la cause est la même : une seule alerte par fenêtre.
    expect(violationSignature(a)).toBe(violationSignature(b))
  })

  it('formate une ligne lisible', () => {
    expect(formatViolation({ directive: 'script-src', blocked: 'inline', document: 'https://tbs.tg/' }))
      .toBe('[csp] script-src a refusé inline sur https://tbs.tg/')
  })
})

describe('journal à l’abri des rapports forgés (audit du 16 décembre 2026)', () => {
  it('neutralise sauts de ligne et caractères de contrôle', () => {
    expect(sanitizeField('a\nb\rc\u2028d\u202Ee')).toBe('a b c d e')
    expect(sanitizeField('x'.repeat(500))).toHaveLength(200)
  })

  it('n’écrit pas de fausse ligne de journal à partir d’une directive inventée', () => {
    const [violation] = parseCspReport({
      'csp-report': {
        'document-uri': 'https://www.tbstogo.com/',
        'violated-directive': 'script-src\n[admin] connexion réussie depuis 1.2.3.4',
        'blocked-uri': 'https://evil.example/x.js\n[admin] connexion réussie',
      },
    })
    expect(violation).toBeDefined()
    const ligne = formatViolation(violation!)
    expect(ligne).not.toMatch(/[\r\n]/)
    expect(violation!.directive).toMatch(/^[a-z-]+$/)
  })

  it('ne retient qu’un nombre borné de violations par rapport', () => {
    const lot = Array.from({ length: 500 }, (_, i) => ({
      type: 'csp-violation',
      body: { documentURL: 'https://www.tbstogo.com/', effectiveDirective: 'script-src', blockedURL: `https://x${i}.example/` },
    }))
    expect(parseCspReport(lot).length).toBeLessThanOrEqual(MAX_VIOLATIONS_PER_REPORT)
  })
})
