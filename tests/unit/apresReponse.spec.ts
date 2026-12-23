import { afterEach, describe, expect, it, vi } from 'vitest'
import { apresReponse } from '../../server/utils/apresReponse'

const CONTEXTE_VERCEL = Symbol.for('@vercel/request-context')
const global = globalThis as Record<symbol, unknown>

afterEach(() => {
  Reflect.deleteProperty(global, CONTEXTE_VERCEL)
})

/** Sans ce relais, Vercel met l'instance en pause et l'alerte d'erreur se perd. */
describe('travail après la réponse', () => {
  it('confie la promesse à Vercel', () => {
    const waitUntil = vi.fn()
    global[CONTEXTE_VERCEL] = { get: () => ({ waitUntil }) }

    const travail = Promise.resolve()
    apresReponse(travail)
    expect(waitUntil).toHaveBeenCalledExactlyOnceWith(travail)
  })

  it('ne fait rien ailleurs, ni hors d’une requête', () => {
    expect(() => apresReponse(Promise.resolve())).not.toThrow()

    global[CONTEXTE_VERCEL] = { get: () => undefined }
    expect(() => apresReponse(Promise.resolve())).not.toThrow()
  })
})
