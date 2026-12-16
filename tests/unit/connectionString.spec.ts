import { describe, expect, it } from 'vitest'
import { modeTls, preparerUrlConnexion } from '../../server/database/connectionString'

/**
 * La chaîne que Neon propose par défaut porte `channel_binding=require`.
 * `postgres-js` relaie ce paramètre au serveur, qui refuse la connexion :
 * collée telle quelle, elle donnait un site qui n'enregistre rien.
 */
const NEON = 'postgresql://neondb_owner:mdp@ep-calme-123-pooler.eu-central-1.aws.neon.tech/neondb'

describe('preparerUrlConnexion', () => {
  it('retire channel_binding et garde sslmode', () => {
    const url = new URL(preparerUrlConnexion(`${NEON}?sslmode=require&channel_binding=require`))
    expect(url.searchParams.has('channel_binding')).toBe(false)
    expect(url.searchParams.get('sslmode')).toBe('require')
  })

  it('retire channel_binding quand il est seul', () => {
    expect(preparerUrlConnexion(`${NEON}?channel_binding=require`)).not.toContain('channel_binding')
  })

  it('garde l’hôte, la base et les identifiants', () => {
    const url = new URL(preparerUrlConnexion(`${NEON}?sslmode=require&channel_binding=require`))
    expect(url.hostname).toBe('ep-calme-123-pooler.eu-central-1.aws.neon.tech')
    expect(url.pathname).toBe('/neondb')
    expect(url.username).toBe('neondb_owner')
    expect(url.password).toBe('mdp')
  })

  /**
   * Une URL sans paramètre à retirer doit ressortir **à l'octet près** :
   * `URL` réencode certains caractères d'un mot de passe, et une connexion
   * qui marchait ne doit pas se mettre à échouer.
   */
  it.each([
    `${NEON}?sslmode=require`,
    'postgresql://postgres.ref:p%40ss%2Fw0rd@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
    'postgresql://postgres:postgres@localhost:5432/tbs',
  ])('rend %s inchangée', (url) => {
    expect(preparerUrlConnexion(url)).toBe(url)
  })

  it('laisse passer ce qui n’est pas une URL', () => {
    expect(preparerUrlConnexion('host=localhost dbname=tbs')).toBe('host=localhost dbname=tbs')
  })
})

describe('mode TLS (audit du 16 décembre 2026)', () => {
  const NEON = 'postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/neondb'

  it('vérifie le certificat quand l’URL le demande — jusqu’ici ignoré', () => {
    expect(modeTls(`${NEON}?sslmode=verify-full`, {})).toBe('verify-full')
    expect(modeTls(`${NEON}?sslmode=verify-ca`, {})).toBe('verify-full')
  })

  it('vérifie le certificat quand l’environnement le demande', () => {
    expect(modeTls(`${NEON}?sslmode=require`, { DATABASE_SSL: 'verify-full' })).toBe('verify-full')
  })

  it('chiffre sans vérifier par défaut, et ne descend jamais sous le chiffrement', () => {
    expect(modeTls(NEON, {})).toBe('require')
    expect(modeTls(`${NEON}?sslmode=disable`, {})).toBe('require')
  })

  it('se passe de TLS en local', () => {
    expect(modeTls('postgresql://postgres:postgres@localhost:5432/tbs', {})).toBe(false)
    expect(modeTls('postgresql://postgres:postgres@127.0.0.1/tbs', {})).toBe(false)
  })
})
