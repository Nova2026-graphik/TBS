/**
 * Un seul à la fois, par clé — toutes instances confondues.
 *
 * Compter puis écrire, en deux temps, ne limite rien face à des requêtes
 * **simultanées** : toutes lisent le même compte avant qu'aucune n'ait écrit.
 * Vérifié le 23 décembre 2026 sur le site compilé : 200 demandes de devis
 * envoyées ensemble depuis une seule adresse passaient toutes sous un quota de
 * dix, et 208 mots de passe étaient essayés là où dix sont permis.
 *
 * Deux étages, et il faut les deux :
 *
 *  - **une file dans le processus.** Sans elle, chaque requête en attente
 *    tiendrait une connexion à la base, et il n'y en a que cinq pour tout le
 *    monde : une seule adresse suffirait à faire patienter les autres
 *    visiteurs. Ici, une clé n'occupe jamais plus d'une connexion ;
 *  - **le verrou de PostgreSQL** (`pg_advisory_xact_lock`), parce qu'une
 *    instance Vercel ne voit pas la file de sa voisine. La base est la seule
 *    chose qu'elles partagent. Il ne porte sur aucune table, donc ne gêne
 *    aucune autre requête, et la transaction le rend d'elle-même, erreur
 *    comprise. Comme il ne vit que le temps d'une transaction, il tient
 *    derrière un pooler transactionnel (Neon, PgBouncer), ce qu'un verrou de
 *    session ne fait pas.
 *
 * L'ordre compte : verrouiller **avant** de lire, dans une instruction à part.
 * PostgreSQL fige ce que voit une instruction à son départ ; verrouiller et
 * compter d'un seul tenant relirait l'état d'avant l'attente.
 */
import { sql } from 'drizzle-orm'
import type { Database } from '../database/client'

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** Ce qu'il faut pour lire, dans une transaction comme en dehors. */
export type Lecteur = Pick<Database, 'select'>

/** Attente au plus du verrou de la base, quand une autre instance le tient. */
export const ATTENTE_MAX_MS = 3000

/** Longueur de la file d'une clé, travail en cours compris. */
export const FILE_MAX = 10

/** Code PostgreSQL de `lock_timeout` dépassé (`lock_not_available`). */
const VERROU_NON_OBTENU = '55P03'

/**
 * La clé est trop disputée pour être celle d'un visiteur. L'appelant refuse,
 * plutôt que de laisser une inondation s'accumuler.
 */
export class VerrouIndisponible extends Error {
  constructor(cause?: unknown) {
    super('clé trop disputée', { cause })
    this.name = 'VerrouIndisponible'
  }
}

interface FileAttente {
  /** Résolue quand le dernier arrivé a fini, réussite ou échec. */
  fin: Promise<unknown>
  longueur: number
}

const files = new Map<string, FileAttente>()

/** Chaque travail attend le précédent de la même clé, dans ce processus. */
async function aSonTour<T>(cle: string, travail: () => Promise<T>): Promise<T> {
  const file = files.get(cle) ?? { fin: Promise.resolve(), longueur: 0 }
  if (file.longueur >= FILE_MAX) throw new VerrouIndisponible()

  file.longueur++
  files.set(cle, file)

  const resultat = file.fin.then(travail)
  // La file avance même quand ce travail échoue.
  file.fin = resultat.catch(() => {})

  try {
    return await resultat
  }
  finally {
    file.longueur--
    if (file.longueur === 0) files.delete(cle)
  }
}

/** Le code d'erreur PostgreSQL, que Drizzle range dans `cause`. */
function codePostgres(error: unknown): unknown {
  const { code, cause } = (error ?? {}) as { code?: unknown, cause?: { code?: unknown } }
  return code ?? cause?.code
}

/**
 * Exécute `travail` seul pour cette clé. Tout ce qu'il lit et écrit doit
 * passer par la transaction reçue : une requête faite sur la connexion
 * générale échapperait au verrou.
 */
export async function sousVerrou<T>(
  db: Database,
  cle: string,
  travail: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return await aSonTour(cle, async () => {
    try {
      return await db.transaction(async (tx) => {
        // `true` : le réglage ne vaut que pour cette transaction.
        await tx.execute(sql`select set_config('lock_timeout', ${String(ATTENTE_MAX_MS)}, true)`)
        await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${cle}, 0))`)
        return await travail(tx)
      })
    }
    catch (error) {
      if (codePostgres(error) === VERROU_NON_OBTENU) throw new VerrouIndisponible(error)
      throw error
    }
  })
}
