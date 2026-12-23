import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as schema from '../../server/database/schema'

/**
 * Les limites tiennent-elles d'une instance à l'autre ?
 *
 * Les autres suites s'exécutent dans un seul processus, où la file de
 * `verrou.ts` suffit. En production, les instances Vercel ne partagent que la
 * base, et c'est alors le verrou de PostgreSQL qui travaille : seule une vraie
 * base peut le vérifier.
 *
 * Se lance avec `TEST_DATABASE_URL`, l'adresse d'une base **jetable** : la
 * suite y joue les migrations. Sans elle, la suite est ignorée.
 */
const url = process.env.TEST_DATABASE_URL

/**
 * Plus d'instances que de places : sans verrou, la première vague compte zéro
 * partout et passe tout entière. Deux instances ne se croisaient pas assez
 * pour le montrer à coup sûr.
 */
const INSTANCES = 8
const QUOTA = 3

describe.skipIf(!url)('plusieurs instances sur la même base', () => {
  const connexions: ReturnType<typeof postgres>[] = []
  const ipDevis = randomUUID()
  const ipDouble = randomUUID()
  const ipAdmin = randomUUID()

  /** Une instance : son propre pool, et sa propre file d'attente en mémoire. */
  async function instance() {
    vi.resetModules()
    const { admettreDevis } = await import('../../server/utils/quoteAdmission')
    const { reserveAdminAttempt } = await import('../../server/utils/rateLimit')
    const connexion = postgres(url!, { max: 1, prepare: false, onnotice: () => {} })
    connexions.push(connexion)
    return { db: drizzle(connexion, { schema }), admettreDevis, reserveAdminAttempt }
  }

  let instances: Awaited<ReturnType<typeof instance>>[]

  beforeAll(async () => {
    instances = []
    for (let i = 0; i < INSTANCES; i++) instances.push(await instance())

    await migrate(instances[0]!.db, {
      migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
    })
    // Connexions déjà ouvertes : le temps d'en établir une étalerait les envois.
    await Promise.all(instances.map(({ db }) => db.execute('select 1')))
  }, 30_000)

  afterAll(async () => {
    const { db } = instances[0]!
    await db.delete(schema.quoteRequests).where(inArray(schema.quoteRequests.ipHash, [ipDevis, ipDouble]))
    await db.delete(schema.adminAttempts).where(eq(schema.adminAttempts.ipHash, ipAdmin))
    await Promise.all(connexions.map(c => c.end()))
  })

  /** Deux envois par instance, tous ensemble. */
  const ensemble = <T>(envoi: (i: number, instance: typeof instances[number]) => Promise<T>) =>
    Promise.all(Array.from({ length: INSTANCES * 2 }, (_, i) => envoi(i, instances[i % INSTANCES]!)))

  const demande = (message: string, ipHash: string) => ({
    name: 'Client', phone: '+22890000000', branch: 'TBS Événementiel', requestType: 'Mariage', message, ipHash,
  })

  it('n’écrit pas plus de demandes que le quota', async () => {
    const admissions = await ensemble((i, { db, admettreDevis }) =>
      admettreDevis(db, demande(`Demande ${i}`, ipDevis), QUOTA))

    expect(admissions.filter(a => a.etat === 'acceptee')).toHaveLength(QUOTA)
    const ecrites = await instances[0]!.db.$count(schema.quoteRequests, eq(schema.quoteRequests.ipHash, ipDevis))
    expect(ecrites).toBe(QUOTA)
  })

  it('n’écrit qu’une fois la même demande', async () => {
    const admissions = await ensemble((_, { db, admettreDevis }) =>
      admettreDevis(db, demande('La même', ipDouble), QUOTA))

    expect(admissions.filter(a => a.etat === 'acceptee')).toHaveLength(1)
    expect(admissions.filter(a => a.etat === 'doublon')).toHaveLength(INSTANCES * 2 - 1)
  })

  it('n’accorde pas plus d’essais de mot de passe que le quota', async () => {
    const tentatives = await ensemble((_, { db, reserveAdminAttempt }) =>
      reserveAdminAttempt(db, ipAdmin, QUOTA))

    expect(tentatives.filter(t => !t.limited)).toHaveLength(QUOTA)
  })
})
