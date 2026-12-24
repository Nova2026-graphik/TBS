import { describe, expect, it } from 'vitest'
import type { Database } from '../../server/database/client'
import { FILE_MAX, sousVerrou, VerrouIndisponible } from '../../server/utils/verrou'
import { fausseBase } from './fausseBase'

const pause = (ms = 1) => new Promise(resolve => setTimeout(resolve, ms))

describe('un seul à la fois, par clé', () => {
  it('verrouille avant de lire, dans des instructions séparées', async () => {
    const { db, journal } = fausseBase()
    await sousVerrou(db, 'cle', async () => {
      journal.push('travail')
    })

    expect(journal).toHaveLength(3)
    expect(journal[0]).toContain('lock_timeout')
    expect(journal[1]).toContain('pg_advisory_xact_lock')
    expect(journal[2]).toBe('travail')
  })

  it('n’entrelace jamais deux travaux de la même clé', async () => {
    const { db } = fausseBase()
    const traces: string[] = []
    const travail = (nom: string) => sousVerrou(db, 'cle', async () => {
      traces.push(`${nom} commence`)
      await pause()
      traces.push(`${nom} finit`)
    })

    await Promise.all([travail('a'), travail('b'), travail('c')])
    expect(traces).toEqual(['a commence', 'a finit', 'b commence', 'b finit', 'c commence', 'c finit'])
  })

  it('ne tient qu’une connexion par clé, et ne fait pas attendre les autres clés', async () => {
    const seule = fausseBase()
    await Promise.all(Array.from({ length: 5 }, () => sousVerrou(seule.db, 'cle', () => pause())))
    expect(seule.picDeTransactions()).toBe(1)

    const plusieurs = fausseBase()
    await Promise.all(['a', 'b', 'c'].map(cle => sousVerrou(plusieurs.db, cle, () => pause())))
    expect(plusieurs.picDeTransactions()).toBe(3)
  })

  it('refuse tout de suite au-delà de la file, puis se libère', async () => {
    const { db } = fausseBase()
    const tentatives = await Promise.allSettled(
      Array.from({ length: FILE_MAX + 5 }, (_, i) => sousVerrou(db, 'cle', async () => i)),
    )

    expect(tentatives.filter(t => t.status === 'fulfilled')).toHaveLength(FILE_MAX)
    for (const t of tentatives.slice(FILE_MAX)) {
      expect((t as PromiseRejectedResult).reason).toBeInstanceOf(VerrouIndisponible)
    }

    await expect(sousVerrou(db, 'cle', async () => 'suivant')).resolves.toBe('suivant')
  })

  it('n’est pas bloquée par un travail qui échoue', async () => {
    const { db } = fausseBase()
    const [echec, suivant] = await Promise.allSettled([
      sousVerrou(db, 'cle', () => Promise.reject(new Error('raté'))),
      sousVerrou(db, 'cle', async () => 'ok'),
    ])

    expect(echec).toMatchObject({ status: 'rejected', reason: { message: 'raté' } })
    expect(suivant).toEqual({ status: 'fulfilled', value: 'ok' })
  })

  it('distingue un verrou trop attendu d’une vraie panne', async () => {
    const baseQuiRejette = (cause: unknown) => ({
      transaction: () => Promise.reject(Object.assign(new Error('Failed query'), { cause })),
    }) as unknown as Database

    await expect(sousVerrou(baseQuiRejette({ code: '55P03' }), 'cle', async () => {}))
      .rejects.toBeInstanceOf(VerrouIndisponible)
    await expect(sousVerrou(baseQuiRejette({ code: '42P01' }), 'cle', async () => {}))
      .rejects.toThrow('Failed query')
  })
})
