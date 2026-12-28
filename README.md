# TBS Distribution S.A.R.L — site vitrine

Site vitrine pour TBS Distribution (Agôè-Démakpoè, Lomé — Togo), réalisé en
**Nuxt 4 + TypeScript**, à partir de la maquette
`TBS Site 6 Pages - offline2.html`.

Les six pages de la maquette en font **soixante-huit** au pré-rendu :

| | Pages |
| --- | --- |
| Français — les six d'origine, les trois pages légales, l'index Conseils | 10 |
| Articles de la rubrique Conseils | 7 |
| Pages de domaine de la galerie (`/galerie/<branche>/<domaine>`) | 17 |
| Anglais sous `/en/` — six pages, les trois pages légales, l'index Conseils et ses sept articles, dix-sept domaines | 34 |

L'espace de suivi des devis, `/admin`, reste hors index et hors pré-rendu.

Quatre branches : **TBS Équipements**, **TBS Events**,
**TBS Études & Conseils**, **TBS Agro**.

> **État du projet — en production sur [www.tbstogo.com](https://www.tbstogo.com).**
> Base Neon, envoi Brevo, espace de suivi, purge nocturne et référencement
> sont en service et vérifiés.
>
> - **Dernier audit, 23 décembre 2026** :
>   [`docs/audit-2026-12-23.md`](docs/audit-2026-12-23.md) — sécurité et
>   performance : limites tenues face aux envois simultanés, données des pages
>   allégées, page interactive une seconde plus tôt, réseau instable.
> - Audit du 16 décembre 2026 :
>   [`docs/audit-2026-12-16.md`](docs/audit-2026-12-16.md) — test
>   d'intrusion : quatorze failles, chacune exploitée puis corrigée.
> - Audit du 20 octobre 2026 :
>   [`docs/audit-2026-10-20.md`](docs/audit-2026-10-20.md) — la production
>   mesurée : Lighthouse mobile et bureau sur six pages, parcours des 68 pages
>   et de leurs 663 liens et ressources, sécurité, DNS. Deux défauts de
>   chargement corrigés : la photo d'en-tête préchargée trop bas, et un saut
>   de page à 1 280 px à l'arrivée de la police.
> - Audit du 7 octobre 2026 :
>   [`docs/audit-2026-10-07.md`](docs/audit-2026-10-07.md) — audit complet
>   du site compilé : Lighthouse, parcours de tous les liens, tentatives
>   d'abus, journal du serveur.
> - Audit du 6 octobre 2026 :
>   [`docs/audit-2026-10-06.md`](docs/audit-2026-10-06.md) — mise en
>   service, vingt points de robustesse avec la décision prise pour chacun.
> - Audit initial, 2 octobre 2026 :
>   [`docs/audit-2026-10-02.md`](docs/audit-2026-10-02.md) — tous ses
>   correctifs de code sont appliqués.
>
> Vérifications : lint, types, 1 250 tests (1 147 unitaires, 103 parcours),
> build, audit, Lighthouse. Restent ouverts : les douze informations légales
> et les photos attendues de TBS ; hors code, rétablir GitHub Actions
> (compte GitHub bloqué pour facturation) — détail et plan d'action dans
> l'audit du 20 octobre.

---

## Démarrage

```bash
npm install
npm run dev
```

Le site tourne sur <http://localhost:3000> **sans base de données** : le
contenu éditorial est servi depuis `server/data/content.ts`. La base n'est
nécessaire que pour éditer le contenu sans redéployer et pour enregistrer les
demandes de devis.

---

## Base de données recommandée : PostgreSQL (Supabase) + Drizzle ORM

### Pourquoi ce choix

| Besoin du projet | Ce que PostgreSQL apporte |
| --- | --- |
| Contenu structuré et relationnel (branches → prestations → réalisations) | Clés étrangères, `enum` natifs, index composites |
| Demandes de devis à conserver et suivre | Écritures transactionnelles, `uuid`, horodatage avec fuseau |
| Édition du contenu sans redéploiement | Une table par bloc éditorial, éditable depuis le studio |
| Équipe non technique à Lomé | Supabase fournit un back-office web prêt à l'emploi |
| Budget maîtrisé | Offre gratuite suffisante pour un site vitrine |
| Sauvegardes et export | `pg_dump` standard, aucune dépendance propriétaire |

**Supabase** est l'hébergeur recommandé : PostgreSQL managé, offre gratuite,
interface d'administration en français, stockage de fichiers pour les photos
et authentification incluse si un back-office est ajouté plus tard. Neon ou un
PostgreSQL auto-hébergé conviennent aussi — le code ne dépend que du protocole
Postgres.

**Drizzle ORM** plutôt que Prisma : schéma déclaré en TypeScript (donc typé de
bout en bout, du `SELECT` jusqu'au composant Vue), aucune étape de génération
de client, et une empreinte compatible avec les environnements serverless
(Vercel, Netlify, Cloudflare) où le démarrage à froid compte.

### Mise en place

1. Créer un projet sur <https://supabase.com> (région Europe de l'Ouest ou
   `af-south-1` pour la latence depuis le Togo).
2. Copier la **connection string** du *Transaction pooler* (port `6543`) dans
   `.env` :

```bash
cp .env.example .env
# puis renseigner DATABASE_URL
```

3. Créer les tables et injecter le contenu :

```bash
npm run db:migrate
npm run db:seed
```

4. Vérifier : `GET /api/site-content` renvoie désormais `"source": "database"`
   au lieu de `"source": "static"`.

### Scripts disponibles

| Script | Rôle |
| --- | --- |
| `npm run db:generate` | Génère une migration SQL depuis les modifications du schéma |
| `npm run db:migrate` | Applique les migrations en attente — **le seul chemin autorisé en production** |
| `npm run db:push` | Synchronise le schéma sans migration — **développement uniquement** |
| `npm run db:seed` | Injecte le contenu éditorial de référence |
| `npm run db:studio` | Ouvre Drizzle Studio pour parcourir et éditer les données |

### Migrations

`server/database/migrations/` est versionné : le SQL appliqué à la base fait
partie du dépôt, au même titre que le schéma TypeScript dont il dérive.

Toute modification de `server/database/schema.ts` se termine par :

```bash
npm run db:generate        # écrit la migration + le snapshot dans meta/
git add server/database/migrations
```

**`db:push` ne doit jamais viser la production.** Il compare le schéma à la
base et applique la différence sans rien écrire nulle part : aucune trace de
ce qui a été appliqué ni quand, aucun retour en arrière possible, et un
renommage de colonne qu'il lit comme *suppression + création* — c'est-à-dire
la perte des demandes de `quote_requests`. En développement, sur une base
jetable, il reste le chemin le plus court ; ailleurs, non.

Au déploiement, `npm run db:migrate` s'exécute **avant** la mise en service du
nouveau build, depuis le pipeline et non depuis un poste :

```bash
DATABASE_URL=… npm run db:migrate && node .output/server/index.mjs
```

### Schéma

`server/database/schema.ts` définit huit tables et trois types énumérés
(`branch_slug`, `gallery_category`, `quote_status`) :

- **Contenu** — `branches`, `rental_categories`, `service_blocks`, `domains`,
  `gallery_items`, `testimonials`, `faq_items`. Chacune porte un `position`
  (ordre d'affichage) et un `is_published` (dépublication sans suppression).
- **Transactionnel** — `quote_requests` : les demandes de devis, avec statut
  (`nouveau`, `en_cours`, `devis_envoye`, `gagne`, `perdu`, `spam`), empreinte
  de l'adresse IP pour la limitation de débit — effacée au bout de 24 heures —
  et horodatage de traitement.

### Dégradation gracieuse

`server/utils/repository.ts` interroge la base ; si la connexion est absente,
si une requête échoue ou si une table est vide, il retombe sur
`server/data/content.ts`. **Une panne de base ne met pas le site hors ligne** —
elle le ramène à son état statique. Les demandes de devis reçues dans cet état
sont journalisées côté serveur pour ne pas être perdues.

---

## Notification des demandes de devis

Une demande enregistrée qui n'alerte personne ne vaut rien : le site promet une
réponse sous 24 h. À réception, `server/api/quotes.post.ts` envoie donc deux
messages — une alerte à l'équipe (`NUXT_NOTIFY_EMAIL`, plusieurs boîtes
séparées par une virgule : en production, `tbstogo228@gmail.com` et
`contact@tbstogo.com`) et un accusé de réception au demandeur s'il a laissé
une adresse.

### Mise en route

1. Ouvrir un compte chez **Resend** ou **Brevo** (l'offre gratuite suffit :
   quelques centaines de messages par mois).
2. Vérifier le domaine d'envoi (SPF + DKIM). Sans cela, les messages partent en
   indésirables — ou sont refusés.
3. Renseigner trois variables :

```
NUXT_MAIL_PROVIDER=brevo         # ou resend
NUXT_MAIL_API_KEY=xkeysib-…
NUXT_MAIL_FROM=TBS Distribution <devis@tbstogo.com>
```

Le prestataire se change par configuration, sans toucher au code : les deux
API sont appelées en HTTP depuis `server/utils/mailer.ts`, sans dépendance npm
ni port SMTP — le même code tourne derrière Node, Vercel ou Cloudflare.

### Garanties

- **L'envoi ne peut jamais faire échouer une demande.** Chaque message est
  plafonné à 8 secondes, les échecs sont journalisés, la réponse reste un
  succès. La réponse porte `notified: true|false` pour le dire honnêtement.
- **Sans clé d'API, rien ne casse** : l'envoi est désactivé, la demande reste
  enregistrée et journalisée, et un avertissement le signale dans le journal.
- **Aucune donnée technique interne dans les messages** : ni `ipHash` ni
  `userAgent`, qui servent l'anti-spam et pas le commercial qui rappelle.
- **L'alerte interne répond au client.** Son `Reply-To` est l'adresse du
  demandeur : répondre depuis la boîte de l'équipe écrit directement au client.
- Sans base de données, l'alerte porte un avertissement visible — elle est
  alors la seule trace de la demande.
- **Un envoi répété n'écrit rien deux fois.** Même IP, même téléphone, même
  message dans les dix minutes : la demande existante est rendue
  (`duplicate: true`), sans seconde ligne ni second e-mail. Le formulaire peut
  donc inviter à réessayer après un délai dépassé.
- **L'accusé de réception est plafonné** : 3 par adresse et 100 en tout par
  24 heures (`server/utils/quoteGuards.ts`). Il part vers une adresse saisie
  par le visiteur, depuis le domaine de TBS ; sans plafond, le formulaire
  servirait à écrire à n'importe qui, et épuiserait le quota d'envoi gratuit.
  L'alerte à l'équipe, elle, n'est jamais plafonnée.

Les gabarits vivent dans `server/utils/quoteNotification.ts` et n'importent
rien de Nitro : ils se rendent hors serveur, ce qui permet de les relire sans
démarrer quoi que ce soit.

### Conservation et anonymisation

La politique de confidentialité annonce une conservation de
`QUOTE_RETENTION_MONTHS` mois (24) « à compter du dernier échange ». Une tâche
planifiée rend cette phrase vraie : `server/tasks/quotes/anonymise.ts` tourne
chaque nuit à 3 h et écrase nom, téléphone, e-mail, lieu, description et
éléments techniques des demandes expirées. Branche, type de demande et dates
subsistent — des statistiques sans lien avec une personne.

La même tâche efface chaque nuit l'empreinte d'adresse IP des demandes de plus
de 24 heures : elle ne sert qu'à compter les envois d'une heure et à
reconnaître un doublon. Cette empreinte est calculée avec une clé
(`server/utils/empreinteIp.ts`) : un simple SHA-256 d'une adresse IPv4
s'inverse en moins de deux heures sur un ordinateur ordinaire.

Aucune migration n'est nécessaire : les colonnes `NOT NULL` reçoivent un
marqueur, qui sert aussi de garde d'idempotence.

Le planificateur vient du préréglage Node. **Sur une plate-forme sans cron
intégré** — serverless, edge — la tâche ne part pas toute seule : déclencher
`quotes:anonymise` depuis le cron de la plate-forme.

---

## Supervision

Trois questions, trois réponses distinctes. Aucune n'exige de compte pour que
le code fonctionne : tout est inerte tant que rien n'est configuré.

### Les erreurs ne sont plus silencieuses

`server/plugins/error-reporting.ts` capte toute erreur serveur non rattrapée,
en écrit une ligne greppable, et alerte par e-mail — via le prestataire déjà
configuré pour les devis, sans compte supplémentaire.

Deux règles :

- **rien de personnel ne sort.** Le corps de la requête n'est jamais lu, la
  chaîne de requête est retirée du chemin, les en-têtes ne sont pas joints. Une
  alerte sur `/api/quotes` ne republie pas la demande ;
- **on n'inonde pas.** Une même signature ne déclenche qu'une alerte par quart
  d'heure. Les 4xx sont ignorées : une validation refusée n'apprend rien sur la
  santé du service.

Sans `NUXT_NOTIFY_EMAIL` ni prestataire d'envoi, les erreurs restent
journalisées — c'est-à-dire l'état antérieur, mais structuré.

### Audience, sans bandeau de consentement

**Vercel Web Analytics est en place depuis le 17 novembre 2026.** Construit sur
Vercel, le site charge `/_vercel/insights/script.js` sans rien configurer : la
plateforme pose `VERCEL=1`, et `runtimeConfig.public.analytics.provider` en
déduit `vercel`. En local, en CI et dans les parcours Playwright, rien ne
s'allume.

- **Où lire les chiffres :** Vercel → projet `tbs-distribution` → onglet
  **Analytics** — visiteurs, pages vues, pages les plus vues, provenance, pays,
  appareils, navigateurs.
- **À faire une fois dans le tableau de bord :** Analytics → **Enable**. Tant
  que la mesure n'y est pas activée, le script répond 404 et rien n'est
  compté — sans erreur visible pour le visiteur.
- **Événements personnalisés** (tableau ci-dessous) : envoyés à Vercel, mais
  enregistrés par lui à partir de l'offre Pro seulement. Les pages vues, elles,
  sont comptées dans toutes les offres.
- **Speed Insights** est chargé avec (`/_vercel/speed-insights/script.js`) : la
  vitesse d'affichage réellement vécue par les visiteurs (LCP, CLS, INP), page
  par page, dans l'onglet **Speed Insights** du projet. Il était déjà activé
  côté Vercel le 17 novembre 2026, mais aucun script ne l'alimentait.

Script et collecte sont servis sous le domaine du site : rien à ouvrir dans la
CSP, et aucun sous-traitant de plus que l'hébergeur déjà déclaré. Sans cookie,
le visiteur n'est reconnu que par une empreinte de la requête, que Vercel
efface au bout de 24 heures : aucune bannière n'est requise.

`NUXT_PUBLIC_ANALYTICS_*` permet de choisir **Plausible** ou **Umami**
(auto-hébergeable) à la place ; la variable l'emporte toujours sur le défaut
Vercel. Tous deux fonctionnent aussi sans cookie. Leur origine alimente la CSP
(`script-src`, `connect-src`) — sans quoi le script serait bloqué et la page
resterait muette sans erreur visible. La politique de confidentialité s'ajuste
dans tous les cas : elle nomme le prestataire quand il y en a un, et affirme
l'absence de mesure sinon.

Six événements, définis dans `shared/utils/analytics.ts` :

| Événement | Ce qu'il révèle |
| --- | --- |
| `devis_ouvert` | Trafic qui atteint réellement le formulaire |
| `devis_commence` | Premier champ rempli |
| `devis_envoye` | Conversion |
| `whatsapp_clic` · `appel_clic` | Le canal réellement préféré |
| `branche_consultee` | La branche qui intéresse |

Le rapport `devis_commence` → `devis_envoye` dit si le formulaire décourage.
Les trois derniers événements sont captés par délégation sur le document : un
seul écouteur couvre tous les liens, présents et à venir.

### Disponibilité

`GET /api/health` vérifie la dépendance qui compte :

```bash
curl -sI https://<domaine>/api/health   # 200 si tout va, 503 si la base est injoignable
```

Surveiller `/` ne dirait rien d'utile : la page d'accueil est pré-rendue et
continuerait de s'afficher alors que toute demande de devis se perd. Brancher
UptimeRobot ou Better Stack sur `/api/health`, toutes les cinq minutes, alerte
par e-mail.

La réponse ne publie ni version, ni chemin, ni message d'erreur : l'adresse est
publique par nécessité.

---

## Espace de suivi des devis

`/admin` liste les demandes, permet d'en ouvrir une, de la rappeler, d'en
changer le statut et d'y attacher une note interne. Jusqu'ici, la seule façon
de lire une demande était `npm run db:studio` depuis un poste de
développement : inutilisable par un commercial.

### Accès

Un mot de passe partagé, pas de comptes : l'écran sert deux ou trois personnes,
et gérer des utilisateurs coûterait plus cher que le problème ne vaut.

```
NUXT_ADMIN_PASSWORD=…
```

**Vide, l'espace n'existe pas** : `/admin` comme `/api/admin/*` répondent 404,
page comprise. Un déploiement qui oublie la variable n'ouvre pas un accès libre
aux demandes de devis.

Ce qui protège l'accès :

| | |
| --- | --- |
| Session | Jeton HMAC-SHA256 sur la date d'expiration, cookie `HttpOnly`, `SameSite=Strict`, `Secure` hors développement, huit heures |
| Mot de passe | Jamais stocké côté navigateur ; comparaison à temps constant |
| Force brute | Dix tentatives par heure et par adresse |
| Indexation | `noindex, nofollow`, `Disallow: /admin`, hors sitemap, hors pré-rendu |
| Mot de passe faible | Avertissement au journal sous douze caractères, ou s'il commence par un mot évident |

Changer le mot de passe déconnecte tout le monde : la clé de signature en
dérive. C'est le comportement attendu.

### Ce que l'écran montre — et ne montre pas

`ip_hash` ne sort jamais : il sert la limitation de débit, pas le suivi
commercial. Le `user_agent` n'apparaît qu'au détail, où il aide à juger un
envoi automatisé.

La **note interne** n'est jamais montrée au client, et part avec le reste à
l'anonymisation — elle peut nommer des personnes.

`handled_at` se pose tout seul dès qu'une demande quitte « nouveau » : c'est la
date qui fait foi pour la conservation, et personne ne penserait à la
renseigner à la main.

### Migration

L'espace ajoute une colonne :

```bash
npm run db:migrate      # applique 0001_large_boom_boom.sql
```

---

## Architecture

```
app/
  assets/css/main.css      Charte « Bleu & Rouge » + design tokens (@theme Tailwind v4)
                           + base + utilitaires
  components/
    App/                   TopBar, Header, Footer, ContactDock
    Ui/                    Button, SectionHead, Tag, StatRow
    Ui/PageHero.vue        En-tête de page + planche-contact illustrée (`media`)
    Home/                  Hero, Branches, Categories, Domains, Inspirations, Testimonials
    Services/              Block, Offers
    Gallery/               Lightbox, Sectors
    Gallery/Hero.vue       En-tête propre à /galerie — planche animée, une
                           collection à la fois, la carte applique le filtre
    Faq/                   Accordion
    Contact/               Form
    Legal/                 Pages légales : blocs d'identification, marqueur
                           « à compléter », texte enrichi, bouton PDF,
                           avertissement de la version anglaise
    Admin/                 StatusBadge — espace de suivi des devis
    Shared/                ProcessSteps, CtaBanner
    content/               CalculateurMateriel — composant appelé depuis un article
  composables/
    useSiteContent.ts      Chargement dédupliqué du contenu + coordonnées
    useSiteData.ts         Blocs de présentation, assemblés depuis la langue active
    useSeo.ts              Meta par page, JSON-LD LocalBusiness / FAQPage / Breadcrumb
    useAnalytics.ts        Événements de parcours, sans cookie ni donnée personnelle
  pages/                   index, services, galerie, a-propos, contact, faq,
                           mentions-legales, conditions-de-location, confidentialite,
                           conseils/ (index + [slug]), admin/ (index + [id])
  plugins/reveal.ts        Directive v-reveal (IntersectionObserver partagé, SSR-safe)
  plugins/analytics.ts     Collecte des événements de parcours
  plugins/contenu.client.ts    Contenu demandé d'avance là où la page ne l'a pas
  plugins/textes.*.ts, reprise.*.ts, images-secours.client.ts
                           Fichiers perdus en route : voir « Réseau instable »
  utils/imageSizes.ts      Valeurs `sizes` pour <NuxtImg>
  utils/businessLocation.ts    Coordonnées de l'entrepôt — carte, marqueur, itinéraire
  utils/materielReception.ts   Barème du calculateur de matériel
i18n/locales/              fr.json et en.json — les deux fichiers se correspondent
content/conseils/          Les sept articles de la rubrique, en Markdown
server/
  api/                     site-content, references, branches, gallery, faq, health (GET)
                           · quotes (POST)
  api/admin/               Session et suivi des demandes — sous authentification
  api/__sitemap__/urls.get.ts  Les articles, pour qu'un ajout entre au sitemap sans build
  routes/conseils/rss.xml.get.ts   Flux RSS de la rubrique
  middleware/admin-gate.ts Barrière d'accès à /admin
  middleware/api-guard.ts  /api : écritures d'un autre site refusées, JSON exigé, corps plafonné
  plugins/error-reporting.ts   Alerte sur erreur serveur, sans donnée personnelle
  plugins/security-headers.ts  Pose les en-têtes sur chaque réponse
  tasks/quotes/anonymise.ts    Anonymisation planifiée des demandes échues
  utils/errorReporter.ts   Mise en forme et fenêtre anti-inondation
  data/content.ts          Contenu de référence — seed + repli
  data/content.en.ts       Sa traduction : seuls les champs lisibles
  database/                schema.ts, client.ts, seed.ts, migrations/
  utils/mailer.ts          Envoi e-mail — Resend ou Brevo, par API HTTP
  utils/quoteNotification.ts  Alerte équipe + accusé de réception
  utils/quoteValidation.ts    Validation partagée des demandes
  utils/quoteRetention.ts     Durée de conservation et anonymisation
  utils/quoteAdmission.ts  Quota, doublon et écriture d'une demande, d'un bloc
  utils/rateLimit.ts       Fenêtre glissante en base, repli mémoire
  utils/verrou.ts          Un seul à la fois par clé, toutes instances confondues
  utils/empreinteIp.ts     Empreinte à clé d'une adresse IP
  utils/contenuSite.ts     Contenu public, lu en base une fois toutes les dix minutes
  utils/apresReponse.ts    Travail qui se termine après la réponse, sur Vercel aussi
  utils/clientIp.ts        Adresse cliente — en-têtes de plate-forme vérifiés
  utils/adminSession.ts, requireAdmin.ts   Session signée de l'espace de suivi
  utils/adminRevocation.ts Jetons révoqués à la déconnexion
  utils/cspInline.ts       Empreintes CSP des scripts et styles en ligne
  utils/repository.ts      Accès base avec repli statique
  utils/securityHeaders.ts Politique CSP et en-têtes — source unique de vérité
modules/csp-empreintes.ts  Relève les empreintes CSP à chaque build
scripts/
  ci.mjs                   Rejoue localement le travail `qualite` de la CI
  csp-hashes.mjs           Affiche les empreintes CSP d'un build (diagnostic)
  generate-icons.mjs       Produit le jeu d'icônes depuis le logo
  trace-logo.mjs           Vectorise le logo (favicon.svg, mask-icon.svg)
  install-hooks.mjs        Installe le crochet de pré-envoi
  check-photos.mjs         Vérifie le cahier de tournage photo
  images-domaines.mjs, images-references.mjs   Prépare les visuels de la galerie
tests/
  unit/                    Vitest — validation, dépôt, limiteur, IP, admin, images,
                           couleurs de branche
  e2e/                     Playwright — devis, galerie, services, navigation mobile
shared/
  types.ts                 Types partagés client / serveur
  utils/legalData.ts       Identité légale — le seul fichier à compléter
  utils/siteData.ts        Contenu de présentation statique (process, formules, stats)
  utils/analytics.ts       Noms d'événements — une seule source
  utils/adminQuotes.ts, branchColors.ts    Libellés de statut et couleurs de branche
public/images/             34 photos de la maquette + le logo, et les
                           visuels de domaines et de références
docs/reportage-photo.md    Cahier de tournage — remplacer les images de banque
design/                    Maquette source + plaquettes commerciales (documentation)
```

---

## Contenu du dépôt

| Dossier | Rôle |
| --- | --- |
| `app/` | Interface Nuxt — pages, composants, styles, composables |
| `server/` | API Nitro, schéma et accès base, contenu de référence |
| `shared/` | Types et données partagés client / serveur |
| `i18n/locales/` | `fr.json` et `en.json` — voir [Version anglaise](#version-anglaise) |
| `content/conseils/` | Les sept articles de la rubrique Conseils, en Markdown |
| `content/en/conseils/` | Leur version anglaise — un fichier de même nom pour chacun |
| `tests/` | `unit/` (Vitest) et `e2e/` (Playwright) — voir [Qualité](#qualité) |
| `scripts/` | Outillage hors build — vérification locale, empreintes CSP, icônes, crochets |
| `docs/` | Notes de travail destinées à TBS — cahier de tournage photo, crédits d'images, captures, audit |
| `public/images/` | Les 34 photographies extraites de la maquette, le logo, et les visuels de domaines et de références |
| `design/` | Maquette d’origine et plaquettes commerciales TBS — voir [design/README.md](design/README.md) |

Le dossier `design/` documente la provenance : d’où viennent les couleurs, les
textes et les photos. Il n’est pas compilé par Nuxt.

---

## La charte de couleurs

Le site n'a qu'une palette : **« Bleu & Rouge »**, tirée du logotype — bleu
`#3376ba` et rouge `#d83934`, relevés au pixel sur `public/images/logo-tbs.png`.
Autour d'eux, la charte est bâtie dans la même famille : marine pour le texte et
les fonds sombres, blancs bleutés pour les fonds clairs, bleu clair pour la
branche Agro.

Le site en a porté deux. La charte historique « Sable & Or » (brun-olive, or,
pêche, crème), héritée du template, a été retirée en novembre 2026 à la
demande de TBS, avec le sélecteur qui permettait de passer de l'une à l'autre.
Avec eux sont partis le composable `useTheme`, le composant `UiThemeSwitch` et
le script en ligne d'`app/app.vue` qui posait le thème retenu avant le premier
rendu : il n'y a plus d'empreinte à relever pour lui dans la CSP.

### Comment ça marche

Le mécanisme tient dans `app/assets/css/main.css`, en deux étages, conservés
parce qu'ils ne coûtent rien :

1. les valeurs brutes vivent dans des variables `--tbs-*` posées sur `:root` ;
2. les jetons `@theme` de Tailwind ne portent aucune couleur, seulement une
   référence — `--color-gold: var(--tbs-accent)`.

Les noms de jetons datent de la première charte : `gold` est l'accent bleu,
`peach` le rouge de la branche Events, `olive` le bleu clair de l'Agro,
`cream` et `sand` les blancs bleutés. Les renommer aurait touché chaque
gabarit pour un gain nul : le nom dit le rôle, la valeur dit la couleur.

### Les contrastes

Chaque jeton de `main.css` porte en commentaire son rapport sur blanc, mesuré
selon WCAG 2.1. Le bleu et le rouge du logo sont repris tels quels partout où
ils servent d'aplat ou d'accent — ce sont eux qu'on vient reconnaître.

Deux valeurs seulement s'en écartent : le rouge de marque plafonne à 4,61:1,
sous le seuil dès qu'il passe sur fond sable, et le bleu clair de l'Agro est à
2,25:1. Ils ont donc une variante texte de même teinte à luminance abaissée
(`--color-peach-text`, `--color-olive-text`). Le rouge de marque occupant par
ailleurs le registre de l'alerte, l'encadré d'avertissement des pages légales
est en ambre — sans quoi il se confondrait avec la branche Events.

Hors du site, la même palette est reprise en dur là où aucune feuille de
style n'est chargée : le courriel de notification des devis
(`server/utils/quoteNotification.ts`), les pastilles de statut de l'espace de
suivi (`shared/utils/adminQuotes.ts`), les images de partage
(`scripts/generate-icons.mjs`), `site.webmanifest` et la `meta theme-color`
de `nuxt.config.ts`.

### Ajouter ou changer une couleur

Trois règles, et une épreuve qui les tient :

- **jamais de couleur en dur dans un gabarit.** Une valeur hexadécimale écrite
  dans une classe ou un attribut `style` échappe à la charte : le jour où une
  teinte change dans `main.css`, elle resterait à l'ancienne. Passer par un
  jeton ;
- **une couleur ajoutée dans les données** (`shared/utils/siteData.ts`,
  `server/data/content.ts`, base) reste hexadécimale — c'est ce que lisent le
  semis, l'espace de suivi et les courriels, où aucune feuille de style n'est
  chargée. Les quatre valeurs actuelles sont celles de l'ancienne charte, que
  la base en production contient : elles ne servent plus que d'identifiants.
  Une couleur ajoutée doit être reportée dans les deux tables de
  `shared/utils/branchColors.ts`, qui la traduisent en jeton au rendu ;
- **toute couleur de texte passe par `brandTextColor()`**, jamais par
  `brandColor()` : c'est elle qui garantit les 4,5:1 de WCAG 1.4.3.

`tests/unit/branchColors.spec.ts` vérifie les trois liens — couverture des
couleurs de `BRANCH_TABS`, existence des jetons dans `main.css`, valeur de
repli conforme. Une couleur oubliée y échoue, là où le rendu se contenterait
d'avoir l'air un peu faux.

---

## Ce qui a été modifié par rapport à la maquette

La mise en page, la palette, la typographie et l'intégralité des textes sont
conservées. Les changements portent sur la structure, l'accessibilité et la
performance.

### Structure

- **Vraies pages plutôt qu'un state React.** La maquette affichait six écrans
  dans un composant unique piloté par `this.state.page`. Chaque page a
  désormais son URL : liens partageables, indexables, bouton « précédent »
  fonctionnel, et cinquante-sept pages pré-rendues au build.
- **Filtres et onglets dans l'URL.** `?branche=events`, `?filtre=mariage` —
  on peut envoyer un lien pointant directement sur une branche ou une
  catégorie.
- **Barre « Aperçu Desktop / Tablet / Mobile » supprimée.** C'était un
  artefact de prototypage : le site est réellement responsive.
- **En-têtes de page illustrés.** La maquette ouvrait chaque page intérieure
  sur un bandeau sable et du texte, avec une moitié droite vide sous le chapô.
  `UiPageHero` accepte désormais `media` : trois ou quatre vignettes carrées,
  façon planche-contact, qui montrent de quoi la page parle avant qu'on ait lu
  une ligne — les quatre familles de réalisations sur `/galerie`, les quatre
  branches sur `/services`, le savoir-faire sur `/conseils`, l'entreprise sur
  `/contact`, le matériel sur `/faq`. Elles entrent en cascade, avec un zoom
  lent, et sont neutralisées sous `prefers-reduced-motion`.
  Les trois pages légales n'en reçoivent pas : une mention légale n'a pas à
  s'illustrer, et leur bandeau tient sur le seul aplat d'encre.
- **La galerie, elle, ouvre sur une planche animée.** `GalleryHero` y remplace
  l'en-tête commun : un grand cadre fait défiler les collections — Mariages,
  Cérémonies, Entreprise, Décor, Fournitures — une à la fois, photo de
  couverture en fondu croisé et carte qui la nomme. **La carte est un bouton**
  et applique le filtre correspondant ; la planche suit en retour le
  `?filtre=` de l'URL et s'immobilise dès qu'un filtre est posé. Rotation de
  six secondes, donc arrêt explicite exigé par WCAG 2.2.2 : bouton de pause,
  arrêt au survol, au focus et en arrière-plan, rotation désactivée sous
  `prefers-reduced-motion`. Seule la première photo est préchargée, les quatre
  autres n'entrent dans le DOM qu'après l'événement `load`.

### Accessibilité

- Lien d'évitement, repères sémantiques (`header`, `main`, `nav`, `footer`),
  hiérarchie de titres cohérente.
- Accordéon FAQ relié par `aria-expanded` / `aria-controls` / `role="region"`
  (la maquette masquait les réponses sans lien avec leur bouton).
- Tiroir mobile : verrouillage du défilement, fermeture à <kbd>Échap</kbd> et
  au clic extérieur, focus rendu au bouton.
- Visionneuse de galerie : `role="dialog"`, focus déplacé, navigation aux
  flèches.
- Anneau de focus visible et unique sur tous les éléments interactifs.
- **Vignettes d'en-tête retirées de l'arbre d'accessibilité.** Elles sont
  décoratives — les mêmes photos reviennent en pleine taille plus bas — et un
  `alt` descriptif les ferait lire deux fois (WCAG 1.1.1). `tests/e2e/heros.spec.ts`
  vérifie qu'aucune n'expose de rôle `img`.
- `prefers-reduced-motion` respecté : le contenu reste visible, les
  animations sont neutralisées.
- **Contrastes conformes AA** (WCAG 1.4.3). Le rouge de la branche Events et
  le bleu clair de l'Agro sont décoratifs : lisibles en pastille, ils tombent
  sous le seuil (4,61:1 sur fond sable, 2,25:1) dès qu'on en fait du texte.
  `brandTextColor()` (`shared/utils/branchColors.ts`) donne la variante
  texte — même teinte, luminance abaissée. **Toute nouvelle couleur de texte
  doit passer par elle** ; `brandColor()` fait le même travail pour les
  aplats. Voir « La charte de couleurs ».
- **Cibles tactiles à 24 px** (WCAG 2.5.8), y compris les puces du carrousel :
  le trait reste fin, la zone cliquable fait 44 px de haut.
- **Rotation du hero arrêtable** (WCAG 2.2.2) : pause au survol, au focus
  clavier, quand l'onglet passe en arrière-plan, et par un bouton explicite.
  Sous `prefers-reduced-motion`, elle ne démarre pas.

### Performance

- `<NuxtImg>` : WebP, `srcset` responsive, `loading="lazy"` hors hero.
  Le hero est préchargé — c'est le LCP.
- **Aucun décalage sur les vignettes d'en-tête** : le cadre porte le rapport
  d'aspect, pas l'image, et la hauteur est donc réservée avant le chargement.
  Le budget CLS de la CI (0,1) reste tenu. `tests/e2e/heros.spec.ts` mesure en
  outre la largeur réellement décodée, pour attraper le `srcset` dégénéré que
  documente `app/utils/imageSizes.ts`.
- Polices auto-hébergées par `@nuxt/fonts` (plus d'appel à Google Fonts au
  chargement).
- Vignettes de galerie filtrées **retirées du DOM** au lieu d'être masquées en
  CSS : plus d'images invisibles chargées ni de pièges au clavier.
- Contenu écrit une seule fois, dans le HTML de la page, et partagé entre les
  pages (`useState`). Pas dans le `_payload.json` : Nuxt télécharge d'avance
  celui de **chaque lien visible**, et parcourir l'accueil jusqu'en bas en
  rapportait vingt-sept copies, soit 700 Ko. Les 221 références du catalogue ne
  voyagent qu'avec la page de leur domaine. `tests/e2e/poids.spec.ts` plafonne
  ces fichiers : Lighthouse ne fait pas défiler la page, et ne voyait rien.
- Cinquante-sept pages pré-rendues, assets compressés en gzip et brotli.
- **Cache des images** : `routeRules` pose `immutable` un an sur `/_ipx/**`
  — ces URL portent format, qualité et dimensions, elles sont adressées par
  leur contenu — et trente jours sur `/images/**`.
- **Galerie progressive** : neuf vignettes au premier rendu, le reste sur
  demande. Le rendu serveur ne produit que les neuf premières.
- Qualité 60 pour les vignettes, 74 pour les photos en grand
  (`app/utils/imageSizes.ts`). Ne pas remettre de `quality` globale dans la
  configuration de `@nuxt/image` : elle l'emporte sur celle des préréglages, et
  les vignettes partaient à 74. `tests/unit/images.spec.ts` y veille.
- **L'optimiseur de Vercel n'accepte que ces deux qualités**, les largeurs
  déclarées et `/images/`. Il est public et compté — 5 000 images par mois sur
  le forfait gratuit — et acceptait les cent qualités possibles : trente-six
  fois plus de variantes à fabriquer. Ces bornes gênent un abus sans
  l'interdire ; quota épuisé, le site sert les photos d'origine.

### Réseau instable

Le site se lit surtout sur mobile, à Lomé, où perdre un fichier pendant un
chargement est ordinaire. Chaque page arrive complète du build ; ce qui se perd
ensuite ne doit ni la remplacer par une page d'erreur, ni effacer une saisie.

| Fichier perdu | Ce que fait le site | Où |
| --- | --- | --- |
| Le code entier, ou la feuille de style | Redemandés par un script inclus dans la page, sans rechargement | `reprise.server.ts` |
| Un fichier de code parmi d'autres | La page est rechargée dès que le site répond | `reprise.client.ts` |
| Les textes traduits | Redemandés ; préchargés avec le code pour gagner un aller-retour | `textes.client.ts`, `textes.server.ts` |
| Le contenu du site | La page visée est chargée en entier : son HTML l'embarque | `useSiteContent.ts` |
| Une image refusée par l'optimiseur | La photo d'origine la remplace | `images-secours.client.ts` |

Le formulaire de devis garde ce qui a été saisi avant l'arrivée du code, et
« Envoyer » ne fait rien d'ici là, au lieu de recharger la page.
`tests/e2e/reseau-instable.spec.ts` rejoue chacune de ces pertes.

### SEO

- Titre, description, Open Graph, Twitter Card et URL canonique par page.
- JSON-LD `LocalBusiness` (adresse, horaires, zone desservie, offres),
  `FAQPage`, `BreadcrumbList` et `Article`.
- `sitemap.xml` et `robots.txt` générés.

#### Données structurées : toujours passer par `serialiserJsonLd()`

Le JSON-LD voyage dans le corps d'un `<script type="application/ld+json">`, et
`JSON.stringify` **n'échappe pas `<`**. Une chaîne contenant `</script>` ferme
donc la balise, et la suite est interprétée comme du balisage.

Ce n'est pas théorique ici : le `FAQPage` est alimenté par la table
`faq_items`, et l'édition du contenu sans redéploiement est une fonctionnalité
du projet. Une réponse de FAQ saisie depuis le back-office serait sinon
injectée dans toutes les pages qui la portent.

`shared/utils/jsonLd.ts` règle le cas en une ligne, et les quatre points
d'injection l'appellent :

```ts
import { serialiserJsonLd } from '#shared/utils/jsonLd'

useHead({ script: [{ type: 'application/ld+json', innerHTML: serialiserJsonLd(schema) }] })
```

**Un nouveau bloc JSON-LD passe par elle, jamais par `JSON.stringify` nu.**
`tests/unit/jsonLd.spec.ts` garde la règle.

### Fonctionnel

- **Formulaire de devis réel** : validation client et serveur (Zod), erreurs
  sous chaque champ, états chargement / succès / erreur, champ e-mail ajouté,
  champ piège anti-robot, délai minimum de remplissage, limitation à 10
  demandes par IP et par heure, comptées en base.
- **Notification à réception** : alerte à l'équipe et accusé de réception au
  demandeur, sans jamais pouvoir faire échouer l'enregistrement.
- **Dock de contact permanent** : bouton WhatsApp flottant en bureau, barre
  Appeler / WhatsApp / Devis en mobile — les deux canaux qui convertissent le
  mieux au Togo.
- **Hero en cinq diapositives** : TBS Distribution ouvre le défilement, puis
  les quatre branches, cinq secondes chacune. La maquette montrait une image
  fixe ; la maison, elle, n'était nommée nulle part au-dessus de la ligne de
  flottaison.
- **Accueil « Mosaïque »** (novembre 2026, choisi par TBS parmi cinq
  propositions) : le diaporama occupe la grande tuile, les quatre branches
  sont posées à côté en tuiles photo, visibles dès l'arrivée — celle qui est à
  l'écran s'allume. Suivent les chiffres sur fond encre, les branches en
  fiches, les catégories en bandeau défilant, les domaines rangés par branche
  (chacun mène à sa page), les étapes en cartes, les témoignages en colonnes
  et un appel final propre à l'accueil, coordonnées comprises
  (`HomeCta`). Les autres pages gardent le bandeau commun.
- **Visionneuse de galerie** : les vignettes n'étaient pas cliquables.
- **Accordéon des secteurs**, au bas de la galerie : les quatre branches et
  les huit domaines, dépliés au survol comme au clavier. La maquette montrait
  des photos sans jamais dire de quel métier elles relevaient ; chaque panneau
  mène désormais aux prestations de son secteur.
- **Témoignages** : les trois en colonnes sur bureau ; sur mobile, une rangée
  en `scroll-snap` natif — glissement au doigt, indicateurs cliquables, et
  plus d'arithmétique de pourcentages à maintenir si le nombre de
  témoignages change.
- **Page 404** aux couleurs du site.
- **Icônes et cartes sociales** : jeu complet (ICO 16/32/48, PNG 96 et 180,
  192 et 512 pour Android dont une masquable, manifeste d'application) et une
  image de partage 1200 × 630 par page, fabriqués depuis le logo et les photos
  du site par `npm run icons:generate`.

### Icônes et images de partage

`public/` porte le jeu d'icônes et les cartes sociales, tous produits depuis
`public/images/logo-tbs.png` et les photos du site :

```bash
npm run icons:generate      # → scripts/generate-icons.mjs
```

| Fichier | Rôle |
| --- | --- |
| `favicon.ico` | Onglet et favoris — 16, 32 et 48 px dans un même conteneur |
| `favicon-96.png` | Onglet sur écran à forte densité |
| `apple-touch-icon.png` | Écran d'accueil iOS (180 px) — sans lui, iOS met une capture de la page |
| `icon-192.png`, `icon-512.png` | Manifeste Android |
| `icon-512-maskable.png` | Découpe Android (cercle, goutte…) : le logo tient dans la zone de sécurité |
| `site.webmanifest` | Nom, couleurs, installation, raccourcis « Devis » et « Galerie » |
| `og-image.jpg` et `og-<page>.jpg` | Partage social, 1200 × 630 |

Les fichiers sont **versionnés** : le déploiement ne dépend pas de sharp. Le
script n'est à rejouer que si le logo ou une photo change.

Toutes les cartes sociales font 1200 × 630, et `usePageSeo` déclare ces
dimensions dans `og:image:width` / `og:image:height`. Sans elles, Facebook,
LinkedIn et WhatsApp doivent télécharger l'image pour les deviner — d'où le
lien nu au premier partage. Une image d'un autre gabarit ferait mentir ces
deux nombres : passer par le script.

`favicon.svg` et `mask-icon.svg` **existent désormais** : faute du logo en
vectoriel, `npm run icons:trace` vectorise le PNG par contours (potrace). Les
deux fichiers sont versionnés, déclarés dans `nuxt.config.ts` et servis
(vérifié). Le jour où le vrai fichier vectoriel arrive (AI, EPS ou SVG), il
suffit de remplacer les deux fichiers — aucune ligne de configuration à
toucher.

## Intégration continue

> ### ⚠ Le compte GitHub est bloqué pour un motif de facturation
>
> **La cause est connue, et c'est GitHub qui la nomme.** Chaque exécution
> porte la même annotation :
>
> ```
> The job was not started because your account is locked due to a billing issue.
> ```
>
> Le workflow `CI` n'a **jamais abouti une seule fois** : 107 exécutions,
> 107 échecs, aucun succès (relevé du 2 octobre 2026). Les travaux passent à
> `failure` en trois à huit secondes sans enregistrer une seule étape, pas
> même « Set up job » — ils ne démarrent pas.
>
> Le détail qui confirme tout : **un seul workflow réussit**, et c'est
> `Dependabot Updates`, 15 fois sur 15. Il est le seul à ne pas demander de
> machine facturée — il tourne sur l'infrastructure de Dependabot. Dès qu'un
> travail réclame un runner hébergé, le verrou tombe.
>
> Tout le reste a été écarté, vérification à l'appui :
>
> | Hypothèse | Vérification | Résultat |
> | --- | --- | --- |
> | Actions désactivé par une politique | `gh api repos/…/actions/permissions` | `enabled: true`, `allowed_actions: all` |
> | Quota des dépôts privés | Le dépôt est public | minutes illimitées, et rien n'a changé |
> | Version d'action inexistante | Les quatre tags interrogés un par un | `checkout@v7`, `setup-node@v4`, `upload-artifact@v7`, `download-artifact@v8` existent |
> | YAML invalide | GitHub enregistre le workflow et crée les exécutions | valide |
>
> **Le correctif est hors du dépôt** : ouvrir
> <https://github.com/settings/billing> sur le compte `Nova2026-graphik` et
> régler ce qui bloque — solde impayé, moyen de paiement expiré, ou limite de
> dépense à zéro. Aucune modification du dépôt n'y changera quoi que ce soit,
> et rien d'autre ne reste à corriger : le jour où le compte est débloqué, le
> pipeline part tel quel.
>
> **En attendant, `npm run ci` rejoue localement le travail `qualite`** :
>
> ```bash
> npm run ci                # lint, types, tests, build, audit
> npm run ci -- --parcours  # et les parcours Playwright par-dessus
> ```
>
> Il s'arrête à la première erreur et renvoie un code non nul — utilisable tel
> quel en crochet `pre-push`. Comptez environ trois minutes, dont deux et demie
> de build ; les parcours ajoutent autant, d'où leur mise à l'écart du chemin
> par défaut.

`.github/workflows/ci.yml` s'exécute à chaque poussée sur `main` et sur chaque
pull request. Trois travaux, du plus rapide au plus lent :

| Travail | Étapes | Bloquant |
| --- | --- | --- |
| `qualite` | `npm ci`, lint, types, tests unitaires, build, `npm run audit` | oui |
| `parcours` | Playwright sur Chromium, les quatre parcours de bout en bout | oui |
| `performance` | Lighthouse CI sur quatre pages, trois relevés chacune | non — avertissement |

Une nouvelle poussée annule la vérification en cours sur la même branche.

Aucune étape ne passe plus par `npm run --if-present`. La garde avait un sens
le temps que les branches ouvertes avant l'issue #16 rattrapent leur retard ;
elle est devenue un trou. Une étape déclarée bloquante qu'un script renommé
fait passer en silence ne bloque rien — c'est précisément ce que l'issue #17
reproche à l'état antérieur.

### Budget de performance

`lighthouserc.json` porte les seuils. Ils sont tous en **avertissement** :
avant de bloquer une fusion sur un chiffre, il faut plusieurs relevés réels
pour connaître la dispersion d'une mesure à l'autre — le coureur GitHub est
partagé, et un écart de dix points d'un passage à l'autre n'est pas rare.

Repère mesuré à la main sur l'accueil pré-rendu : environ **274 Ko**
transférés (gzip), hors fontes — le plafond de 600 Ko laisse donc de la marge
sans être décoratif.

Le seuil d'accessibilité à 1,0 n'a de sens qu'une fois les contrastes et les
cibles tactiles corrigés ; il reste en avertissement jusque-là.

### Protection de la branche `main`

À poser une fois cette PR fusionnée, depuis un compte administrateur du dépôt :

```bash
gh api -X PUT repos/Nova2026-graphik/TBS/branches/main/protection   -F required_status_checks[strict]=true   -F 'required_status_checks[contexts][]=Lint, types, tests, build'   -F 'required_status_checks[contexts][]=Parcours de bout en bout'   -F enforce_admins=false   -F required_pull_request_reviews[required_approving_review_count]=1   -F restrictions=null
```

---

### Le crochet de pré-envoi

Tant que GitHub Actions ne démarre pas, rien ne se déclenche tout seul. Le
crochet versionné `.githooks/pre-push` comble ce vide : il rejoue `npm run ci`
avant chaque envoi.

```bash
npm run hooks:install     # git config core.hooksPath .githooks
```

L'installation est **explicite, jamais faite par `postinstall`** : un
`npm install` n'a pas à modifier en silence la configuration Git d'un poste.

| Besoin | Commande |
| --- | --- |
| Passer outre une fois | `git push --no-verify` |
| Passer outre sans toucher au crochet | `SKIP_PRE_PUSH=1 git push` |
| Désinstaller | `git config --unset core.hooksPath` |

Le crochet **se tait sur une suppression de branche** : `git push --delete`
n'envoie aucun commit, et trois minutes de build pour effacer une référence
sont trois minutes perdues. Il lit pour cela les références que Git lui passe
sur l'entrée standard, et ne rend la main sans rien faire que si toutes sont
des suppressions.

Comptez deux à trois minutes par envoi, l'essentiel étant le build. C'est le
prix d'un dépôt sans intégration continue active — et il tombera le jour où
les exécutions repartiront.


## Qualité

| Commande | Ce qu'elle vérifie |
| --- | --- |
| `npm run lint` | ESLint : règles Vue, TypeScript, accessibilité, et le formatage |
| `npm run lint:fix` | Les corrige quand c'est automatisable |
| `npm run typecheck` | Types, sur les gabarits comme sur le code |
| `npm test` | Tests unitaires (Vitest) |
| `npm run test:e2e` | Parcours de bout en bout (Playwright) |
| `npm run audit` | Avis de sécurité des dépendances servies, dérogations comprises — cf. « Audit des dépendances » |
| `npm run photos:check` | Noms, orientations et proportions de `public/images` — cf. `docs/reportage-photo.md` |

> `npm run lint` et `npm run typecheck` ont cessé de s'exécuter le temps que
> `typescript` est resté en `^7.0.2` — ni `vue-tsc` 3.x ni `@typescript-eslint`
> ne supportent encore cette version. La dépendance est revenue à `^5.9.0` et
> les deux rendent 0 erreur. Voir
> [`docs/audit-2026-10-02.md`](docs/audit-2026-10-02.md), §2.2 à §2.4.

### Audit des dépendances

```bash
npm run audit     # → scripts/audit.mjs
```

`npm audit --audit-level=high --omit=dev` est le bon contrôle, mais il n'a
aucun moyen d'écarter un avis précis. Or certains avis, **rien ne peut les
corriger sans casser le reste** — au 16 novembre 2026, un seul paquet :

| Paquet | Atteint par | Pourquoi pas de correctif |
| --- | --- | --- |
| `zod` 3 | `@nuxt/content` — traduction des schémas de `content.config.ts`, à la construction | L'avis vise tout ce qui précède zod 4.6.6, et la dernière version du moteur de contenu exige zod 3 |

**Vérifié sur la sortie de construction** : le seul zod de `.output` est le
4.6.7 des dépendances directes, hors de la plage visée ; le zod 3 du moteur de
contenu ne s'exécute pas en production. Le seul remède que propose npm est
une rétrogradation majeure du moteur de contenu, pour un paquet que la
production n'exécute pas.

Les trois dérogations précédentes — `node-forge`, `braces`, `simple-git` —
ont été retirées le même jour : `npm audit fix` a monté Nuxt en 4.6.4,
`@nuxt/devtools` en 3.4.4 et `node-forge` en 1.4.3, et leurs avis ont
disparu. C'est exactement ce que le script prévoit : une dérogation dont
l'avis a disparu fait échouer l'étape, et demande sa propre suppression.

Sans dérogation, l'étape échoue à chaque exécution, et une étape qui échoue
toujours finit par se lire en diagonale — c'est ainsi qu'un vrai avis passe
inaperçu. Avec une dérogation muette, l'exception survit à son motif. D'où la
même forme que celle qu'avait prise la dérogation de `typecheck` :

- tout avis `high` ou `critical` hors liste **échoue** ;
- une dérogation **dont l'avis a disparu échoue aussi**, et demande sa propre
  suppression.

L'exception se périme donc d'elle-même le jour où l'amont corrige. La liste,
avec le motif de chaque entrée et ce qu'on attend pour la lever, est en tête
de `scripts/audit.mjs` — **y ajouter une entrée est une décision, pas une
formalité.**

### Lint

`@nuxt/eslint` fournit la base accordée à l'arborescence du projet ; s'y
ajoutent les règles `vuejs-accessibility`, qui sont la raison principale
d'avoir un linter ici. Le contrôle de types ne dit rien d'un `alt` manquant,
d'un `label` sans champ ou d'un rôle ARIA inventé — trois erreurs invisibles à
la relecture et coûteuses une fois le site en ligne.

Le formatage passe par `@stylistic` (réglé dans `nuxt.config.ts`) plutôt que
par Prettier : une seule chaîne d'outils, une seule source de vérité.

Deux règles de mise en forme des gabarits sont désactivées, avec le motif
écrit dans `eslint.config.mjs` : elles casseraient en trois lignes tout
élément d'une ligne et n'autoriseraient qu'un attribut par ligne.

### Tests unitaires

`tests/unit/`, en environnement Node — **40 suites, 1 147 tests, 4 s**. Elles
portent sur des modules purs ; monter un environnement Nuxt complet coûterait
une minute par exécution sans rien apprendre de neuf.

Le chiffre est gonflé par `i18nParite.spec.ts`, qui engendre une assertion par
clé de traduction : 755 des 1 147. C'est voulu — un rapport qui nomme la clé
fautive vaut mieux qu'un `toEqual` sur deux objets de six cents entrées.

Les suites ci-dessous sont celles qui gardent le plus ; les autres
couvrent la session d'administration, le rapport d'erreur, les rapports CSP,
les couleurs et libellés de branche, les compteurs, les titres de domaine, le
calcul du matériel de réception, la rubrique Conseils bilingue et les
coordonnées de l'entrepôt.

| Suite | Ce qu'elle garde |
| --- | --- |
| `quoteValidation.spec.ts` | Le schéma de la demande de devis, le champ piège et le délai minimum — y compris le fait que le piège n'apparaît jamais dans les erreurs renvoyées |
| `repository.spec.ts` | Le repli statique : base absente, requête en erreur, table vide |
| `imageSizes.spec.ts` | Les chaînes `sizes`, dont aucun jeton ne doit être nu — le bug a déjà coûté cher |
| `clientIp.spec.ts` | L'adresse du client : en-tête ignoré sans proxy déclaré, `X-Forwarded-For` lu par la droite, normalisation des formes d'une même adresse |
| `rateLimit.spec.ts` | Le quota horaire : fenêtre glissante, comptes séparés par adresse, repli en mémoire qui ne s'ouvre pas quand la base tousse |
| `quoteAdmission.spec.ts`, `verrou.spec.ts` | Des envois simultanés ne dépassent pas le quota, un double clic n'écrit qu'une demande, une file trop longue est refusée |
| `concurrence.spec.ts` | Les mêmes limites entre **plusieurs instances** — demande une vraie base, cf. ci-dessous |
| `images.spec.ts` | Chaque `<NuxtImg>` porte une qualité que l'optimiseur de Vercel accepte |
| `jsonLd.spec.ts` | L'échappement du JSON-LD : un `</script>` venu de la base ne peut pas fermer la balise — cf. « Données structurées » |
| `i18nParite.spec.ts` | Les deux fichiers de langue se répondent : mêmes clés, mêmes variables (`{email}` perdu en anglais rend une phrase sans adresse), mêmes cibles de liens, mêmes formes plurielles |
| `texteEnrichi.spec.ts` | La notation des pages légales : gras et liens isolés sans jamais perdre un caractère, marque mal fermée affichée telle quelle plutôt qu'interprétée |
| `quoteRetention.spec.ts` | La purge nocturne, dont le fait qu'elle ne lie **que des valeurs encodables** — une `Date` nue passait au pilote, la requête était rejetée, et la tâche avalait l'erreur en silence |
| `cronAuth.spec.ts` | La garde du déclencheur de purge : secret absent, schéma `Bearer` de toute casse, secret tronqué ou rallongé |

`concurrence.spec.ts` se lance contre une base PostgreSQL **jetable** — elle y
joue les migrations. Sans `TEST_DATABASE_URL`, ses trois tests sont ignorés :

```bash
TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/tbs_test npm test
```

### Tests de bout en bout

`tests/e2e/`, sur la **sortie de production** (`npm run build` puis le serveur
Nitro) et non sur le serveur de développement : le pré-rendu, l'hydratation et
les en-têtes y sont ceux du site livré.

**19 fichiers, 103 parcours**, répartis en deux projets : `bureau` (Desktop
Chrome) et `mobile` (Pixel 7). Ils couvrent l'envoi d'une demande de devis et
sa variante par branche, la rotation du hero d'accueil (ordre, cadence,
arrêt), la galerie et sa visionneuse, les dix-sept pages de domaine, le
panneau des domaines, les redirections 301 des anciennes adresses de branche,
les en-têtes de sécurité, la version anglaise — pages légales comprises,
avec l'avertissement qui renvoie au texte français —, la navigation tactile
(tiroir, secteurs, grilles), le poids des données et les pertes de fichiers
d'un réseau instable. Aucune base n'est requise — la dégradation
gracieuse fait partie de ce qui est vérifié.

> **Une limite à connaître.** Les parcours tournent sur le serveur Node, où
> toute requête traverse Nitro. Sur Vercel, le CDN sert les pages
> pré-rendues avant toute fonction, et sans regarder la chaîne de requête.
> Ce qu'un plugin serveur fait d'une adresse pré-rendue n'y arrive donc que
> si une route l'envoie à la fonction : c'est le rôle de
> `server/utils/routesVercel.ts` pour les anciennes adresses, et de
> `tests/unit/routesVercel.spec.ts`, qui rejoue cet aiguillage.

Première exécution :

```bash
npx playwright install chromium
npm run test:e2e
```

### Versions

`.nvmrc` fixe Node 24, `.editorconfig` aligne les éditeurs sur ce qu'ESLint
impose déjà.

---

## Rubrique Conseils

Le site n'avait aucune surface d'entrée au-delà des requêtes de marque. Les
requêtes qui rapportent sont longues et précises — « combien de chaises pour
300 invités », « prix location vaisselle mariage Lomé », « fournisseur
équipement laboratoire Togo appel d'offres » — et se captent avec du contenu.

### Ajouter un article

Un fichier Markdown dans `content/conseils/`. Le nom du fichier fait l'URL.

```markdown
---
title: "Titre complet, celui du <h1> et de la balise title"
shortTitle: "Titre court pour les vignettes"
description: "Une phrase — sert de méta-description et de chapô"
publishedAt: '2026-05-12'
updatedAt: '2026-05-12'
category: "Réception"        # Réception · Équipements · Appels d'offres · Agro
readingTime: 6               # minutes, annoncées avant le clic
image: "/images/…jpg"
imageAlt: "Description de la photo"
featured: false              # un seul article à la une
---
```

**Mettez toutes les valeurs entre guillemets.** Un « : » suivi d'une espace
dans une valeur non protégée fait échouer l'analyse YAML — silencieusement :
l'article se construit, mais avec des champs vides. Le schéma de
`content.config.ts` est strict pour cette raison ; il vaut mieux une erreur au
build qu'une méta-description absente en production.

`updatedAt` alimente `dateModified` du JSON-LD : c'est ce qui indique à un
moteur qu'un contenu est tenu à jour plutôt que laissé en l'état. À corriger à
chaque révision de fond.

### Le calculateur de matériel

`app/components/content/CalculateurMateriel.vue`, inséré dans un article par
`::calculateur-materiel`. C'est le seul contenu du site qui rend un service
avant la vente : on saisit un nombre d'invités, on obtient une liste chiffrée,
et un bouton la transforme en demande de devis **pré-remplie** — nombre
d'invités, inventaire complet et branche, sans rien recopier.

Les ratios vivent dans `app/utils/materielReception.ts`, pas dans le composant :
ils s'éprouvent seuls, et TBS doit pouvoir les corriger sans toucher à
l'interface. Ils sont commentés un par un — un siège par invité plus 5 %, dix
couverts par table ronde, 2,5 assiettes par convive, 1,3 m² par invité assis.

Le formulaire de devis lit `?invites=` et `?message=` au montage
(`app/components/Contact/Form.vue`), en bornant le message à la limite du
schéma serveur.

### Flux et référencement

| Élément | Où |
| --- | --- |
| JSON-LD `Article` (dont `dateModified`) | `app/pages/conseils/[slug].vue` |
| Flux RSS | `/conseils/rss.xml` — `server/routes/conseils/rss.xml.get.ts` |
| Sitemap | `server/api/__sitemap__/urls.get.ts`, déclaré dans `sitemap.sources` |

Sans cette dernière source, un article publié n'entrerait au sitemap qu'une
fois découvert par un lien.


---

## Version anglaise

Le français est la langue par défaut, l'anglais vit sous `/en/`. La stratégie
`prefix_except_default` laisse les URL françaises **inchangées** : aucune
redirection, aucun lien cassé, aucun capital de référencement perdu.

```
/                    français        /en                  anglais
/services            français        /en/services         anglais
/conseils            français uniquement
/mentions-legales    français uniquement
/admin               français uniquement
```

### Où vit le texte

| Ce qui est traduit | Où |
| --- | --- |
| Copie des pages, formulaire, navigation, pied de page | `i18n/locales/fr.json` et `en.json` |
| Contenu éditorial — branches, prestations, galerie, FAQ, témoignages | `server/data/content.ts` et `content.en.ts` |
| Blocs de présentation — étapes, formules, ambiances, chiffres | clé `data` des fichiers de langue, assemblée par `app/composables/useSiteData.ts` |

La règle est la même partout : **la structure d'un côté, le texte de l'autre**.
`content.en.ts` ne redéfinit que les champs lisibles et reprend du fichier
français les identifiants, slugs, couleurs, images et valeurs chiffrées. Deux
raisons : une valeur non textuelle dupliquée finit toujours par diverger, et le
filtrage de la galerie comme la sélection de branche passent par ces
identifiants — ils ne doivent pas changer d'une langue à l'autre, sous peine de
casser `?branche=` et `?filtre=`.

Même principe dans le formulaire de devis : les libellés des listes sont
traduits, mais **la valeur envoyée reste française**. Une demande venue de la
version anglaise atterrit dans le même bac que les autres, et le champ `branch`
de `quote_requests` reste comparable d'une ligne à l'autre.

### Les pages légales, traduites sans cesser d'être françaises

Les trois documents — mentions légales, conditions de location, politique de
confidentialité — engagent la société au regard du **droit togolais**, et
c'est le texte français qui a été rédigé pour cela. Ils ont longtemps été
francophones pour cette raison ; l'ennui est qu'un visiteur qui ne lit pas le
français ne lisait alors rien du tout, pas même ce que le formulaire de devis
enregistre à son sujet. Un bailleur européen lit une politique de
confidentialité **avant** de remplir le formulaire, pas après.

Les trois pages existent donc dans les deux langues, et la version anglaise
porte en tête un avertissement (`LegalPrevaut`) qui dit en toutes lettres que
**la version française fait foi**, avec le lien vers elle. Une traduction qui
s'annonce comme telle informe ; c'est une traduction muette qui aurait été
une prise de risque.

Leur texte vit dans les fichiers de langue comme celui de toutes les autres
pages. Les phrases y restent entières, avec une notation légère que
`decouperTexteEnrichi` relit — `**gras**` et `[libellé](/chemin)` — plutôt que
d'être découpées en morceaux que l'anglais n'enchaînerait pas dans le même
ordre. Rien n'est injecté en HTML : chaque segment passe par l'interpolation
de Vue, donc échappé.

Ce qui n'est **pas** du texte reste dans `shared/utils/legalData.ts` : raison
sociale, nom de l'hébergeur, montants, numéros de registre. « Vercel Inc. » ne
se traduit pas.

**L'espace de suivi des devis**, lui, n'est pas traduit : interne, et le
doubler créerait des URL à indexer pour des pages qui n'ont pas à l'être. Il
reste déclaré `defineI18nRoute({ locales: ['fr'] })`, et `useLienLocalise`
rattrape les liens qui pointeraient vers lui depuis l'anglais.

**La détection par la langue du navigateur** est désactivée. Elle enverrait un
moteur d'indexation ou un visiteur francophone en voyage sur une version qu'il
n'a pas demandée, et rendrait le pré-rendu non déterministe. Le choix passe par
le sélecteur du bandeau supérieur, qui conserve la page en cours.

### Télécharger un document légal

Les trois pages portent un bouton « Télécharger en PDF » qui ouvre la boîte
d'impression du navigateur ; son entrée « Enregistrer au format PDF » produit
le fichier. Les styles `@media print` de `main.css` retirent au passage
l'en-tête, le pied de page, le bandeau d'appel final et le bouton lui-même
(`[data-hors-impression]`), rendent au document toute la largeur de la page
(`[data-impression]`), impriment la cible des liens derrière leur libellé et
repassent le marqueur « à compléter » en noir sur blanc.

**Pourquoi pas un PDF pré-fabriqué et versionné ?** Il aurait donné un
téléchargement en un clic, mais il se périme en silence : le jour où une
clause change, le site dit une chose et le fichier joint au dossier en dit une
autre. Sur un document qui engage la société, un PDF dormant vaut moins que
pas de PDF du tout. Ce qui s'imprime est toujours ce qui est en ligne.

Le bouton n'est rendu que côté client : sans JavaScript, un bouton qui appelle
`window.print()` ne ferait rien, et la page reste imprimable par le menu du
navigateur de toute façon.

### Ajouter une chaîne

1. La clé dans `i18n/locales/fr.json` **et** `en.json` — les deux fichiers ont
   la même forme, un `diff` des clés le vérifie.
2. `{{ $t('ma.cle') }}` dans le gabarit, ou `t('ma.cle')` dans le script.
3. Pour un lien interne, `<NuxtLinkLocale>` plutôt que `<NuxtLink>`. `UiButton`
   s'en charge seul pour sa prop `to`.

### Vérifier

```bash
npm run build
grep -o '<link[^>]*alternate[^>]*>' .output/public/index.html   # hreflang + x-default
ls .output/public/__sitemap__/                                   # fr-TG.xml et en.xml
```

---

---

## Déploiement

Le build produit une sortie Nitro universelle.

```bash
npm run build          # → .output/
node .output/server/index.mjs
```

Avec une base configurée, `npm run db:migrate` précède la mise en service —
cf. [Migrations](#migrations).

**Vercel / Netlify** : connecter le dépôt et renseigner les variables —
cf. [Mise en service](#mise-en-service) pour l'ordre des opérations.

**Hébergement Node classique** : servir `.output/` derrière Nginx.

**Entièrement statique** (sans formulaire de devis dynamique) :

```bash
npm run generate
```

### Variables d'environnement

Voir `.env.example`. Aucune n'est obligatoire pour faire tourner le site ;
seule `DATABASE_URL` change le comportement (base au lieu de contenu statique).

### Mise en service

Le site tourne sans rien : sans base il sert son contenu statique, sans clé
d'envoi il journalise au lieu de notifier. C'est une qualité en recette, et un
piège en production — **un formulaire qui répond « merci » sans rien
enregistrer ni prévenir personne ne se signale pas**. Les trois branchements
ci-dessous sont indépendants, et chacun se vérifie seul.

#### 1. La base

L'URL doit être celle du **pool de connexions**, pas la connexion directe : en
serverless, chaque requête réveille une fonction qui ouvre sa propre
connexion, et une base directe épuise ses places avant d'avoir servi grand
monde. Chez Neon, c'est l'interrupteur « Pooled connection », reconnaissable
au segment `-pooler` dans l'hôte.

```bash
DATABASE_URL='postgresql://…-pooler.…neon.tech/…?sslmode=require' npm run db:migrate
curl -s https://www.tbstogo.com/api/health     # {"database":"ok"}
```

Si la machine qui tient le dépôt n'a pas d'accès réseau vers la base — c'est
le cas des conteneurs de développement cloisonnés —, `node
scripts/schema-sql.mjs` produit un fichier SQL à coller dans l'éditeur de
l'hébergeur. Il pose le schéma **et le journal des migrations**, pour que
`db:migrate` voie ensuite une base à jour plutôt qu'une base vierge.

Poser la base ne change rien à ce qui s'affiche : les tables de contenu
éditorial restent vides, et `withFallback` sert le contenu statique tant
qu'elles le sont (`source: "static"` dans les réponses d'API). Seules les
demandes de devis changent de sort — elles sont enregistrées.

#### 2. L'envoi des notifications

```
NUXT_MAIL_PROVIDER=brevo
NUXT_MAIL_API_KEY=xkeysib-…
NUXT_MAIL_FROM=TBS Distribution <devis@tbstogo.com>
NUXT_NOTIFY_EMAIL=tbstogo228@gmail.com,contact@tbstogo.com   # plusieurs boîtes : virgule
```

**Vérifier le domaine chez le prestataire avant la première demande** : sans
SPF ni DKIM sur `tbstogo.com`, les messages partent en indésirables ou sont
refusés, et l'échec est silencieux côté visiteur — la demande est bien
enregistrée, personne n'est prévenu. La réponse de `POST /api/quotes` porte
`notified: true|false` : c'est là que ça se lit.

#### 3. Le cron d'anonymisation

`nitro.scheduledTasks` suppose un **processus qui dure**. Le préréglage Node
en a un ; Vercel n'en a pas. Sans déclencheur extérieur, `quotes:anonymise` ne
part jamais — et la politique de confidentialité promet pourtant une
anonymisation automatique, chaque nuit. Connecter la base sans brancher le
cron, c'est donc rendre cette page fausse.

`vercel.json` déclare le cron, qui appelle `GET /api/tasks/anonymise` à 3 h.
La route est fermée par `CRON_SECRET`, que Vercel joint à ses propres appels
en `Authorization: Bearer`. **Sans la variable, la route répond 404** et la
purge ne part pas : le silence est la panne.

```bash
curl -H "authorization: Bearer $CRON_SECRET" https://www.tbstogo.com/api/tasks/anonymise
# {"count":0,"cutoff":"…","tentatives":0,"revocations":0,"empreintes":0}
```

#### 4. L'espace de suivi

`NUXT_ADMIN_PASSWORD`, douze caractères au moins, sans mot évident en tête.
Sans lui — **ou s'il est trop faible** —, `/admin` et `/api/admin/*`
répondent 404 : un déploiement qui oublie la variable, ou y met `tbs2026`,
n'ouvre pas un accès libre aux demandes. Avec lui, l'espace liste les demandes, ouvre
leur détail et en change le statut ; il ne renvoie jamais l'empreinte d'IP.

La session vit dans un cookie `__Host-tbs_admin` (HTTPS seulement,
`HttpOnly`, `SameSite=Strict`), signé avec une clé dérivée du mot de passe
par scrypt. **Se déconnecter révoque le jeton côté serveur** (table
`admin_revoked_sessions`, migration 0008) : un cookie copié avant la
déconnexion ne rouvre plus rien. Les réponses de `/api/admin/*` portent
`Cache-Control: no-store` — rien de personnel ne reste dans un cache.

Dix échecs par heure et par adresse (par **préfixe /64** en IPv6), puis 429 — **y compris pour le bon mot
de passe** : un verrou qui céderait au bon mot de passe dirait à l'attaquant
qu'il l'a trouvé. Les échecs sont comptés en base, donc partagés entre toutes
les fonctions, et purgés avec le cron d'anonymisation.

### Dépendances surchargées

`package.json` force deux paquets transitifs, faute de correctif amont — le
motif de chacun est écrit dans la clé `//overrides`, juste au-dessus :

| Paquet | Forcé en | Pourquoi |
| --- | --- | --- |
| `sharp` | `^0.35.0` | Vulnérabilités libvips ([GHSA-f88m-g3jw-g9cj](https://github.com/advisories/GHSA-f88m-g3jw-g9cj)). `ipx@2` demande `^0.32.6` ; seul `ipx@4`, encore en bêta, monte à `^0.35`. |
| `esbuild` | `^0.28.2` | Deux avis visant son serveur de développement. `@esbuild-kit/core-utils`, abandonné et tiré par `drizzle-kit`, reste bloqué sur `~0.18.20`. |

Ces deux lignes disparaîtront quand l'amont rattrapera : surveiller la sortie
stable d'`ipx@4` (`@nuxt/image@2`) et l'abandon de `@esbuild-kit` par
`drizzle-kit`. Dependabot (`.github/dependabot.yml`) propose les mises à jour
chaque lundi, en pull request sur `main` : les correctifs et versions mineures
regroupés en une seule, chaque version majeure à part. Aucune ne se fusionne
seule — `npm run ci` d'abord, comme pour toute PR.

Deux précautions, apprises sur ces PR :

- **Vérifier sous Node 24**, la version de `.nvmrc` et de Vercel. Dependabot
  produit ses verrous avec npm 11 ; npm 10 (Node 22) en refuse certains — « Missing:
  unplugin@3.4.0 from lock file » — alors qu'ils sont valides.
- **`@nuxtjs/robots` et `@nuxtjs/sitemap` montent ensemble.** Ils partagent
  `nuxt-site-config` : sitemap 9 exige robots 7, et robots 7 seul ne se
  construit pas à côté de sitemap 8. Dependabot les propose séparément ; les
  fusionner l'un après l'autre casserait `main` entre les deux.

---

## Sécurité

La politique vit dans `server/utils/securityHeaders.ts`, et elle est posée à
**deux endroits**, parce qu'une seule ne suffisait pas.

| Où | Ce que ça couvre |
| --- | --- |
| `server/plugins/security-headers.ts` | tout ce qui traverse Nitro : routes `/api`, rendu à la volée, développement |
| `routeRules` dans `nuxt.config.ts` | ce qui ne le traverse pas : les pages **pré-rendues**, servies telles quelles par le CDN |

> Le plugin seul a laissé le site sans protection pendant des semaines. Mesure
> faite en production le 8 septembre 2026 : `/api/health` portait les cinq
> en-têtes, `/` n'en portait aucun. Une page pré-rendue est écrite au build et
> servie comme un fichier ; elle n'entre jamais dans le serveur. Toute la
> surface qu'un navigateur interprète comme du HTML était donc découverte, et
> la seule surface protégée rendait du JSON.

Les deux runtimes ne traitent pas les règles de la même façon, et cela se
vérifie plutôt que se suppose :

- **Nitro les fusionne** — une image reçoit aussi celles de `/**` ;
- **la table de routage de Vercel s'arrête** à la première qui correspond, si
  bien que `/(.*)` n'est jamais atteint pour `/images/**` ou `/_ipx/**`.

D'où des en-têtes portés par chaque règle plutôt que délégués à `/**`. Le
résultat se lit en clair dans `.vercel/output/config.json` après un
`NITRO_PRESET=vercel npm run build`.

La CSP, elle, n'accompagne que les documents : un navigateur l'ignore sur une
réponse qui n'en est pas un.

| En-tête | Valeur | Ce qu'il empêche |
| --- | --- | --- |
| `Content-Security-Policy` | voir ci-dessous | Exécution de code injecté |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` | Rétrogradation en HTTP |
| `X-Frame-Options` + `frame-ancestors 'none'` | `DENY` | Clickjacking sur le formulaire de devis |
| `X-Content-Type-Options` | `nosniff` | Réinterprétation d'un fichier de `/images/` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Fuite d'URL vers les tiers |
| `Permissions-Policy` | caméra, micro, géoloc… désactivés | Accès aux capteurs |
| `Cross-Origin-Opener-Policy` | `same-origin` | Prise de contrôle par l'ouvrant |
| `Cross-Origin-Resource-Policy` | `same-origin` | Chargement des images par des tiers |

En développement, HSTS, le cadrage et la CSP sont omis : ils casseraient
l'iframe des Nuxt DevTools et le rechargement à chaud de Vite.

### Content-Security-Policy : bloquante, empreintes relevées à chaque build

Tout est auto-hébergé (polices `/_nuxt/fonts`, images `/_ipx`, scripts `/_nuxt`), la
politique tient donc en `'self'` — seule exception, `frame-src` pour la carte
OpenStreetMap de la page contact.

Reste ce que Nuxt écrit **en ligne** dans chaque page : la carte d'imports,
`window.__NUXT__.config` et les styles des composants (`<style>`). Une CSP
bloquante doit les nommer par empreinte, sinon l'hydratation est coupée.
Or `window.__NUXT__.config` porte l'identifiant de build : son empreinte
change à **chaque** compilation. L'ancienne méthode — relever les empreintes
sur un build local, les recopier dans `NUXT_SECURITY_CSP_SCRIPT_HASHES` — ne
pouvait donc jamais correspondre au build de Vercel, et la CSP est restée en
`Report-Only`, c'est-à-dire sans effet contre une injection de script.

Depuis l'audit du 16 décembre 2026, **plus rien à recopier** :
`modules/csp-empreintes.ts` lit chaque page pendant le pré-rendu, rend une
fois à blanc les pages servies à la demande (`/admin`, page d'erreur), puis
écrit les empreintes dans l'en-tête figé des `routeRules` (donc dans
`.vercel/output/config.json`) et dans `runtimeConfig`, que lit le plugin. Le
journal du build le résume :

```
✔ 222 page(s) relevée(s) : 2 script(s) et 3 style(s) en ligne autorisés par empreinte
```

La CSP est donc **bloquante par défaut**. Vérifié dans Chromium sur les 72
pages (pré-rendues, `/admin`, 404) : aucune violation, hydratation intacte,
et un `<script>` injecté dans la page est bien refusé.

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `NUXT_SECURITY_CSP_MODE` | `enforce` | `report-only` pour seulement observer. Toute autre valeur bloque : une faute de frappe ne retire pas la protection |
| `NUXT_SECURITY_CSP_SCRIPT_HASHES` / `…_STYLE_HASHES` | vide | Empreintes **supplémentaires**, rarement utiles. Tout ce qui n'a pas la forme `sha256-…` est écarté |

À l'exécution, le plugin ne fabrique **pas** d'empreinte à la volée : ce
serait approuver aussi un script injecté. Un bloc en ligne inconnu du build
est seulement signalé dans le journal (`[csp] bloc en ligne absent des
empreintes du build…`). `npm run security:csp-hashes` reste disponible pour
inspecter un build.

#### Où arrivent les violations

La politique désigne un point de collecte :

```
report-uri /api/csp-report
```

Sans lui, une violation ne se voyait nulle part : le navigateur signalait dans la
console du visiteur, et personne ne lisait cette console. `/api/csp-report`
accepte les deux formats — l'ancien `report-uri` et la *Reporting API* — et
journalise une ligne par violation :

```
[csp] script-src a refusé inline sur https://…/contact
```

Trois précautions, parce que l'adresse est publique et que le navigateur y
poste sans que le site ne l'appelle :

- **rien n'est cru** — ce qui n'est pas un rapport est ignoré, et la réponse
  reste un 204 dans tous les cas, y compris sur un corps aberrant : distinguer
  renseignerait qui sonde l'adresse ;
- **on n'inonde pas** — une page cassée produit la même violation à chaque
  visite ; la fenêtre de `errorReporter` n'en retient qu'une par quart d'heure
  et par signature, la page n'entrant pas dans cette signature ;
- **rien de personnel ne sort** — les URL sont réduites à leur chemin, la
  chaîne de requête retirée. Elle peut porter un filtre de galerie ou un terme
  de recherche.

> `report-uri` plutôt que la *Reporting API* : celle-ci exige un en-tête
> `Reporting-Endpoints` portant une URL **absolue**, donc l'origine du site —
> laquelle est fausse en production tant que l'issue #81 n'est pas traitée. Un
> chemin relatif ne dépend de rien.

### Limitation de débit et adresse du client

Le formulaire de devis accepte `NUXT_QUOTE_RATE_LIMIT_PER_HOUR` demandes par
heure et par adresse. Le compte est tenu **en base**, par un décompte des
lignes de `quote_requests` sur la dernière heure — l'index `(ip_hash,
created_at)` est là pour ça. Il vaut donc pour toutes les instances à la fois,
y compris derrière un hébergement sans serveur où chaque requête peut tomber
sur un processus neuf. Sans `DATABASE_URL`, le compte retombe en mémoire du
processus : mono-instance, et remis à zéro à chaque démarrage.

Compter puis écrire, en deux temps, ne limitait rien face à des envois
**simultanés** : tous lisaient le même compte. Les deux gestes se font donc sous
un verrou propre à l'adresse (`server/utils/verrou.ts`) — une file dans le
processus, plus un verrou PostgreSQL entre instances. Il en va de même des
tentatives de connexion à l'espace de suivi.

Encore faut-il savoir *qui* demande. `X-Forwarded-For` est un en-tête de
requête, écrit par le client : le lire sans proxy de confiance devant revient
à laisser un robot changer d'identité à chaque envoi. Les en-têtes de
plate-forme (`cf-connecting-ip`, `x-vercel-forwarded-for`…) ne valent que
derrière la plate-forme qui les réécrit.

`NUXT_SECURITY_TRUSTED_PROXY` nomme donc explicitement ce qui se trouve
devant :

| Valeur | En-tête lu | Quand |
| --- | --- | --- |
| `direct` (défaut) | aucun | Accès direct au serveur Node |
| `cloudflare` | `cf-connecting-ip` | Derrière Cloudflare |
| `vercel` | `x-vercel-forwarded-for` | Sur Vercel |
| `netlify` | `x-nf-client-connection-ip` | Sur Netlify |
| `x-forwarded-for` | `X-Forwarded-For` | Reverse proxy maison — préciser le nombre de sauts avec `NUXT_SECURITY_TRUSTED_PROXY_HOPS` |

Par défaut, seule l'adresse de la connexion TCP fait foi : prudent, mais faux
si un proxy se trouve devant sans être déclaré — tous les visiteurs partagent
alors le quota de l'adresse du proxy. **La valeur est à renseigner au
déploiement, en même temps que `DATABASE_URL`.**

Le piège anti-robot et le délai minimum de deux secondes restent en place :
ils couvrent le spam automatisé, là où la limitation vise l'abus délibéré.

### Génération entièrement statique

`npm run generate` ne produit aucun serveur Nitro : le plugin ne s'exécute pas.
Les en-têtes doivent alors être posés par l'hébergeur — fichier `_headers`
(Netlify, Cloudflare Pages), `add_header` (Nginx) — en reprenant les valeurs de
`server/utils/securityHeaders.ts`.

---

## Points à finaliser avec le client

Les anomalies techniques relevées le 2 octobre 2026 sont dans
[`docs/audit-2026-10-02.md`](docs/audit-2026-10-02.md), avec leur correctif.
Ce qui suit ne dépend pas du code mais d'informations ou de décisions
attendues de TBS.

1. **Carte de contact** — `app/pages/contact.vue` intègre une carte
   OpenStreetMap centrée sur Lomé. Remplacer les coordonnées du `bbox` par
   celles relevées à l'entrepôt d'Agôè-Démakpoè.
2. **Réseaux sociaux** — Facebook, Instagram et LinkedIn ne sont plus
   affichés : les liens pointaient sur `#`, ce qui ne menait nulle part.
   Renseigner une URL dans `SOCIAL_ACCOUNTS` (`shared/utils/siteData.ts`)
   suffit à réafficher l'entrée.
3. **Photographies** — les 34 images proviennent de la maquette (banque
   d'images). À remplacer par les photos des réalisations TBS ; les noms de
   fichiers de `public/images/` décrivent leur usage.
4. **Logo sur fond sombre** — le logo bichrome est posé sur une pastille
   blanche dans le footer. Une version monochrome claire serait plus élégante.
5. **Mentions légales** — les trois pages existent, sont pré-rendues,
   traduites, et affichent un marqueur « à compléter » visible là où
   l'information manque. Restent **douze champs** à obtenir de TBS, tous dans
   `shared/utils/legalData.ts` : capital social, RCCM, NIF, gérant, les deux
   lignes de l'hébergeur, et les six conditions de location (acompte,
   caution, annulations, casse et manquants, zone de livraison).
6. **`DATABASE_URL`** — la seule variable qui manque pour que le formulaire
   de devis enregistre quoi que ce soit. L'URL **groupée** d'un Postgres
   infogéré, puis le schéma : cf. [Mise en service](#mise-en-service). Tant
   qu'elle est vide, le formulaire répond « merci » et n'enregistre rien.
7. **`NUXT_MAIL_API_KEY`** — compte Brevo ouvert, domaine `tbstogo.com`
   vérifié (SPF + DKIM), clé `xkeysib-…` posée en production. Les trois
   autres variables d'envoi sont déjà en place. Sans la clé, la demande est
   enregistrée et journalisée, mais personne n'est prévenu.
8. **Espace de suivi des devis** — ouvert : `NUXT_ADMIN_PASSWORD` est posé en
   production, chiffré mais relisible par l'équipe dans le tableau de bord
   Vercel (Settings → Environment Variables). Il ne sert qu'avec la base :
   sans `DATABASE_URL`, la liste répond 503 et le dit en clair. Le changer
   déconnecte toutes les sessions — c'est la façon de révoquer un accès.

## Référencement

Un navigateur ne référence rien : il interroge un moteur. Chrome, Firefox,
Safari et Opera passent par **Google** ; Edge par **Bing**, qui alimente aussi
Yahoo, DuckDuckGo, Ecosia et Qwant. Être trouvé « sur tous les navigateurs »,
c'est donc être indexé par ces deux moteurs-là.

### Ce que le site fait déjà seul

- **Indexable en production** — `index, follow`, canonique sur
  `https://www.tbstogo.com`, `robots.txt` qui donne le sitemap. Une
  prévisualisation, elle, ne l'est pas.
- **Sitemap bilingue** — 68 pages, `hreflang` réciproques.
- **Données structurées** — `LocalBusiness` (adresse, téléphones, horaires,
  zone servie, offres), `WebSite` (le nom que Google affiche au-dessus des
  résultats), `FAQPage`, fils d'Ariane. Les noms alternatifs — « TBS Togo »,
  « TBS Distribution » — y sont déclarés : « TBS » seul est disputé par des
  chaînes de télévision, et ce sont ces variantes qui ramènent le site.
- **IndexNow** — à chaque compilation de production, `scripts/indexnow.mjs`
  annonce les 68 pages à Bing et aux autres moteurs du protocole. La clé est
  publiée à `/609734aabef594d912a5b1d0d076827a.txt`, comme le protocole
  l'exige ; elle n'a rien de secret. `vercel.json` fixe la commande de build à
  `npm run build` pour que le script parte à coup sûr.

### Ce qui ne peut se faire que depuis les comptes de TBS

Google ne participe pas à IndexNow, et aucun moteur ne se laisse revendiquer
sans preuve de propriété. Dans l'ordre d'efficacité :

1. **Google Search Console** — propriété de type **Domaine** `tbstogo.com`,
   vérifiée par un enregistrement TXT chez Hostinger (où sont les DNS), puis
   soumission de `https://www.tbstogo.com/sitemap_index.xml`.
2. **Bing Webmaster Tools** — « Importer depuis Google Search Console » : la
   vérification et le sitemap suivent en un clic.
3. **Fiche d'établissement Google** — c'est elle qui fait apparaître TBS dans
   le bloc cartographique ; cf. ci-dessous.
4. **Le domaine nu** — `tbstogo.com`, sans `www`, n'a aucun enregistrement A :
   le visiteur qui le tape tombe sur une erreur, et les liens qui l'emploient
   ne mènent nulle part. La valeur à poser chez Hostinger est donnée par
   Vercel (Settings → Domains), avec une redirection vers `www.tbstogo.com`.

Compter quelques jours à quelques semaines entre la soumission et l'apparition
dans les résultats.

## Référencement local

Une recherche « location chaises Lomé » ou « fournisseur matériel bureau Agôè »
se joue dans le bloc cartographique, avant la première page de résultats. Deux
choses le nourrissent : une position exacte, et une fiche d'établissement.

### Coordonnées de l'entrepôt

Elles ne sont **pas** écrites dans le code. Elles viennent de
`NUXT_PUBLIC_GEO_LATITUDE` et `NUXT_PUBLIC_GEO_LONGITUDE`, et tant qu'elles
sont vides, rien n'est publié :

| Renseignées | JSON-LD | Carte de `/contact` |
| --- | --- | --- |
| non (défaut) | pas de `geo` | cadrage de quartier, sans marqueur ni itinéraire |
| oui | `geo` avec `GeoCoordinates` | centrée à ~450 m, marqueur, bouton « Itinéraire » |

C'est un choix : une latitude approximative dans un `LocalBusiness` est reprise
telle quelle par les moteurs, affichée comme un fait, et envoie un chauffeur à
un kilomètre du portail. L'absence se corrige ; une valeur fausse se propage.

**Relevé** — sur Google Maps, clic long sur le portail de l'entrepôt : les deux
nombres s'affichent, latitude d'abord. Une valeur hors des bornes du Togo est
ignorée avec un avertissement, l'erreur la plus courante étant d'intervertir
les deux.

Le bouton « Itinéraire » pointe vers Google Maps et non OpenStreetMap : c'est
l'application de navigation installée par défaut sur les téléphones Android,
largement majoritaires au Togo.

### Fiche d'établissement Google

Gratuite, à créer et faire valider par courrier ou téléphone. Une fois l'URL
connue, `NUXT_PUBLIC_GOOGLE_BUSINESS_URL` alimente `hasMap` et `sameAs` dans le
JSON-LD — c'est ce qui relie le site à la fiche aux yeux d'un moteur.

À renseigner sur la fiche : catégories, horaires, photos, zone desservie. Et
surtout, **aligner au caractère près** la raison sociale, l'adresse et le
téléphone entre la fiche, le site et le JSON-LD : la cohérence de ces trois
informations pèse lourd dans le classement local.

Les réseaux sociaux rejoignent `sameAs` dès que `SOCIAL_ACCOUNTS`
(`shared/utils/siteData.ts`) porte une URL — les entrées à `null` sont écartées
plutôt que publiées vides.

---

---

## Vérifications

```bash
npm run typecheck
npm run build
npm run audit
```

État relevé le 7 octobre 2026, détail dans
[`docs/audit-2026-10-07.md`](docs/audit-2026-10-07.md) :

| Commande | État | Note |
| --- | --- | --- |
| `npm run lint` | ✔ | 0 erreur |
| `npm run typecheck` | ✔ | 0 erreur |
| `npm test` | ✔ | 1 014 tests, 29 suites |
| `npm run build` | ✔ | 2 185 routes pré-rendues |
| `npm run test:e2e` | ✔ | 91 parcours, bureau et mobile ; aucune erreur 500 au journal du serveur |
| `npm run audit` | ✔ | 6 dérogations motivées sur 3 paquets, aucun présent dans `.output` — cf. « Audit des dépendances » |
| Lighthouse (`lighthouserc.json`) | ✔ | performance 99–100, accessibilité 100, SEO 100 sur les quatre pages du budget |

> **Pourquoi `typescript` reste en `^5.9`.** La dépendance avait été montée en
> `^7.0.2`, que ni `vue-tsc` 3.x ni `@typescript-eslint` ne supportent encore :
> `ts-api-utils` y lisait une API interne que TypeScript 7 ne publie plus, et
> `vue-tsc` y cherchait `typescript/lib/tsc`, retiré. Lint et typecheck
> plantaient tous les deux au chargement, sans analyser un seul fichier. À
> remonter le jour où l'amont annonce TypeScript 7 — pas avant.

En-têtes de sécurité, sur le build de production :

```bash
node .output/server/index.mjs
curl -sI http://127.0.0.1:3000/ | grep -iE 'content-security|strict-transport|x-content-type|x-frame|referrer-policy|permissions-policy'
```

En ligne, viser A ou A+ sur <https://securityheaders.com> (A tant que la CSP
reste en report-only, A+ une fois passée en `enforce`).

### Le contrôle de types, sans dérogation

`npm run typecheck` appelle `nuxt typecheck`, et rien d'autre.

Il a longtemps passé par un script intermédiaire qui tolérait **une** erreur :
`TS2537` dans `NuxtPicture.vue`, une incompatibilité entre `@nuxt/image` 1.11
et les types `@unhead` livrés avec Nuxt 4. Ni `skipLibCheck` ni un `exclude`
de tsconfig ne couvraient le cas.

Cette dérogation a été écrite pour se périmer d'elle-même : le script échouait
sur toute autre erreur, **et** le jour où l'erreur tolérée disparaissait. Elle
a tenu parole. `@nuxt/image` 2.1 a corrigé la signature, le script l'a signalé
au premier passage, et il a été supprimé avec elle — `scripts/typecheck.mjs`
n'existe plus.

C'est la seule forme d'exception qui vaille : une exception muette survit à son
motif et finit par masquer de vraies erreurs.

---

## Propriété

Site réalisé pour **TBS Distribution S.A.R.L** (Agôè-Démakpoè, Lomé — Togo).
Code, contenus éditoriaux et éléments d’identité : tous droits réservés.
Les photographies issues de la maquette proviennent d’une banque d’images et
sont destinées à être remplacées par les clichés des réalisations TBS —
le cahier de tournage est dans [`docs/reportage-photo.md`](docs/reportage-photo.md).

---

## Réalisation

**Samuel by Novagraphik Visu** — conception, design et développement.

| | |
| --- | --- |
| **Auteur** | Samuel |
| **Studio** | Novagraphik Visu |
| **Métiers** | Identité visuelle · Design d’interface · Développement web |
| **Courriel** | [novagraphiksat@gmail.com](mailto:novagraphiksat@gmail.com) |
| **Dépôt** | [github.com/Nova2026-graphik](https://github.com/Nova2026-graphik) |
| **Lieu** | Lomé — Togo |

Maquette, intégration Nuxt, architecture, accessibilité, référencement,
sécurité et mise en production : **Samuel by Novagraphik Visu**.

La signature figure aussi dans le code — en tête de `nuxt.config.ts`,
`app/app.vue` et `app/assets/css/main.css`, et dans le champ `author` de
`package.json`.

<sub>© 2026 Novagraphik Visu — pour TBS Distribution S.A.R.L. Tous droits réservés.</sub>
