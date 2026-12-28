/**
 * Base en mémoire pour les garde-fous des devis et de la connexion.
 *
 * Chaque requête y coûte un aller-retour. C'est tout l'intérêt : la faille du
 * 23 décembre 2026 tenait dans cet intervalle, entre le compte et l'écriture.
 * Une fausse base instantanée la cacherait, et les tests passeraient sans rien
 * prouver.
 *
 * Elle ne connaît que ce que ces modules emploient. Le verrou de PostgreSQL,
 * lui, se vérifie sur une vraie base — cf. `concurrence.spec.ts`.
 */
import { getTableName } from 'drizzle-orm'
import type { SQL, Table } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { Database } from '../../server/database/client'

export type Ligne = Record<string, unknown> & { id: string, createdAt: Date }

const dialecte = new PgDialect()

export function fausseBase(latenceMs = 1) {
  const tables = new Map<string, Ligne[]>()
  /** Ce qui a été demandé à la base, dans l'ordre. */
  const journal: string[] = []
  let ouvertes = 0
  let pic = 0
  let numero = 0

  const allerRetour = () => new Promise(resolve => setTimeout(resolve, latenceMs))

  function lignes(table: Table): Ligne[] {
    const nom = getTableName(table)
    if (!tables.has(nom)) tables.set(nom, [])
    return tables.get(nom)!
  }

  const requetes = {
    execute: async (requete: SQL) => {
      journal.push(dialecte.sqlToQuery(requete).sql)
      await allerRetour()
      return []
    },
    select: (champs: Record<string, unknown>) => ({
      from: (table: Table) => ({
        where: (condition: SQL) => {
          // Toujours l'empreinte puis le début de la fenêtre ; pour un doublon,
          // le téléphone et le message en plus.
          const [ipHash, depuis, phone, message] = dialecte.sqlToQuery(condition).params
          const lire = async () => {
            journal.push(`select ${getTableName(table)}`)
            await allerRetour()
            const trouvees = lignes(table).filter(l =>
              l.ipHash === ipHash
              && l.createdAt > new Date(depuis as string)
              && (phone === undefined || (l.phone === phone && l.message === message)))
            return 'count' in champs ? [{ count: trouvees.length }] : trouvees.reverse()
          }
          const resultat = lire()
          return Object.assign(resultat, { orderBy: () => ({ limit: () => resultat }) })
        },
      }),
    }),
    insert: (table: Table) => ({
      values: (valeurs: Record<string, unknown>) => ({
        returning: async () => {
          journal.push(`insert ${getTableName(table)}`)
          await allerRetour()
          const ligne = { ...valeurs, id: `ligne-${++numero}`, createdAt: new Date() }
          lignes(table).push(ligne)
          return [ligne]
        },
      }),
    }),
    delete: (table: Table) => ({
      where: async (condition: SQL) => {
        journal.push(`delete ${getTableName(table)}`)
        await allerRetour()
        const [id] = dialecte.sqlToQuery(condition).params
        tables.set(getTableName(table), lignes(table).filter(l => l.id !== id))
      },
    }),
  }

  const db = {
    ...requetes,
    transaction: async (travail: (tx: typeof requetes) => Promise<unknown>) => {
      ouvertes++
      pic = Math.max(pic, ouvertes)
      try {
        return await travail(requetes)
      }
      finally {
        ouvertes--
      }
    },
  }

  return {
    db: db as unknown as Database,
    lignes,
    journal,
    /** Transactions ouvertes en même temps, au plus : autant de connexions prises. */
    picDeTransactions: () => pic,
  }
}

/** Base dont la moindre requête échoue. */
export function baseEnPanne(): Database {
  const panne = () => {
    throw new Error('connexion perdue')
  }
  return { select: panne, insert: panne, delete: panne, transaction: panne } as unknown as Database
}
