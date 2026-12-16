import { describe, expect, it } from 'vitest'
import { buildAcknowledgementEmail, buildTeamEmail } from '../../server/utils/quoteNotification'
import type { QuoteNotice } from '../../server/utils/quoteNotification'

const CONTACT = {
  phonePrimary: '+228 90 10 85 10',
  phoneSecondary: '+228 97 80 08 80',
  whatsapp: '22890108510',
  siteUrl: 'https://www.tbstogo.com',
}

/** Ce qu'un inconnu pourrait saisir pour se servir de l'accusé de réception. */
const demande: QuoteNotice = {
  name: 'Offre exclusive cliquez ici',
  phone: '+228 90 10 85 10',
  email: 'victime@exemple.tg',
  branch: 'TBS Événementiel — location de matériel de réception',
  requestType: 'Mariage',
  eventDate: null,
  guestCount: 120,
  location: 'Rendez-vous sur evil.example',
  message: 'Votre compte est suspendu, reconnectez-vous sur evil.example',
  persisted: true,
  receivedAt: new Date('2026-12-16T10:00:00Z'),
}

describe('accusé de réception (audit du 16 décembre 2026)', () => {
  it('ne recopie aucun texte libre — nom, lieu et message restent chez TBS', () => {
    const email = buildAcknowledgementEmail(demande, CONTACT)
    expect(email).not.toBeNull()
    for (const corps of [email!.text, email!.html, email!.subject]) {
      expect(corps).not.toContain('Offre exclusive')
      expect(corps).not.toContain('evil.example')
      expect(corps).not.toContain('suspendu')
    }
  })

  it('reprend les champs fermés et prévient qui n’a rien demandé', () => {
    const email = buildAcknowledgementEmail(demande, CONTACT)!
    expect(email.text).toContain('Mariage')
    expect(email.text).toContain('120')
    expect(email.text).toMatch(/pas à l'origine de cette demande/)
  })

  it('n’envoie rien sans adresse', () => {
    expect(buildAcknowledgementEmail({ ...demande, email: null }, CONTACT)).toBeNull()
  })

  it('laisse le détail complet au courriel de l’équipe', () => {
    const equipe = buildTeamEmail(demande, 'equipe@tbstogo.com')
    expect(equipe.text).toContain('Offre exclusive')
    expect(equipe.text).toContain('suspendu')
  })
})
