/**
 * Admission d'une demande de devis : quota, doublon et écriture, d'un bloc.
 *
 * Ces trois gestes se suivaient, chacun dans sa requête. Pour des envois
 * espacés, le résultat était juste ; pour des envois **simultanés**, aucun ne
 * voyait les autres. Un double clic donnait deux demandes, et une seule
 * machine pouvait en écrire deux cents d'un coup — autant de courriels à
 * l'équipe, sur un quota d'envoi de trois cents par jour : de quoi priver TBS
 * de ses vraies notifications jusqu'au lendemain.
 *
 * Ils se font désormais sous un verrou propre à l'adresse du demandeur — cf.
 * `verrou.ts`. Deux visiteurs différents ne s'attendent jamais.
 */
import type { Database } from '../database/client'
import * as schema from '../database/schema'
import { findDuplicateQuote } from './quoteGuards'
import { countRecentRequests, WINDOW_MS } from './rateLimit'
import { sousVerrou, VerrouIndisponible } from './verrou'

export type DemandeDevis = typeof schema.quoteRequests.$inferInsert

export type Admission
  /** Écrite : c'est la seule issue qui se notifie. */
  = | { etat: 'acceptee', id: string | null }
  /** Déjà reçue il y a peu : on rend la première, sans rien écrire. */
    | { etat: 'doublon', id: string }
  /** Quota horaire atteint pour cette adresse. */
    | { etat: 'quota' }

async function ecrire(db: Pick<Database, 'insert'>, demande: DemandeDevis): Promise<Admission> {
  const [ligne] = await db
    .insert(schema.quoteRequests)
    .values(demande)
    .returning({ id: schema.quoteRequests.id })

  return { etat: 'acceptee', id: ligne?.id ?? null }
}

/**
 * Décide du sort d'une demande, et l'écrit si elle est admise.
 *
 * Sans empreinte d'adresse, rien ne permet de compter ni de reconnaître un
 * doublon : la demande est écrite telle quelle, comme avant.
 *
 * Une panne de base remonte à l'appelant : la demande n'a pas été écrite, et
 * le visiteur doit l'apprendre.
 */
export async function admettreDevis(
  db: Database,
  demande: DemandeDevis,
  limit: number,
  now: Date = new Date(),
): Promise<Admission> {
  const { ipHash, phone, message } = demande
  if (!ipHash) return await ecrire(db, demande)

  try {
    return await sousVerrou(db, `devis:${ipHash}`, async (tx): Promise<Admission> => {
      const recentes = await countRecentRequests(tx, ipHash, new Date(now.getTime() - WINDOW_MS))
      if (recentes >= limit) return { etat: 'quota' }

      const id = await findDuplicateQuote(tx, { ipHash, phone, message }, now)
      if (id) return { etat: 'doublon', id }

      return await ecrire(tx, demande)
    })
  }
  catch (error) {
    // Trop d'envois simultanés depuis cette adresse : c'est le quota qui parle.
    if (error instanceof VerrouIndisponible) return { etat: 'quota' }
    throw error
  }
}
