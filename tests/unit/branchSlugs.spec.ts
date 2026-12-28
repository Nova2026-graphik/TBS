import { describe, expect, it } from 'vitest'
import { ANCIENS_SLUGS, depuisUrl, versUrl } from '../../shared/utils/branchSlugs'

describe('noms publics des branches', () => {
  it('fait l’aller-retour', () => {
    for (const slug of ['equipements', 'events', 'etudes', 'agro'] as const) {
      expect(depuisUrl(versUrl(slug))).toBe(slug)
    }
  })

  it('ne reconnaît ni les anciens noms, ni l’inconnu, ni le vide', () => {
    for (const valeur of ['events', 'agro', 'nimporte', '', undefined, null, 3]) {
      expect(depuisUrl(valeur), String(valeur)).toBeNull()
    }
  })

  /**
   * La valeur vient de l'adresse. Rangées dans un objet, ces tables
   * répondaient aux noms hérités d'`Object.prototype` : `?branche=constructor`
   * passait pour une branche, cassait la page et déclenchait une redirection.
   */
  it('ne se laisse pas prendre aux noms hérités d’un objet', () => {
    for (const nom of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
      expect(depuisUrl(nom), nom).toBeNull()
      expect(ANCIENS_SLUGS.get(nom), nom).toBeUndefined()
    }
  })
})
