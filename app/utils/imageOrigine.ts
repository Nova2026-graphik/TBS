/**
 * Adresse de la photo d'origine derrière une adresse d'optimiseur, ou `null`
 * si ce n'en est pas une.
 *
 *   /_vercel/image?url=%2Fimages%2Fsalle.jpg&w=640&q=74   → /images/salle.jpg
 *   /_ipx/f_webp&q_74&s_640x427/images/salle.jpg          → /images/salle.jpg
 *
 * Seul `/images/` est rendu : une adresse d'optimiseur peut en porter
 * n'importe quelle autre en paramètre.
 */
export function imageOrigine(adresse: string): string | null {
  const { pathname, searchParams } = new URL(adresse, 'https://site.invalid')

  const origine = pathname === '/_vercel/image'
    ? searchParams.get('url')
    : pathname.match(/^\/_ipx\/[^/]+(\/.+)$/)?.[1]

  return origine?.startsWith('/images/') ? origine : null
}
