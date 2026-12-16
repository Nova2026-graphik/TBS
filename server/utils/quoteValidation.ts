/**
 * Validation d'une demande de devis.
 *
 * Le schéma et les deux gardes anti-robots vivent ici plutôt que dans le
 * gestionnaire : ce sont les règles que le formulaire doit respecter, et elles
 * s'éprouvent seules — sans serveur, sans base, sans requête à fabriquer.
 * `server/api/quotes.post.ts` n'a plus qu'à les appliquer.
 */
import { z } from 'zod'
import { QUOTE_BRANCH_OPTIONS, QUOTE_REQUEST_TYPES } from '../../shared/utils/quoteOptions'

/**
 * Délai minimum entre l'affichage du formulaire et son envoi. Un humain ne
 * remplit pas neuf champs en deux secondes ; un robot, si.
 */
export const MIN_FILL_MS = 2000

/**
 * Message des champs obligatoires absents — ou reçus dans un autre type.
 *
 * Sans lui, Zod retombe sur son texte par défaut, en anglais (« Invalid
 * input: expected string, received undefined »), et `Contact/Form.vue`
 * l'affiche tel quel sous le champ. La validation côté client couvre les
 * quatre champs qu'elle connaît, mais pas `branch`, `requestType` ni
 * `details` : le cas est rare, pas impossible.
 *
 * Chaque contrainte garde par ailleurs son propre message — `error` ne vaut
 * que pour le contrôle de type, `.min()` et consorts restent prioritaires sur
 * le leur.
 */
const OBLIGATOIRE = { error: 'Champ obligatoire' }

/**
 * Caractères de contrôle — retours chariot et sauts de ligne compris —, sauts
 * de ligne Unicode et marques de forçage bidirectionnel.
 *
 * Les champs d'une ligne finissent dans l'objet d'un courriel, dans le
 * journal du serveur et dans l'écran de suivi. Un `\r\n` y ouvrait la porte à
 * l'injection d'en-têtes ou de fausses lignes de journal ; un forçage
 * bidirectionnel (U+202E) retourne l'affichage d'un texte pour en déguiser le
 * sens. Rien de tout cela n'a sa place dans un nom ou un numéro.
 */
// eslint-disable-next-line no-control-regex -- les caractères de contrôle sont précisément ce qu'on cherche
const CONTROLE_LIGNE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/

/** Le même, en laissant passer tabulations et sauts de ligne : pour le message. */
// eslint-disable-next-line no-control-regex -- idem, tabulations et sauts de ligne exceptés
const CONTROLE_TEXTE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/

const SANS_CONTROLE = 'Caractères non autorisés'

/**
 * Un lien dans un nom. Personne ne s'appelle `https://…` ni `www.…` : c'est la
 * signature du robot qui se sert d'un formulaire pour faire écrire un lien
 * par un domaine qui a bonne réputation.
 */
const LIEN = /(?:[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\bhttps?:|[\w-]+\.[a-z]{2,}\/)/i

export const quoteSchema = z.object({
  name: z
    .string(OBLIGATOIRE)
    .trim()
    .min(2, 'Nom trop court')
    .max(160, 'Nom trop long')
    .refine(v => !CONTROLE_LIGNE.test(v), SANS_CONTROLE)
    .refine(v => !LIEN.test(v), 'Le nom ne peut pas contenir de lien'),
  phone: z
    .string(OBLIGATOIRE)
    .trim()
    .min(6, 'Numéro invalide')
    .max(40, 'Numéro trop long')
    // Espaces ordinaires et insécables (copier-coller d'un numéro mis en
    // forme), mais pas `\s` : il laissait passer retours chariot et sauts de
    // ligne, U+2028 compris.
    .regex(/^[\d +().\u00A0\u202F-]+$/, 'Numéro invalide'),
  email: z
    .string()
    .trim()
    .email('E-mail invalide')
    .max(200, 'E-mail trop long')
    .optional()
    .or(z.literal('')),
  /** Listes fermées, partagées avec le formulaire — cf. `quoteOptions.ts`. */
  branch: z.string(OBLIGATOIRE).trim().pipe(z.enum(QUOTE_BRANCH_OPTIONS, { error: 'Branche inconnue' })),
  requestType: z
    .string(OBLIGATOIRE)
    .trim()
    .pipe(z.enum(QUOTE_REQUEST_TYPES, { error: 'Type de demande inconnu' })),
  eventDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide')
    .optional()
    .or(z.literal('')),
  guestCount: z.coerce
    .number({ error: 'Nombre invalide' })
    .int('Nombre entier attendu')
    .min(0, 'Nombre invalide')
    .max(100_000, 'Nombre trop grand')
    .optional(),
  location: z
    .string()
    .trim()
    .max(200, 'Lieu trop long')
    .refine(v => !CONTROLE_LIGNE.test(v), SANS_CONTROLE)
    .optional()
    .or(z.literal('')),
  message: z
    .string(OBLIGATOIRE)
    .trim()
    .min(5, 'Précisez votre besoin')
    .max(4000, 'Message trop long')
    .refine(v => !CONTROLE_TEXTE.test(v), SANS_CONTROLE),
  /**
   * Champs propres à la branche — domaine, quantités, objet de mission,
   * culture… — sous forme « libellé : valeur ». Ils sont repliés en tête du
   * message à l'enregistrement : la base et la notification ne changent pas,
   * et l'équipe lit tout au même endroit. Bornés en nombre et en longueur.
   */
  details: z
    .record(
      z.string().trim().min(1, 'Libellé vide').max(60, 'Libellé trop long')
        .refine(v => !CONTROLE_LIGNE.test(v), SANS_CONTROLE),
      z.string().trim().max(200, 'Valeur trop longue')
        .refine(v => !CONTROLE_LIGNE.test(v), SANS_CONTROLE),
    )
    .refine(d => Object.keys(d).length <= 10, 'Trop de détails')
    .optional(),
  /**
   * Champ piège : invisible pour l'utilisateur, attirant pour les robots.
   * Accepté tel quel — c'est `looksAutomated` qui rejette, en silence. Une
   * contrainte de schéma (`max(0)`) renverrait une 422 nommant `company` dans
   * le corps de la réponse, ce qui désignerait le piège à l'attaquant. Le
   * plafond reste large mais fini : le champ ne sert pas de soute.
   */
  company: z.string().max(200).optional(),
  /** Millisecondes écoulées entre l'affichage et l'envoi du formulaire. */
  elapsedMs: z.coerce.number().min(0).optional(),
})

export type QuotePayload = z.infer<typeof quoteSchema>

/** Piège rempli, ou formulaire envoyé trop vite. */
export function looksAutomated(payload: Pick<QuotePayload, 'company' | 'elapsedMs'>): boolean {
  if (payload.company) return true
  return payload.elapsedMs !== undefined && payload.elapsedMs < MIN_FILL_MS
}

/**
 * Erreurs Zod au format compact `{ champ: message }` qu'attend le formulaire.
 */
export function formatIssues(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map(i => [i.path.join('.'), i.message]))
}
