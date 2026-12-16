/**
 * Garde d'admission de l'API : taille, origine et format des requêtes qui
 * écrivent — cf. `server/utils/apiGuard.ts` pour le pourquoi de chaque règle.
 *
 * Le corps est lu **ici**, octet par octet, et la lecture s'arrête au premier
 * octet de trop : un corps démesuré n'est jamais gardé en mémoire, qu'il
 * annonce sa longueur ou qu'il arrive en morceaux (`chunked`). Le tampon lu
 * est confié à h3 à l'emplacement que `readRawBody` consulte en premier ; les
 * gestionnaires le relisent donc sans rien savoir de ce middleware.
 *
 * Les réponses de `/api/admin/*` portent des noms, des téléphones et des
 * adresses : `no-store` interdit à tout cache — navigateur d'un poste
 * partagé, proxy d'entreprise — d'en garder une copie.
 */
import type { H3Event } from 'h3'
import {
  BROWSER_ENDPOINTS,
  declaredLength,
  isCrossOriginRequest,
  isJsonContentType,
  MAX_API_BODY_BYTES,
  WRITE_METHODS,
} from '../utils/apiGuard'

/** L'emplacement que `readRawBody` de h3 lit avant de toucher au flux. */
const RAW_BODY = Symbol.for('h3RawBody')

type RequestWithBody = H3Event['node']['req'] & { [RAW_BODY]?: Promise<Buffer>, rawBody?: unknown }

function tooLarge(): Error {
  return createError({ statusCode: 413, message: 'Requête trop volumineuse' })
}

/** Lit le corps sans jamais dépasser `max` octets en mémoire. */
async function readBounded(event: H3Event, max: number): Promise<void> {
  const req = event.node.req as RequestWithBody

  const length = declaredLength(req.headers['content-length'])
  if (Number.isNaN(length)) throw createError({ statusCode: 400, message: 'Longueur invalide' })
  if (length !== null && length > max) throw tooLarge()

  // Corps déjà fourni par la plate-forme, ou déjà lu : rien à faire.
  if ((event as { _requestBody?: unknown })._requestBody || req[RAW_BODY] || req.rawBody) return
  if (req.readableEnded) return

  const chunked = /\bchunked\b/i.test(String(req.headers['transfer-encoding'] ?? ''))
  if (!length && !chunked) return

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0

    const onData = (chunk: Buffer) => {
      size += chunk.length
      if (size > max) {
        req.off('data', onData)
        // On cesse d'écouter, et la connexion sera close avec la réponse :
        // inutile de laisser le reste arriver sur une connexion réutilisée.
        req.pause()
        if (!event.node.res.headersSent) event.node.res.setHeader('connection', 'close')
        reject(tooLarge())
        return
      }
      chunks.push(chunk)
    }

    req.on('data', onData)
    req.once('end', () => resolve(Buffer.concat(chunks)))
    req.once('error', reject)
  })

  req[RAW_BODY] = Promise.resolve(buffer)
}

export default defineEventHandler(async (event) => {
  const path = event.path.split('?')[0] ?? ''
  if (!path.startsWith('/api/')) return

  if (path.startsWith('/api/admin/')) {
    setResponseHeader(event, 'cache-control', 'no-store')
  }

  if (!WRITE_METHODS.has(event.method)) return

  if (BROWSER_ENDPOINTS.has(path)) {
    await readBounded(event, MAX_API_BODY_BYTES)
    return
  }

  const host = getRequestHost(event, { xForwardedHost: false })
  const crossOrigin = isCrossOriginRequest({
    secFetchSite: getRequestHeader(event, 'sec-fetch-site'),
    origin: getRequestHeader(event, 'origin'),
  }, host)

  if (crossOrigin) {
    throw createError({ statusCode: 403, message: 'Origine refusée' })
  }

  const length = declaredLength(getRequestHeader(event, 'content-length'))
  const chunked = /\bchunked\b/i.test(getRequestHeader(event, 'transfer-encoding') ?? '')
  const hasBody = chunked || (length !== null && length !== 0)

  if (hasBody && !isJsonContentType(getRequestHeader(event, 'content-type'))) {
    throw createError({ statusCode: 415, message: 'Format attendu : application/json' })
  }

  await readBounded(event, MAX_API_BODY_BYTES)
})
