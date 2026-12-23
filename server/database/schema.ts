/**
 * Schéma PostgreSQL — Drizzle ORM.
 *
 * Deux familles de tables :
 *  1. Contenu éditorial (branches, catégories, prestations, galerie, FAQ…)
 *     — alimenté par le seed, modifiable ensuite depuis un back-office.
 *  2. Données transactionnelles (demandes de devis) — écrites par le site.
 */
import { relations, sql } from 'drizzle-orm'
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

/* ── Énumérations ─────────────────────────────────────────────────────────── */

export const branchSlugEnum = pgEnum('branch_slug', [
  'equipements',
  'events',
  'etudes',
  'agro',
])

export const galleryCategoryEnum = pgEnum('gallery_category', [
  'mariage',
  'ceremonie',
  'corporate',
  'decor',
  'fourniture',
])

export const quoteStatusEnum = pgEnum('quote_status', [
  'nouveau',
  'en_cours',
  'devis_envoye',
  'gagne',
  'perdu',
  'spam',
])

/* ── Contenu éditorial ────────────────────────────────────────────────────── */

/** Les quatre branches d'activité. */
export const branches = pgTable('branches', {
  id: serial('id').primaryKey(),
  slug: branchSlugEnum('slug').notNull().unique(),
  position: integer('position').notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  tagline: varchar('tagline', { length: 200 }).notNull(),
  description: text('description').notNull(),
  color: varchar('color', { length: 9 }).notNull(),
  image: varchar('image', { length: 300 }).notNull(),
  imageAlt: varchar('image_alt', { length: 300 }).notNull(),
  tags: jsonb('tags').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  isPublished: boolean('is_published').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Catégories du parc locatif TBS Événementiel (mobilier, nappage…). */
export const rentalCategories = pgTable(
  'rental_categories',
  {
    id: serial('id').primaryKey(),
    slug: varchar('slug', { length: 80 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    refCount: integer('ref_count').notNull().default(0),
    image: varchar('image', { length: 300 }).notNull(),
    imageAlt: varchar('image_alt', { length: 300 }).notNull(),
    position: integer('position').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
  },
  t => [uniqueIndex('rental_categories_slug_idx').on(t.slug)],
)

/** Blocs de prestation affichés sur /services, rattachés à une branche. */
export const serviceBlocks = pgTable(
  'service_blocks',
  {
    id: serial('id').primaryKey(),
    branchSlug: branchSlugEnum('branch_slug').notNull(),
    /** Domaine décrit par le bloc, nullable pour les lignes antérieures. */
    domainSlug: varchar('domain_slug', { length: 60 }),
    eyebrow: varchar('eyebrow', { length: 120 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    image: varchar('image', { length: 300 }).notNull(),
    imageAlt: varchar('image_alt', { length: 300 }).notNull(),
    position: integer('position').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
  },
  t => [index('service_blocks_branch_idx').on(t.branchSlug, t.position)],
)

/** Domaines d'intervention listés en page d'accueil. */
export const domains = pgTable('domains', {
  id: serial('id').primaryKey(),
  /**
   * Identifiant stable, indépendant de l'intitulé et de la langue : c'est lui
   * que porte l'URL `/galerie/<branche>/<domaine>` et qui relie une
   * réalisation à son domaine.
   */
  slug: varchar('slug', { length: 60 }).notNull(),
  branchSlug: branchSlugEnum('branch_slug').notNull(),
  title: varchar('title', { length: 200 }).notNull(),
  description: text('description').notNull(),
  /**
   * Paragraphe d'ouverture de la page domaine, et méta-description de la page.
   * `description` tient en une ligne pour le panneau des secteurs.
   */
  intro: text('intro'),
  meta: varchar('meta', { length: 200 }),
  /**
   * Bannière et vignettes.
   *
   * Ces colonnes manquaient : le type `Domain` portait déjà `image` et
   * `imageAlt`, mais la table non — une installation avec base de données
   * servait donc des domaines sans visuel, en silence, alors que le repli
   * statique les affichait. La page domaine en a besoin pour exister.
   */
  image: varchar('image', { length: 300 }),
  imageAlt: varchar('image_alt', { length: 300 }),
  thumbnail: varchar('thumbnail', { length: 300 }),
  thumbnailHover: varchar('thumbnail_hover', { length: 300 }),
  families: jsonb('families').$type<string[]>().notNull().default([]),
  exampleNote: text('example_note'),
  medallion: boolean('medallion').notNull().default(false),
  position: integer('position').notNull().default(0),
})

/**
 * Références du catalogue, rattachées à un domaine.
 *
 * `domain_slug` n'est pas une clé étrangère vers `domains` : celle-ci n'a pas
 * de contrainte d'unicité sur `slug`, faute d'avoir pu la poser lors de la
 * migration 0002 sur une table déjà peuplée. Le rattachement est donc tenu par
 * le type `DomainSlug` côté application, comme pour `gallery_items`.
 *
 * Les caractéristiques sont un tableau de chaînes courtes, stocké en JSON :
 * elles ne se filtrent ni ne se trient, elles s'affichent.
 */
export const equipment = pgTable(
  'equipment',
  {
    id: serial('id').primaryKey(),
    domainSlug: varchar('domain_slug', { length: 60 }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    description: text('description').notNull(),
    specs: jsonb('specs').$type<string[]>().notNull().default([]),
    /** Famille de filtre, prise parmi les `families` du domaine. */
    family: varchar('family', { length: 120 }),
    /**
     * Nature du visuel — `cut`, `png`, `photo`, `med` ou `ghost`. Stockée en
     * `varchar` plutôt qu'en `pgEnum` : la liste s'allongera quand les photos
     * de l'issue #22 remplaceront les objets détourés, et une valeur nouvelle
     * ne doit pas demander une migration d'énumération.
     */
    kind: varchar('kind', { length: 20 }).notNull().default('ghost'),
    image: varchar('image', { length: 300 }),
    imageHover: varchar('image_hover', { length: 300 }),
    /** Le visuel montre un modèle équivalent, pas l'article livré. */
    nonContractual: boolean('non_contractual').notNull().default(false),
    source: varchar('source', { length: 300 }),
    position: integer('position').notNull().default(0),
  },
  t => [index('equipment_domain_idx').on(t.domainSlug, t.position)],
)

/** Réalisations affichées dans la galerie. */
export const galleryItems = pgTable(
  'gallery_items',
  {
    id: serial('id').primaryKey(),
    ref: varchar('ref', { length: 40 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    location: varchar('location', { length: 120 }),
    category: galleryCategoryEnum('category').notNull(),
    branchSlug: branchSlugEnum('branch_slug').notNull(),
    /**
     * Domaine précis, nullable : une vue d'ensemble relève d'une branche sans
     * appartenir à l'un de ses domaines plutôt qu'à l'autre.
     */
    domainSlug: varchar('domain_slug', { length: 60 }),
    image: varchar('image', { length: 300 }).notNull(),
    imageAlt: varchar('image_alt', { length: 300 }).notNull(),
    eventDate: timestamp('event_date', { withTimezone: false }),
    position: integer('position').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
  },
  t => [
    uniqueIndex('gallery_items_ref_idx').on(t.ref),
    index('gallery_items_domain_idx').on(t.domainSlug, t.position),
    index('gallery_items_category_idx').on(t.category, t.position),
  ],
)

/** Témoignages clients. */
export const testimonials = pgTable('testimonials', {
  id: serial('id').primaryKey(),
  quote: text('quote').notNull(),
  author: varchar('author', { length: 120 }).notNull(),
  context: varchar('context', { length: 160 }).notNull(),
  position: integer('position').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
})

/** Questions fréquentes — également exposées en JSON-LD FAQPage. */
export const faqItems = pgTable(
  'faq_items',
  {
    id: serial('id').primaryKey(),
    ref: varchar('ref', { length: 40 }).notNull(),
    /**
     * Branche de la question. Le libellé de groupe seul ne permettait ni de
     * compter les questions par branche, ni de les filtrer. Nullable pour la
     * migration : les lignes existantes sont rattachées au moment du seed.
     */
    branchSlug: branchSlugEnum('branch_slug'),
    groupLabel: varchar('group_label', { length: 160 }).notNull(),
    question: text('question').notNull(),
    answer: text('answer').notNull(),
    position: integer('position').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
  },
  t => [uniqueIndex('faq_items_ref_idx').on(t.ref)],
)

/* ── Transactionnel ───────────────────────────────────────────────────────── */

/** Demandes de devis soumises depuis /contact. */
export const quoteRequests = pgTable(
  'quote_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 160 }).notNull(),
    phone: varchar('phone', { length: 40 }).notNull(),
    email: varchar('email', { length: 200 }),
    branch: varchar('branch', { length: 120 }).notNull(),
    requestType: varchar('request_type', { length: 120 }).notNull(),
    eventDate: varchar('event_date', { length: 20 }),
    guestCount: integer('guest_count'),
    location: varchar('location', { length: 200 }),
    message: text('message').notNull(),
    status: quoteStatusEnum('status').notNull().default('nouveau'),
    /**
     * Note du commercial qui traite la demande — jamais montrée au client.
     * Anonymisée en même temps que le reste, passé le délai de conservation.
     */
    internalNote: text('internal_note'),
    /**
     * Pour la limitation de débit et la reconnaissance des doublons, rien
     * d'autre : effacée au bout de 24 heures — cf. `purgeQuoteFingerprints`.
     */
    ipHash: varchar('ip_hash', { length: 64 }),
    userAgent: varchar('user_agent', { length: 400 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    handledAt: timestamp('handled_at', { withTimezone: true }),
  },
  t => [
    index('quote_requests_created_idx').on(t.createdAt),
    index('quote_requests_status_idx').on(t.status),
    index('quote_requests_ip_idx').on(t.ipHash, t.createdAt),
  ],
)

/**
 * Tentatives d'ouverture de session sur l'espace de suivi.
 *
 * L'espace tient sur un mot de passe unique, sans second facteur : le
 * limiteur de débit est donc la seule barrière contre l'essai systématique.
 * Il comptait en mémoire, ce qui ne vaut rien en serverless — chaque instance
 * a la sienne, et un démarrage à froid la remet à zéro.
 *
 * Seuls les **échecs** sont écrits. Compter les réussites verrouillerait
 * l'accès à qui s'en sert normalement, ce qui est le plus sûr moyen de faire
 * désactiver la protection.
 *
 * Les lignes sont purgées après 24 h par la tâche planifiée : la fenêtre de
 * comptage ne remonte qu'à une heure, et conserver des empreintes d'adresses
 * au-delà de leur usage n'a pas de justification.
 */
export const adminAttempts = pgTable(
  'admin_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Empreinte tronquée de l'adresse — jamais l'adresse elle-même. */
    ipHash: varchar('ip_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [index('admin_attempts_ip_idx').on(t.ipHash, t.createdAt)],
)

/**
 * Sessions de l'espace de suivi fermées avant leur terme.
 *
 * Le jeton de session est sans état : il porte sa date d'expiration et sa
 * signature, rien d'autre. « Se déconnecter » effaçait le cookie du
 * navigateur, mais le jeton restait valable huit heures — vérifié le
 * 16 décembre 2026 : rejoué après la déconnexion, il ouvrait toujours la liste
 * des demandes. Un cookie copié avant la déconnexion survivait donc à celle-ci.
 *
 * La déconnexion inscrit ici l'**empreinte** du jeton, jamais le jeton
 * lui-même, jusqu'à son expiration ; la purge nocturne efface le reste.
 */
export const adminRevokedSessions = pgTable(
  'admin_revoked_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** SHA-256 du jeton révoqué. */
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    /** Expiration du jeton : au-delà, l'inscription n'a plus d'objet. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  t => [index('admin_revoked_sessions_expires_idx').on(t.expiresAt)],
)

/* ── Relations ────────────────────────────────────────────────────────────── */

export const branchesRelations = relations(branches, ({ many }) => ({
  serviceBlocks: many(serviceBlocks),
  domains: many(domains),
  galleryItems: many(galleryItems),
}))

export const serviceBlocksRelations = relations(serviceBlocks, ({ one }) => ({
  branch: one(branches, {
    fields: [serviceBlocks.branchSlug],
    references: [branches.slug],
  }),
}))

export const domainsRelations = relations(domains, ({ one }) => ({
  branch: one(branches, {
    fields: [domains.branchSlug],
    references: [branches.slug],
  }),
}))

export const galleryItemsRelations = relations(galleryItems, ({ one }) => ({
  branch: one(branches, {
    fields: [galleryItems.branchSlug],
    references: [branches.slug],
  }),
}))

/* ── Types inférés ────────────────────────────────────────────────────────── */

export type BranchRow = typeof branches.$inferSelect
export type GalleryItemRow = typeof galleryItems.$inferSelect
export type FaqItemRow = typeof faqItems.$inferSelect
export type QuoteRequestRow = typeof quoteRequests.$inferSelect
export type NewQuoteRequest = typeof quoteRequests.$inferInsert
