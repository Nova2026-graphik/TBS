/**
 * Les deux listes fermées du formulaire de devis : la branche et le type de
 * demande.
 *
 * Elles vivaient dans `Contact/Form.vue` seulement, et le serveur acceptait
 * n'importe quelle chaîne de 120 caractères à leur place. Or ces deux valeurs
 * partent dans l'objet du courriel de l'équipe et dans l'accusé de réception
 * envoyé à l'adresse saisie : un texte libre à cet endroit, c'est un message
 * que TBS écrit à un inconnu, depuis son propre domaine, sous la dictée de
 * n'importe qui. Partagées ici, elles sont proposées par le formulaire **et**
 * exigées par `server/utils/quoteValidation.ts`.
 *
 * Les valeurs sont françaises dans les deux langues du site : c'est la valeur
 * enregistrée, et l'équipe lit un seul jeu d'intitulés.
 */
export const QUOTE_BRANCH_OPTIONS = [
  'TBS Équipements — fourniture de matériels & équipements',
  'TBS Événementiel — location de matériel de réception',
  'TBS Études & Conseils — études & prestations intellectuelles',
  'TBS Agro Business — agriculture & agro-industrie',
  'Plusieurs branches',
] as const

export const QUOTE_REQUEST_TYPES = [
  'Mariage',
  'Cérémonie / baptême',
  'Réception privée',
  'Événement d\'entreprise',
  'Fourniture / marché public',
  'Autre',
] as const

export type QuoteBranchOption = (typeof QUOTE_BRANCH_OPTIONS)[number]
export type QuoteRequestType = (typeof QUOTE_REQUEST_TYPES)[number]
