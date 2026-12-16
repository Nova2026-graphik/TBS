import { describe, expect, it, vi } from 'vitest'
import {
  buildContentSecurityPolicy,
  buildTimeSecurityOptions,
  contentSecurityPolicyHeaderName,
} from '../../server/utils/securityHeaders'

const directive = (policy: string, name: string) =>
  policy.split('; ').find(part => part.startsWith(`${name} `)) ?? ''

describe('mode de la CSP', () => {
  it('bloque par défaut en production', () => {
    expect(contentSecurityPolicyHeaderName({ dev: false })).toBe('Content-Security-Policy')
    expect(contentSecurityPolicyHeaderName({ dev: false, cspMode: 'enforce' })).toBe('Content-Security-Policy')
  })

  it('ne se contente de signaler que sur demande explicite', () => {
    expect(contentSecurityPolicyHeaderName({ dev: false, cspMode: 'report-only' }))
      .toBe('Content-Security-Policy-Report-Only')
    expect(contentSecurityPolicyHeaderName({ dev: false, cspMode: ' Report-Only ' }))
      .toBe('Content-Security-Policy-Report-Only')
  })

  it('garde le blocage sur une valeur mal saisie, plutôt que de le retirer en silence', () => {
    for (const cspMode of ['', 'enforced', 'reportonly', 'off']) {
      expect(contentSecurityPolicyHeaderName({ dev: false, cspMode })).toBe('Content-Security-Policy')
    }
  })

  it('reste muette en développement', () => {
    expect(contentSecurityPolicyHeaderName({ dev: true })).toBeNull()
  })

  it('n’ajoute upgrade-insecure-requests qu’en mode bloquant', () => {
    expect(buildContentSecurityPolicy({ dev: false })).toContain('upgrade-insecure-requests')
    expect(buildContentSecurityPolicy({ dev: false, cspMode: 'report-only' })).not.toContain('upgrade-insecure-requests')
  })
})

describe('empreintes autorisées', () => {
  it('autorise scripts et styles en ligne par empreinte, jamais par unsafe-inline', () => {
    const policy = buildContentSecurityPolicy({
      dev: false,
      cspScriptHashes: 'sha256-c2NyaXB0',
      cspStyleHashes: '\'sha256-c3R5bGU=\'',
    })
    expect(directive(policy, 'script-src')).toBe('script-src \'self\' \'sha256-c2NyaXB0\'')
    expect(directive(policy, 'style-src')).toBe('style-src \'self\' \'sha256-c3R5bGU=\'')
    expect(directive(policy, 'script-src')).not.toContain('unsafe-inline')
  })

  it('écarte de la variable tout ce qui n’est pas une empreinte', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const policy = buildContentSecurityPolicy({
      dev: false,
      cspScriptHashes: '\'unsafe-inline\',https://evil.example,sha256-AAA=; script-src *,sha384-QUJD',
    })
    expect(directive(policy, 'script-src')).toBe('script-src \'self\' \'sha384-QUJD\'')
    expect(policy).not.toContain('evil.example')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('options figées au build', () => {
  it('bloque par défaut et lit les empreintes supplémentaires', () => {
    expect(buildTimeSecurityOptions({})).toMatchObject({ dev: false, cspMode: 'enforce', cspScriptHashes: '', cspStyleHashes: '' })
    expect(buildTimeSecurityOptions({ NUXT_SECURITY_CSP_MODE: 'report-only', NUXT_SECURITY_CSP_STYLE_HASHES: 'sha256-x' }))
      .toMatchObject({ cspMode: 'report-only', cspStyleHashes: 'sha256-x' })
  })
})
