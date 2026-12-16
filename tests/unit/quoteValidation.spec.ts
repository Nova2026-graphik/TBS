import { describe, expect, it } from 'vitest'
import {
  formatIssues,
  looksAutomated,
  MIN_FILL_MS,
  quoteSchema,
} from '../../server/utils/quoteValidation'

/** Demande minimale valide : les cinq champs que le formulaire impose. */
function demande(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Akouvi Adjovi',
    phone: '+228 90 10 85 10',
    branch: 'TBS Événementiel — location de matériel de réception',
    requestType: 'Mariage',
    message: 'Dressage de 200 couverts, nappage et sonorisation.',
    ...overrides,
  }
}

describe('schéma de la demande de devis', () => {
  it('accepte une demande minimale', () => {
    const parsed = quoteSchema.safeParse(demande())
    expect(parsed.success).toBe(true)
  })

  it('rejette un nom d’une seule lettre', () => {
    const parsed = quoteSchema.safeParse(demande({ name: 'A' }))
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(formatIssues(parsed.error).name).toBe('Nom trop court')
  })

  it('rejette un numéro contenant des lettres', () => {
    const parsed = quoteSchema.safeParse(demande({ phone: 'appelez-moi' }))
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(formatIssues(parsed.error).phone).toBe('Numéro invalide')
  })

  it('accepte les formes locales du numéro togolais', () => {
    for (const phone of ['+228 90 10 85 10', '90108510', '(+228) 97-80-08-80', '228 90.10.85.10']) {
      expect(quoteSchema.safeParse(demande({ phone })).success).toBe(true)
    }
  })

  it('accepte une adresse e-mail absente ou vide, refuse une adresse fautive', () => {
    expect(quoteSchema.safeParse(demande()).success).toBe(true)
    expect(quoteSchema.safeParse(demande({ email: '' })).success).toBe(true)
    expect(quoteSchema.safeParse(demande({ email: 'akouvi@' })).success).toBe(false)
  })

  it('exige un besoin décrit, pas un accusé de réception', () => {
    const parsed = quoteSchema.safeParse(demande({ message: 'ok' }))
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(formatIssues(parsed.error).message).toBe('Précisez votre besoin')
  })

  it('convertit le nombre d’invités envoyé sous forme de chaîne', () => {
    const parsed = quoteSchema.safeParse(demande({ guestCount: '350' }))
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.guestCount).toBe(350)
  })

  it('refuse une date d’événement mal formée', () => {
    expect(quoteSchema.safeParse(demande({ eventDate: '2026-07-04' })).success).toBe(true)
    expect(quoteSchema.safeParse(demande({ eventDate: '04/07/2026' })).success).toBe(false)
  })

  it('coupe les espaces autour des valeurs', () => {
    const parsed = quoteSchema.safeParse(demande({ name: '  Akouvi Adjovi  ' }))
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data.name).toBe('Akouvi Adjovi')
  })

  it('borne la taille du message', () => {
    expect(quoteSchema.safeParse(demande({ message: 'a'.repeat(4001) })).success).toBe(false)
  })

  /**
   * Le piège doit passer la validation : c'est `looksAutomated` qui rejette,
   * en silence. Une erreur nommant `company` désignerait le piège au robot.
   */
  it('laisse passer le champ piège au stade du schéma', () => {
    const parsed = quoteSchema.safeParse(demande({ company: 'ACME Corp' }))
    expect(parsed.success).toBe(true)
  })

  it('ne nomme jamais le piège dans les erreurs renvoyées', () => {
    const parsed = quoteSchema.safeParse(demande({ name: 'A', company: 'ACME Corp' }))
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(Object.keys(formatIssues(parsed.error))).not.toContain('company')
  })
})

describe('détection des envois automatisés', () => {
  it('rejette un envoi qui a rempli le champ piège', () => {
    expect(looksAutomated({ company: 'ACME Corp', elapsedMs: 30_000 })).toBe(true)
  })

  it('rejette un envoi plus rapide que le délai minimum', () => {
    expect(looksAutomated({ company: '', elapsedMs: MIN_FILL_MS - 1 })).toBe(true)
  })

  it('accepte un envoi à la limite exacte du délai', () => {
    expect(looksAutomated({ company: '', elapsedMs: MIN_FILL_MS })).toBe(false)
  })

  it('accepte un envoi sans mesure de durée', () => {
    // Le client peut ne rien envoyer : l'absence de mesure ne condamne pas.
    expect(looksAutomated({ company: undefined, elapsedMs: undefined })).toBe(false)
  })
})

describe('demande de devis : champs fermés et texte libre (audit du 16 décembre 2026)', () => {
  it('n’accepte que les branches et types proposés par le formulaire', () => {
    expect(quoteSchema.safeParse(demande({ branch: 'Gagnez un iPhone : https://evil.example' })).success).toBe(false)
    expect(quoteSchema.safeParse(demande({ requestType: 'Autre chose' })).success).toBe(false)
    const parsed = quoteSchema.safeParse(demande({ branch: 'nimporte' }))
    if (!parsed.success) expect(formatIssues(parsed.error).branch).toBe('Branche inconnue')
  })

  it('refuse un lien dans le nom — il serait recopié dans le courriel de l’équipe', () => {
    for (const name of ['Visitez https://evil.example', 'www.evil.example', 'evil.example/promo']) {
      expect(quoteSchema.safeParse(demande({ name })).success).toBe(false)
    }
  })

  it('refuse les sauts de ligne et caractères de contrôle dans les champs d’une ligne', () => {
    expect(quoteSchema.safeParse(demande({ name: 'Akouvi\r\nBcc: tous@exemple.tg' })).success).toBe(false)
    expect(quoteSchema.safeParse(demande({ location: 'Lomé\u0000' })).success).toBe(false)
  })

  it('garde les sauts de ligne dans le message, pas les autres contrôles', () => {
    expect(quoteSchema.safeParse(demande({ message: 'Ligne une,\nligne deux, et plus encore.' })).success).toBe(true)
    expect(quoteSchema.safeParse(demande({ message: 'Message assez long\u0007 avec une cloche.' })).success).toBe(false)
  })
})
