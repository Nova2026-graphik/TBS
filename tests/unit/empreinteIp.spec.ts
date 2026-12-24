import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { cleEmpreinte, empreinteIp } from '../../server/utils/empreinteIp'

/**
 * La politique de confidentialité annonce une empreinte « irréversible ». Un
 * SHA-256 nu ne l'est pas : il suffit d'essayer les quatre milliards
 * d'adresses IPv4.
 */
const URL_BASE = 'postgresql://tbs:mot-de-passe@base.example/tbs'
const cle = cleEmpreinte(['secret-du-cron', URL_BASE])

describe('empreinte d’une adresse', () => {
  it('ne se retrouve pas en hachant l’adresse', () => {
    const nue = createHash('sha256').update('203.0.113.7').digest('hex')
    expect(empreinteIp('203.0.113.7', cle)).not.toBe(nue)
  })

  it('est la même d’une instance à l’autre, et tient dans la colonne', () => {
    const ailleurs = cleEmpreinte(['secret-du-cron', URL_BASE])
    expect(empreinteIp('203.0.113.7', ailleurs)).toBe(empreinteIp('203.0.113.7', cle))
    expect(empreinteIp('203.0.113.7', cle)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('change avec chacun des secrets', () => {
    const empreintes = [
      ['secret-du-cron', URL_BASE],
      ['autre-secret', URL_BASE],
      ['secret-du-cron', 'postgresql://ailleurs'],
      [undefined, URL_BASE],
    ].map(secrets => empreinteIp('203.0.113.7', cleEmpreinte(secrets)))

    expect(new Set(empreintes).size).toBe(4)
  })

  it('reconnaît un abonné IPv6 à son préfixe, et sépare deux adresses IPv4', () => {
    expect(empreinteIp('2001:db8:1:2::1', cle)).toBe(empreinteIp('2001:db8:1:2:ffff::9', cle))
    expect(empreinteIp('203.0.113.7', cle)).not.toBe(empreinteIp('203.0.113.8', cle))
  })

  it('reste utilisable sans aucun secret, le temps du processus', () => {
    const sans = cleEmpreinte([undefined, ''])
    expect(sans).toHaveLength(32)
    expect(empreinteIp('203.0.113.7', sans)).toBe(empreinteIp('203.0.113.7', cleEmpreinte([])))
  })
})
