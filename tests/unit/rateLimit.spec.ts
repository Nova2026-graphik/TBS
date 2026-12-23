import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  isQuoteRateLimited,
  isRateLimitedInMemory,
  MAX_MEMORY_BUCKETS,
  memoryBucketCount,
  reserveAdminAttempt,
  resetRateLimitMemory,
  WINDOW_MS,
} from '../../server/utils/rateLimit'
import { baseEnPanne, fausseBase } from './fausseBase'

type Database = Parameters<typeof isQuoteRateLimited>[0]

/** Base qui répond `hits` au décompte de la fenêtre. */
function baseAvec(hits: number): Database {
  const chain = {
    select: () => chain,
    from: () => chain,
    where: () => Promise.resolve([{ count: hits }]),
  }
  return chain as unknown as Database
}

beforeEach(() => {
  resetRateLimitMemory()
})

describe('fenêtre en mémoire', () => {
  it('laisse passer jusqu’à la limite, refuse au-delà', async () => {
    for (let i = 0; i < 10; i++) {
      expect(isRateLimitedInMemory('ip', 10).limited).toBe(false)
    }
    expect(isRateLimitedInMemory('ip', 10).limited).toBe(true)
  })

  it('compte séparément deux adresses', () => {
    for (let i = 0; i < 10; i++) isRateLimitedInMemory('ip-a', 10)

    expect(isRateLimitedInMemory('ip-a', 10).limited).toBe(true)
    expect(isRateLimitedInMemory('ip-b', 10).limited).toBe(false)
  })

  it('oublie les envois sortis de la fenêtre', () => {
    const debut = Date.now()
    for (let i = 0; i < 10; i++) isRateLimitedInMemory('ip', 10, debut)

    expect(isRateLimitedInMemory('ip', 10, debut).limited).toBe(true)
    expect(isRateLimitedInMemory('ip', 10, debut + WINDOW_MS + 1).limited).toBe(false)
  })
})

describe('décompte en base', () => {
  it('refuse dès que le quota est atteint', async () => {
    const decision = await isQuoteRateLimited(baseAvec(10), 'ip', 10)
    expect(decision).toMatchObject({ limited: true, scope: 'database', hits: 10 })
  })

  it('laisse passer sous le quota', async () => {
    const decision = await isQuoteRateLimited(baseAvec(9), 'ip', 10)
    expect(decision).toMatchObject({ limited: false, scope: 'database' })
  })

  it('retombe en mémoire quand la base est absente', async () => {
    const decision = await isQuoteRateLimited(null, 'ip', 10)
    expect(decision.scope).toBe('memory')
  })

  it('retombe en mémoire quand le décompte échoue, sans ouvrir le quota', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    const enPanne = {
      select: () => {
        throw new Error('connexion perdue')
      },
    } as unknown as Database

    for (let i = 0; i < 10; i++) await isQuoteRateLimited(enPanne, 'ip', 10)
    const decision = await isQuoteRateLimited(enPanne, 'ip', 10)

    expect(decision).toMatchObject({ limited: true, scope: 'memory' })
    journal.mockRestore()
  })
})

/* ── Ouverture de session sur l'espace de suivi ────────────────────────────── */

/** Le même contrat, avec et sans base : seul l'endroit du compte change. */
describe.each([
  { ou: 'en mémoire', scope: 'memory', creer: () => null },
  { ou: 'en base', scope: 'database', creer: () => fausseBase().db },
])('limiteur de la page de connexion, $ou', ({ scope, creer }) => {
  it('ne compte pas les connexions réussies', async () => {
    // Le cas qui verrouillait l'accès aux personnes autorisées : dix
    // ouvertures de session dans l'heure, toutes légitimes.
    const db = creer()
    for (let i = 0; i < 20; i++) {
      const tentative = await reserveAdminAttempt(db, 'ip', 10)
      expect(tentative).toMatchObject({ limited: false, scope })
      await tentative.release()
    }
  })

  it('verrouille après dix échecs, et pas avant', async () => {
    const db = creer()
    for (let i = 0; i < 10; i++) {
      expect(await reserveAdminAttempt(db, 'ip', 10)).toMatchObject({ limited: false, hits: i })
    }
    expect(await reserveAdminAttempt(db, 'ip', 10)).toMatchObject({ limited: true, scope })
  })

  /**
   * La faille du 23 décembre 2026 : l'échec était noté après la vérification,
   * et 208 mots de passe sur 500 étaient essayés d'un seul paquet.
   */
  it('n’en laisse pas passer plus de dix, même en un seul paquet', async () => {
    const db = creer()
    const tentatives = await Promise.all(
      Array.from({ length: 500 }, () => reserveAdminAttempt(db, 'ip', 10)),
    )

    expect(tentatives.filter(t => !t.limited)).toHaveLength(10)
  })

  it('sépare les adresses', async () => {
    const db = creer()
    for (let i = 0; i < 10; i++) await reserveAdminAttempt(db, 'ip-a', 10)

    expect((await reserveAdminAttempt(db, 'ip-a', 10)).limited).toBe(true)
    expect((await reserveAdminAttempt(db, 'ip-b', 10)).limited).toBe(false)
  })

  it('oublie les échecs sortis de la fenêtre', async () => {
    const db = creer()
    const debut = Date.now()
    for (let i = 0; i < 10; i++) await reserveAdminAttempt(db, 'ip', 10, new Date(debut))

    expect((await reserveAdminAttempt(db, 'ip', 10, new Date(debut))).limited).toBe(true)
    // Une minute de marge : la base date ses lignes elle-même.
    expect((await reserveAdminAttempt(db, 'ip', 10, new Date(debut + WINDOW_MS + 60_000))).limited)
      .toBe(false)
  })
})

describe('limiteur de la page de connexion, base en panne', () => {
  it('retombe en mémoire, sans ouvrir la porte ni oublier les échecs déjà comptés', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { db } = fausseBase()

    for (let i = 0; i < 6; i++) await reserveAdminAttempt(db, 'ip', 10)
    for (let i = 0; i < 4; i++) {
      expect(await reserveAdminAttempt(baseEnPanne(), 'ip', 10)).toMatchObject({ limited: false, scope: 'memory' })
    }

    expect(await reserveAdminAttempt(baseEnPanne(), 'ip', 10)).toMatchObject({ limited: true, scope: 'memory' })
    journal.mockRestore()
  })

  it('ne fait pas échouer une connexion réussie dont la place n’a pu être rendue', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { db } = fausseBase()
    const tentative = await reserveAdminAttempt(
      { ...db, delete: () => ({ where: () => Promise.reject(new Error('connexion perdue')) }) } as unknown as Database,
      'ip',
      10,
    )

    await expect(tentative.release()).resolves.toBeUndefined()
    journal.mockRestore()
  })
})

describe('limiteur en mémoire borné (audit du 16 décembre 2026)', () => {
  it('ne retient pas plus de clés que sa capacité, et reste rapide', () => {
    resetRateLimitMemory()
    const debut = performance.now()
    for (let i = 0; i < MAX_MEMORY_BUCKETS * 3; i++) isRateLimitedInMemory(`ip-${i}`, 10, 1_000_000 + i)
    expect(memoryBucketCount()).toBeLessThanOrEqual(MAX_MEMORY_BUCKETS)
    expect(performance.now() - debut).toBeLessThan(2000)
    resetRateLimitMemory()
  })
})
