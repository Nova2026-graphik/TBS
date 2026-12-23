import { describe, expect, it } from 'vitest'
import type { Database } from '../../server/database/client'
import * as schema from '../../server/database/schema'
import { admettreDevis } from '../../server/utils/quoteAdmission'
import type { Admission, DemandeDevis } from '../../server/utils/quoteAdmission'
import { baseEnPanne, fausseBase } from './fausseBase'

/**
 * Le quota et la reconnaissance des doublons étaient justes pour des envois
 * espacés, et n'arrêtaient rien pour des envois simultanés : chacun comptait
 * avant que les autres n'aient écrit. Un robot écrivait deux cents demandes
 * d'un coup, et un double clic en laissait deux.
 */
function demande(message = 'Cent chaises pour samedi', ipHash: string | null = 'ip-a'): DemandeDevis {
  return {
    name: 'Client', phone: '+22890000000', branch: 'TBS Événementiel', requestType: 'Mariage', message, ipHash,
  }
}

const compter = (admissions: Admission[], etat: Admission['etat']) => admissions.filter(a => a.etat === etat).length

describe('admission d’une demande de devis', () => {
  it('n’admet pas plus que le quota, même en un seul paquet', async () => {
    const base = fausseBase()
    const admissions = await Promise.all(
      Array.from({ length: 200 }, (_, i) => admettreDevis(base.db, demande(`Demande ${i}`), 10)),
    )

    expect(compter(admissions, 'acceptee')).toBe(10)
    expect(compter(admissions, 'quota')).toBe(190)
    expect(base.lignes(schema.quoteRequests)).toHaveLength(10)
  })

  it('n’écrit qu’une fois une demande envoyée cinq fois ensemble', async () => {
    const base = fausseBase()
    const admissions = await Promise.all(Array.from({ length: 5 }, () => admettreDevis(base.db, demande(), 10)))

    expect(base.lignes(schema.quoteRequests)).toHaveLength(1)
    expect(compter(admissions, 'acceptee')).toBe(1)
    // Les quatre autres rendent la même demande : le visiteur ne voit pas d'erreur.
    expect(compter(admissions, 'doublon')).toBe(4)
    expect(new Set(admissions.map(a => 'id' in a && a.id)).size).toBe(1)
  })

  it('compte chaque adresse à part', async () => {
    const base = fausseBase()
    for (let i = 0; i < 3; i++) await admettreDevis(base.db, demande(`Demande ${i}`), 3)

    expect(await admettreDevis(base.db, demande('Une de trop'), 3)).toEqual({ etat: 'quota' })
    expect(await admettreDevis(base.db, demande('Un autre visiteur', 'ip-b'), 3)).toMatchObject({ etat: 'acceptee' })
  })

  it('lit et écrit sous le verrou', async () => {
    const base = fausseBase()
    await admettreDevis(base.db, demande(), 10)

    expect(base.journal.slice(0, 2).join()).toContain('pg_advisory_xact_lock')
    expect(base.journal.slice(2)).toEqual([
      'select quote_requests', 'select quote_requests', 'insert quote_requests',
    ])
  })

  it('écrit sans compter quand l’adresse est inconnue', async () => {
    const base = fausseBase()
    const admissions = await Promise.all(
      Array.from({ length: 12 }, () => admettreDevis(base.db, demande('Même message', null), 10)),
    )

    expect(compter(admissions, 'acceptee')).toBe(12)
  })

  it('laisse remonter une panne : le visiteur doit savoir que rien n’est écrit', async () => {
    await expect(admettreDevis(baseEnPanne(), demande(), 10)).rejects.toThrow('connexion perdue')
  })

  it('répond « quota » quand la base fait trop attendre le verrou', async () => {
    const disputee = {
      transaction: () => Promise.reject(Object.assign(new Error('Failed query'), { cause: { code: '55P03' } })),
    } as unknown as Database

    expect(await admettreDevis(disputee, demande(), 10)).toEqual({ etat: 'quota' })
  })
})
