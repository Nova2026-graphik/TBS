import { describe, expect, it } from 'vitest'
import { declaredLength, isCrossOriginRequest, isJsonContentType } from '../../server/utils/apiGuard'

const HOTE = 'www.tbstogo.com'

describe('requêtes venues d’un autre site', () => {
  it('se fie d’abord à Sec-Fetch-Site, que la page ne peut pas forger', () => {
    expect(isCrossOriginRequest({ secFetchSite: 'same-origin' }, HOTE)).toBe(false)
    expect(isCrossOriginRequest({ secFetchSite: 'none' }, HOTE)).toBe(false)
    expect(isCrossOriginRequest({ secFetchSite: 'cross-site', origin: `https://${HOTE}` }, HOTE)).toBe(true)
    // Un sous-domaine n'est pas le site.
    expect(isCrossOriginRequest({ secFetchSite: 'same-site' }, HOTE)).toBe(true)
  })

  it('compare l’origine à l’hôte, à défaut', () => {
    expect(isCrossOriginRequest({ origin: `https://${HOTE}` }, HOTE)).toBe(false)
    expect(isCrossOriginRequest({ origin: 'https://evil.example' }, HOTE)).toBe(true)
    expect(isCrossOriginRequest({ origin: 'null' }, HOTE)).toBe(true)
    expect(isCrossOriginRequest({ origin: 'pas une url' }, HOTE)).toBe(true)
  })

  it('laisse passer un client sans navigateur (curl, supervision)', () => {
    expect(isCrossOriginRequest({}, HOTE)).toBe(false)
  })
})

describe('corps des requêtes', () => {
  it('n’accepte que du JSON — un formulaire HTML ne sait pas en poster', () => {
    expect(isJsonContentType('application/json')).toBe(true)
    expect(isJsonContentType('Application/JSON; charset=utf-8')).toBe(true)
    expect(isJsonContentType('application/x-www-form-urlencoded')).toBe(false)
    expect(isJsonContentType('text/plain')).toBe(false)
    expect(isJsonContentType('application/jsonp')).toBe(false)
    expect(isJsonContentType(undefined)).toBe(false)
  })

  it('lit la longueur annoncée, et repère une valeur fantaisiste', () => {
    expect(declaredLength(undefined)).toBeNull()
    expect(declaredLength('')).toBeNull()
    expect(declaredLength('1024')).toBe(1024)
    expect(declaredLength('-1')).toBeNaN()
    expect(declaredLength('1e9')).toBeNaN()
  })
})
