import { beforeEach, describe, expect, it } from 'vitest'
import {
  ALERT_WINDOW_MS,
  buildErrorReport,
  createAlertWindow,
  createBudget,
  formatAlertBody,
  formatLogLine,
  isReportable,
  resetAlertWindow,
  shouldAlert,
} from '../../server/utils/errorReporter'

beforeEach(() => {
  resetAlertWindow()
})

describe('ce qui mérite une alerte', () => {
  it('ignore les erreurs du client', () => {
    for (const code of [400, 401, 404, 422, 429, 499]) {
      expect(isReportable(code), `${code} devrait être ignoré`).toBe(false)
    }
  })

  it('alerte sur les erreurs du serveur', () => {
    for (const code of [500, 502, 503]) {
      expect(isReportable(code), `${code} devrait alerter`).toBe(true)
    }
  })

  it('alerte quand le code est inconnu — une erreur non typée est une panne', () => {
    expect(isReportable(undefined)).toBe(true)
  })
})

describe('aucune donnée personnelle ne sort', () => {
  const erreur = Object.assign(new Error('insert into quote_requests failed'), {
    statusCode: 500,
  })

  const rapport = buildErrorReport(
    erreur,
    {
      method: 'POST',
      path: '/api/quotes?nom=Kodjo+Adjovi&tel=%2B22890112233',
      statusCode: 500,
    },
    new Date('2026-09-06T21:30:00Z'),
  )

  it('retire la chaîne de requête du chemin', () => {
    expect(rapport.path).toBe('/api/quotes')
  })

  it('ne laisse fuiter ni nom ni numéro, ni dans le rapport ni dans l’alerte', () => {
    const corps = formatAlertBody(rapport, 'https://www.tbs-distribution.tg')
    const tout = JSON.stringify(rapport) + corps

    for (const fuite of ['Kodjo', 'Adjovi', '22890112233', 'nom=', 'tel=']) {
      expect(tout, `« ${fuite} » ne doit pas apparaître`).not.toContain(fuite)
    }
  })

  it('tronque la pile', () => {
    expect((rapport.stack ?? '').split('\n').length).toBeLessThanOrEqual(8)
  })

  it('écrit une ligne de journal exploitable', () => {
    expect(formatLogLine(rapport)).toBe(
      '[erreur] 500 POST /api/quotes — insert into quote_requests failed',
    )
  })
})

describe('fenêtre anti-inondation', () => {
  const t0 = 1_000_000

  it('n’alerte qu’une fois par fenêtre pour une même signature', () => {
    expect(shouldAlert('sig', t0)).toBe(true)
    expect(shouldAlert('sig', t0 + 1_000)).toBe(false)
    expect(shouldAlert('sig', t0 + ALERT_WINDOW_MS - 1)).toBe(false)
    expect(shouldAlert('sig', t0 + ALERT_WINDOW_MS + 1)).toBe(true)
  })

  it('traite deux pannes distinctes indépendamment', () => {
    expect(shouldAlert('une', t0)).toBe(true)
    expect(shouldAlert('autre', t0)).toBe(true)
  })

  it('regroupe par code, méthode, chemin et message', () => {
    const base = { method: 'GET', path: '/api/faq', statusCode: 500 }
    const a = buildErrorReport(new Error('timeout'), base)
    const b = buildErrorReport(new Error('timeout'), { ...base, path: '/api/faq?x=1' })
    const c = buildErrorReport(new Error('autre panne'), base)

    expect(a.signature).toBe(b.signature)
    expect(a.signature).not.toBe(c.signature)
  })
})

describe('fenêtre d’alertes bornée (audit du 16 décembre 2026)', () => {
  it('ne grandit pas au-delà de sa capacité, quoi qu’on envoie', () => {
    const fenetre = createAlertWindow(100)
    const t0 = 1_000_000
    for (let i = 0; i < 10_000; i++) fenetre.shouldAlert(`signature-${i}`, t0 + i)
    expect(fenetre.size()).toBe(100)
  })

  it('reste rapide sous l’inondation — l’ancienne purge était quadratique', () => {
    const fenetre = createAlertWindow()
    const debut = performance.now()
    for (let i = 0; i < 50_000; i++) fenetre.shouldAlert(`s-${i}`, 1_000_000 + i)
    expect(performance.now() - debut).toBeLessThan(1000)
  })

  it('refait de la place une fois la fenêtre écoulée', () => {
    const fenetre = createAlertWindow(2)
    expect(fenetre.shouldAlert('a', 0)).toBe(true)
    expect(fenetre.shouldAlert('b', 0)).toBe(true)
    expect(fenetre.shouldAlert('c', 1)).toBe(false)
    expect(fenetre.shouldAlert('c', ALERT_WINDOW_MS + 1)).toBe(true)
  })

  it('plafonne les courriels d’alerte sur une fenêtre glissante', () => {
    const budget = createBudget(3, 1000)
    expect([budget.take(0), budget.take(1), budget.take(2), budget.take(3)]).toEqual([true, true, true, false])
    expect(budget.take(1000)).toBe(true)
  })
})
