/**
 * Limitation de débit des demandes de devis.
 *
 * La `Map` en mémoire qu'utilisait `quotes.post.ts` ne tenait que sur un
 * serveur Node unique et permanent. Sur Vercel, Netlify ou Cloudflare — les
 * cibles que recommande le README — chaque instance a la sienne : la limite
 * devient « 10 par heure et par instance », et un démarrage à froid la remet
 * à zéro. Autant dire pas de limite du tout.
 *
 * Le compteur partagé est donc la base : `quote_requests` porte déjà l'index
 * `(ip_hash, created_at)`, posé pour cette question précise. Compter les
 * lignes d'une fenêtre glissante d'une heure ne coûte qu'un parcours d'index,
 * ne demande aucun service supplémentaire — ni Redis, ni KV — et vaut pour
 * toutes les instances à la fois, y compris celles qui viennent de démarrer.
 *
 * Sans base configurée, on retombe sur la fenêtre en mémoire. Elle ne vaut
 * que pour un processus unique, mais dans cette configuration il n'y a de
 * toute façon rien à écrire : la demande n'est que journalisée.
 */
import { and, eq, gt, lt, sql } from 'drizzle-orm'
import type { useDb } from '../database/client'
import * as schema from '../database/schema'
import { sousVerrou, VerrouIndisponible } from './verrou'
import type { Lecteur } from './verrou'

type Database = NonNullable<ReturnType<typeof useDb>>

/** Fenêtre glissante : une heure, comme l'annonce le message de refus. */
export const WINDOW_MS = 60 * 60 * 1000

/** Où le compte a été tenu — journalisé, et utile aux tests. */
export type RateLimitScope = 'database' | 'memory'

export interface RateLimitResult {
  limited: boolean
  scope: RateLimitScope
  /** Demandes déjà retenues dans la fenêtre, celle-ci non comprise. */
  hits: number
}

const memoryBuckets = new Map<string, number[]>()

/**
 * Fenêtre glissante en mémoire — repli mono-instance.
 *
 * Exportée pour être testable et pour que l'appelant sache ce qu'il utilise.
 * Elle compte l'essai courant, contrairement au chemin base de données où
 * c'est la ligne insérée qui fera le compte au coup suivant.
 */
export function isRateLimitedInMemory(key: string, limit: number, now = Date.now()): RateLimitResult {
  const previous = countInMemory(key, now)
  recordInMemory(key, now)

  return { limited: previous >= limit, scope: 'memory', hits: previous }
}

/** Coups retenus dans la fenêtre, sans rien y ajouter. */
function countInMemory(key: string, now: number): number {
  return (memoryBuckets.get(key) ?? []).filter(t => now - t < WINDOW_MS).length
}

/** Clés retenues au plus par la fenêtre en mémoire. */
export const MAX_MEMORY_BUCKETS = 5000

/** Intervalle minimal entre deux purges complètes. */
const MEMORY_PURGE_INTERVAL_MS = 60 * 1000

let lastMemoryPurge = Number.NEGATIVE_INFINITY

/**
 * Ajoute un coup, en bornant la Map.
 *
 * L'ancienne purge parcourait toute la Map à **chaque** coup dès 5 000 clés —
 * un coût quadratique dès que les clés sont jeunes, c'est-à-dire précisément
 * quand on est inondé. Désormais : une purge complète au plus par minute, et
 * si la Map reste pleine, la clé la plus ancienne cède sa place (une `Map`
 * itère dans l'ordre d'insertion). Coût et mémoire bornés.
 */
function recordInMemory(key: string, now: number): void {
  const existing = memoryBuckets.get(key)
  const hits = (existing ?? []).filter(t => now - t < WINDOW_MS)
  hits.push(now)

  if (!existing && memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    if (now - lastMemoryPurge >= MEMORY_PURGE_INTERVAL_MS) {
      lastMemoryPurge = now
      for (const [k, v] of memoryBuckets) {
        if (!v.some(t => now - t < WINDOW_MS)) memoryBuckets.delete(k)
      }
    }
    if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
      const oldest = memoryBuckets.keys().next().value
      if (oldest !== undefined) memoryBuckets.delete(oldest)
    }
  }

  memoryBuckets.set(key, hits)
}

/** Retire un coup enregistré à `at` — la tentative qu'il comptait a réussi. */
function forgetInMemory(key: string, at: number): void {
  const hits = memoryBuckets.get(key)
  const index = hits?.indexOf(at) ?? -1
  if (!hits || index < 0) return

  hits.splice(index, 1)
  if (hits.length === 0) memoryBuckets.delete(key)
}

/** Remet le compteur en mémoire à zéro (tests). */
export function resetRateLimitMemory(): void {
  memoryBuckets.clear()
  lastMemoryPurge = Number.NEGATIVE_INFINITY
}

/** Clés retenues en mémoire (tests). */
export function memoryBucketCount(): number {
  return memoryBuckets.size
}

/**
 * Demandes déjà enregistrées pour cette empreinte d'IP dans la dernière heure.
 *
 * Le compte porte sur les demandes *écrites*, pas sur les tentatives : une
 * requête rejetée plus tôt — schéma invalide, champ piège — n'a jamais atteint
 * la table et ne consomme pas le quota. C'est le comportement voulu, la limite
 * vise l'inondation du carnet de demandes.
 */
export async function countRecentRequests(db: Lecteur, ipHash: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.quoteRequests)
    .where(and(eq(schema.quoteRequests.ipHash, ipHash), gt(schema.quoteRequests.createdAt, since)))

  return row?.count ?? 0
}

/**
 * Décide si cette empreinte d'IP a dépassé son quota horaire.
 *
 * C'est un **premier tri**, qui refuse à peu de frais une adresse déjà au
 * plafond. Il ne suffit pas : des envois simultanés le franchissent ensemble.
 * Le compte qui fait foi est refait sous verrou par `admettreDevis`.
 *
 * En cas de base injoignable, on retombe sur la mémoire plutôt que de laisser
 * passer : la requête va de toute façon échouer à l'insertion, mais le quota
 * ne doit pas s'ouvrir en grand parce que la base tousse.
 */
export async function isQuoteRateLimited(
  db: Database | null,
  ipHash: string,
  limit: number,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  if (!db) return isRateLimitedInMemory(ipHash, limit, now.getTime())

  try {
    const hits = await countRecentRequests(db, ipHash, new Date(now.getTime() - WINDOW_MS))
    return { limited: hits >= limit, scope: 'database', hits }
  }
  catch (error) {
    console.error('[devis] comptage du quota impossible, repli en mémoire :', error)
    return isRateLimitedInMemory(ipHash, limit, now.getTime())
  }
}

/* ── Ouverture de session sur l'espace de suivi ────────────────────────────── */

export interface AdminAttempt extends RateLimitResult {
  /** À appeler quand le mot de passe est bon : la tentative ne coûte rien. */
  release: () => Promise<void>
}

const RIEN_A_RENDRE = async (): Promise<void> => {}

/** Même règle en mémoire, sans base. Tout se joue d'un trait, sans attente. */
function reserveInMemory(key: string, limit: number, now: number): AdminAttempt {
  const hits = countInMemory(key, now)
  if (hits >= limit) return { limited: true, scope: 'memory', hits, release: RIEN_A_RENDRE }

  recordInMemory(key, now)
  return {
    limited: false,
    scope: 'memory',
    hits,
    release: async () => forgetInMemory(key, now),
  }
}

/**
 * Réserve une tentative de connexion **avant** de regarder le mot de passe.
 *
 * L'échec était noté après coup : entre le compte et la note, tout ce qui
 * arrivait en même temps passait — 208 mots de passe essayés pour dix permis.
 * La place est maintenant prise d'abord, sous verrou, et rendue si le mot de
 * passe est bon. Un échec n'a rien à faire : la réservation est sa trace.
 *
 * Une réussite ne consomme donc toujours rien. Dix ouvertures de session
 * légitimes dans l'heure — deux personnes, quelques onglets, un cookie expiré
 * — verrouillaient l'accès, et un garde-fou qui punit l'usage normal finit par
 * être désactivé.
 */
export async function reserveAdminAttempt(
  db: Database | null,
  ipHash: string,
  limit: number,
  now: Date = new Date(),
): Promise<AdminAttempt> {
  const at = now.getTime()
  if (!db) return reserveInMemory(ipHash, limit, at)

  try {
    const t = schema.adminAttempts
    const { hits, id } = await sousVerrou(db, ipHash, async (tx) => {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(t)
        .where(and(eq(t.ipHash, ipHash), gt(t.createdAt, new Date(at - WINDOW_MS))))

      const hits = row?.count ?? 0
      if (hits >= limit) return { hits, id: null }

      const [reservee] = await tx.insert(t).values({ ipHash }).returning({ id: t.id })
      return { hits, id: reservee?.id ?? null }
    })

    if (id === null) return { limited: true, scope: 'database', hits, release: RIEN_A_RENDRE }

    // Doublé en mémoire : une base qui tombe en pleine attaque ne remet pas
    // le compteur à zéro.
    recordInMemory(ipHash, at)

    return {
      limited: false,
      scope: 'database',
      hits,
      release: async () => {
        forgetInMemory(ipHash, at)
        try {
          await db.delete(t).where(eq(t.id, id))
        }
        catch (error) {
          // Une place non rendue se libère seule au bout d'une heure : elle ne
          // doit pas faire échouer une connexion réussie.
          console.error('[admin] tentative réussie non décomptée :', error)
        }
      },
    }
  }
  catch (error) {
    // Trop d'essais simultanés pour obtenir son tour : c'est un robot.
    if (error instanceof VerrouIndisponible) {
      return { limited: true, scope: 'database', hits: limit, release: RIEN_A_RENDRE }
    }
    // Une base qui tousse ne doit pas ouvrir la porte en grand.
    console.error('[admin] comptage des tentatives impossible, repli en mémoire :', error)
    return reserveInMemory(ipHash, limit, at)
  }
}

/**
 * Purge les tentatives passées.
 *
 * La fenêtre de comptage ne remonte qu'à une heure : conserver des empreintes
 * d'adresses au-delà de leur usage n'a pas de justification. Vingt-quatre
 * heures laissent de quoi constater une attaque en cours avant l'effacement.
 */
export async function purgeAdminAttempts(
  db: Database,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const supprimees = await db
    .delete(schema.adminAttempts)
    .where(lt(schema.adminAttempts.createdAt, cutoff))
    .returning({ id: schema.adminAttempts.id })

  return supprimees.length
}
