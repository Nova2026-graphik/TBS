/**
 * GET /api/health — point de contrôle pour la surveillance externe.
 *
 * Surveiller `/` dit seulement que le serveur répond ; il peut très bien
 * servir la page d'accueil pré-rendue alors que la base est tombée et que
 * toute demande de devis se perd. Ce point vérifie la dépendance qui compte.
 *
 * Il renvoie **503** quand une base est configurée mais injoignable : c'est ce
 * code que les services de surveillance interprètent comme une panne.
 *
 * Aucun détail interne n'est publié — ni version, ni chemin, ni message
 * d'erreur, ni durée de fonctionnement : l'adresse est publique par
 * nécessité. La durée, publiée jusqu'au 16 décembre 2026, disait à qui
 * l'interrogeait quand une instance venait de (re)démarrer — de quoi caler
 * une attaque sur un compteur en mémoire tout juste remis à zéro.
 */
import { sql } from 'drizzle-orm'
import { useDb } from '../database/client'

type DatabaseState = 'ok' | 'absente' | 'injoignable'

export default defineEventHandler(async (event) => {
  const db = useDb()
  let database: DatabaseState = 'absente'

  if (db) {
    try {
      await db.execute(sql`select 1`)
      database = 'ok'
    }
    catch (error) {
      database = 'injoignable'
      console.error('[sante] base injoignable :', error)
    }
  }

  const healthy = database !== 'injoignable'
  setResponseStatus(event, healthy ? 200 : 503)

  // Un contrôle de santé mis en cache ne contrôle plus rien.
  setResponseHeader(event, 'cache-control', 'no-store')

  return {
    ok: healthy,
    database,
  }
})
