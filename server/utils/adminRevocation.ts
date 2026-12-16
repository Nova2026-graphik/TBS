/**
 * Révocation des sessions de l'espace de suivi — cf. `adminRevokedSessions`
 * dans le schéma pour le pourquoi.
 *
 * Seule l'empreinte du jeton est écrite, avec sa date d'expiration ; au-delà,
 * le jeton est mort de lui-même et la purge nocturne efface la ligne.
 */
import { eq, lt } from 'drizzle-orm'
import type { useDb } from '../database/client'
import * as schema from '../database/schema'
import { tokenFingerprint } from './adminSession'

type Database = NonNullable<ReturnType<typeof useDb>>

/** Code PostgreSQL « relation inexistante » : la migration 0008 n'est pas passée. */
const UNDEFINED_TABLE = '42P01'

let missingTableWarned = false

/** `true` si l'erreur vient d'une table absente, sous Drizzle ou en direct. */
function isMissingTable(error: unknown): boolean {
  const err = error as { code?: string, cause?: { code?: string } } | null
  return err?.code === UNDEFINED_TABLE || err?.cause?.code === UNDEFINED_TABLE
}

function warnMissingTable(): void {
  if (missingTableWarned) return
  missingTableWarned = true
  console.error(
    '[admin] table admin_revoked_sessions absente : appliquez la migration '
    + '0008 (`npm run db:migrate`). D\'ici là, la déconnexion ne révoque pas le jeton.',
  )
}

/** Inscrit le jeton comme révoqué jusqu'à son expiration. Ne lève jamais. */
export async function revokeSession(db: Database, token: string, expiresAt: number): Promise<void> {
  try {
    await db
      .insert(schema.adminRevokedSessions)
      .values({ tokenHash: tokenFingerprint(token), expiresAt: new Date(expiresAt) })
      .onConflictDoNothing()
  }
  catch (error) {
    if (isMissingTable(error)) warnMissingTable()
    else console.error('[admin] révocation non enregistrée :', error)
  }
}

/**
 * `true` si le jeton a été révoqué.
 *
 * Une base qui ne répond pas lève : l'appelant refuse l'accès, ce qui ne coûte
 * rien — sans base, la liste des demandes ne s'afficherait pas davantage. Seule
 * exception, la table absente d'un déploiement dont la migration n'est pas
 * encore passée : l'accès reste possible, et le journal le dit fort.
 */
export async function isSessionRevoked(db: Database, token: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ id: schema.adminRevokedSessions.id })
      .from(schema.adminRevokedSessions)
      .where(eq(schema.adminRevokedSessions.tokenHash, tokenFingerprint(token)))
      .limit(1)
    return Boolean(row)
  }
  catch (error) {
    if (isMissingTable(error)) {
      warnMissingTable()
      return false
    }
    throw error
  }
}

/** Efface les révocations de jetons déjà expirés. */
export async function purgeRevokedSessions(db: Database, now: Date = new Date()): Promise<number> {
  const supprimees = await db
    .delete(schema.adminRevokedSessions)
    .where(lt(schema.adminRevokedSessions.expiresAt, now))
    .returning({ id: schema.adminRevokedSessions.id })

  return supprimees.length
}
