/**
 * TBS Distribution S.A.R.L — site vitrine
 * Agôè-Démakpoè, Lomé — Togo
 *
 * Conception et développement : Samuel by Novagraphik Visu
 */
import tailwindcss from '@tailwindcss/vite'
import {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  buildTimeSecurityOptions,
  contentSecurityPolicyHeaderName,
} from './server/utils/securityHeaders'
import { QUALITE_PHOTO, QUALITE_VIGNETTE } from './app/utils/imageSizes'
import { ROUTES_ANCIENNES_ADRESSES } from './server/utils/routesVercel'

/**
 * En-têtes de sécurité des réponses **statiques**.
 *
 * `server/plugins/security-headers.ts` les pose sur chaque réponse qui
 * traverse Nitro. Sur Vercel, les pages pré-rendues n'en traversent aucune :
 * elles sont écrites au build et servies par le CDN. Résultat mesuré en
 * production le 8 septembre 2026 — `/api/health` portait les cinq en-têtes,
 * `/` n'en portait aucun. Toute la surface qu'un navigateur interprète comme
 * du HTML était sans protection ; la seule surface protégée rendait du JSON.
 *
 * `routeRules` est la réponse : le préréglage Vercel les inscrit dans
 * `.vercel/output/config.json`, qui s'applique aux fichiers statiques. Le
 * dépôt en avait déjà la preuve — le `cache-control` des images passe par là
 * et arrive bien.
 *
 * Les valeurs sont calculées à la construction, donc lues dans
 * `process.env` : `routeRules` est figé dans la sortie du build, il ne peut
 * pas dépendre de `runtimeConfig`. Pour des pages elles-mêmes figées au build,
 * ce n'est pas une concession.
 */
function buildEnTetesStatiques(): Record<string, string> {
  // `nuxt dev` n'écrit pas de sortie statique, et X-Frame-Options casserait
  // l'iframe des DevTools : on ne pose rien hors production.
  if (process.env.NODE_ENV !== 'production') return {}

  return buildSecurityHeaders(buildTimeSecurityOptions())
}

/**
 * La CSP seule, à réserver aux documents — cf. `shouldSendContentSecurityPolicy`.
 *
 * Valeur provisoire : les empreintes des scripts et styles en ligne n'existent
 * qu'une fois les pages rendues. `modules/csp-empreintes.ts` les relève pendant
 * le pré-rendu et réécrit cet en-tête avant que la sortie ne soit figée.
 */
function buildCspStatique(): Record<string, string> {
  if (process.env.NODE_ENV !== 'production') return {}

  const options = buildTimeSecurityOptions()
  const nom = contentSecurityPolicyHeaderName(options)
  return nom ? { [nom]: buildContentSecurityPolicy(options) } : {}
}

const enTetesStatiques = buildEnTetesStatiques()

/**
 * Origine publique du site — canonique, `og:url`, sitemap, `robots.txt`,
 * `@id` du JSON-LD et alternances de langue.
 *
 * Elle était écrite en dur à cinq endroits, sur un domaine qui **ne résolvait
 * pas** : mesure faite le 8 septembre 2026, `www.tbs-distribution.tg` renvoyait
 * `Could not resolve host`. Le site se déclarait donc canonique vers le vide
 * tout en demandant à être indexé — la pire combinaison possible, puisque le
 * moteur consolide vers une adresse morte au lieu de garder celle qui répond.
 *
 * Trois sources, dans cet ordre :
 *
 *  1. `NUXT_PUBLIC_SITE_URL` ou `NUXT_SITE_URL` — une valeur explicite
 *     l'emporte toujours, y compris pour revenir en arrière ;
 *  2. `VERCEL_PROJECT_PRODUCTION_URL` — l'origine de **production** connue de
 *     la plate-forme. Ce n'est pas `VERCEL_URL`, qui change à chaque
 *     déploiement et ferait une canonique différente par build. Sur un
 *     déploiement de prévisualisation, elle désigne bien la production, ce qui
 *     est exactement ce qu'une canonique doit dire ;
 *  3. le domaine visé, à défaut.
 *
 * La conséquence utile : le jour où le domaine est rattaché au projet Vercel,
 * la variable de la plate-forme le nomme, et le site se corrige tout seul.
 *
 * C'est fait : le projet Vercel sert `www.tbstogo.com`, et le dernier recours
 * a suivi. Il reste un recours, pas une valeur de travail — `NUXT_PUBLIC_SITE_URL`
 * est renseigné en production, précisément pour ne pas dépendre d'une variable
 * de plate-forme pour une canonique.
 */
function resoudreOrigine(): string {
  const explicite = process.env.NUXT_PUBLIC_SITE_URL || process.env.NUXT_SITE_URL
  if (explicite) return explicite.replace(/\/+$/, '')

  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL
  if (production) return `https://${production.replace(/\/+$/, '')}`

  return 'https://www.tbstogo.com'
}

const ORIGINE = resoudreOrigine()
const enTetesDocuments = { ...enTetesStatiques, ...buildCspStatique() }

export default defineNuxtConfig({

  modules: [
    '@nuxt/image',
    '@nuxt/fonts',
    '@nuxt/content',
    '@nuxt/eslint',
    '@nuxtjs/i18n',
    '@vueuse/nuxt',
    '@nuxtjs/sitemap',
    '@nuxtjs/robots',
  ],
  devtools: { enabled: true },

  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      titleTemplate: '%s · TBS Distribution',
      /**
       * Jeu d'icônes complet — fabriqué depuis le logo par
       * `node scripts/generate-icons.mjs`, et versionné dans `public/`.
       * L'ICO couvre 16, 32 et 48 px pour les onglets et les favoris ; le PNG
       * de 96 px sert les écrans à forte densité ; le SVG est préféré par les
       * navigateurs modernes, qui l'affichent net à toute taille ; `mask-icon`
       * est l'icône épinglée de Safari, monochrome par contrat ;
       * `apple-touch-icon` évite
       * qu'iOS ne mette une capture de la page sur l'écran d'accueil ; le
       * manifeste rend l'installation possible sous Android.
       */
      link: [
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', href: '/favicon-96.png', sizes: '96x96' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
        { rel: 'mask-icon', href: '/mask-icon.svg', color: '#2E78C0' },
        { rel: 'manifest', href: '/site.webmanifest' },
        { rel: 'canonical', href: ORIGINE },
      ],
      meta: [
        // Marine de la charte (`--tbs-ink`) : barre du navigateur sur mobile.
        { name: 'theme-color', content: '#16304d' },
        { name: 'apple-mobile-web-app-title', content: 'TBS' },
        { name: 'format-detection', content: 'telephone=no' },
      ],
    },
    pageTransition: { name: 'page', mode: 'out-in' },
  },

  css: ['~/assets/css/main.css'],

  site: {
    url: ORIGINE,
    name: 'TBS Distribution S.A.R.L',
  },

  /**
   * Public values are inlined in the client bundle. Everything secret
   * (DATABASE_URL, SMTP…) stays in the private half and is read only from
   * Nitro server routes.
   */
  runtimeConfig: {
    databaseUrl: '',
    notifyEmail: '',
    /**
     * Envoi des notifications de devis — cf. `server/utils/mailer.ts`.
     * `provider` : `resend` ou `brevo`. Sans `apiKey`, l'envoi est simplement
     * désactivé : la demande reste enregistrée et journalisée.
     * Le domaine de `from` doit être vérifié chez le prestataire.
     */
    mail: {
      provider: 'resend',
      apiKey: '',
      from: 'TBS Distribution <devis@tbstogo.com>',
    },
    quoteRateLimitPerHour: '10',
    /**
     * Espace de suivi des devis — cf. `server/utils/adminSession.ts`.
     * Vide : `/admin` et `/api/admin/*` répondent 404. Un déploiement qui
     * oublie la variable n'ouvre pas un accès libre aux demandes.
     */
    admin: {
      password: '',
    },
    /**
     * En-têtes de sécurité — cf. `server/utils/securityHeaders.ts`.
     * `cspMode` : `enforce` (défaut, la CSP bloque) ou `report-only`.
     * `cspScriptHashes` / `cspStyleHashes` : empreintes **supplémentaires**,
     * rarement utiles — celles des pages sont relevées seules à chaque build
     * (`modules/csp-empreintes.ts`), et inscrites dans `cspBuild*`.
     */
    security: {
      cspMode: 'enforce',
      cspScriptHashes: '',
      cspStyleHashes: '',
      cspBuildScriptHashes: '',
      cspBuildStyleHashes: '',
      /**
       * Ce qui se trouve devant l'application, et donc quel en-tête peut être
       * cru pour identifier le client — cf. `server/utils/clientIp.ts`.
       * `direct` (défaut) : aucun en-tête n'est lu, seule l'adresse de la
       * connexion fait foi. Sinon `cloudflare`, `vercel`, `netlify`, ou
       * `x-forwarded-for` avec le nombre de proxys de confiance.
       *
       * Sur Vercel, `direct` ne verrait que l'adresse du proxy : les dix
       * demandes de devis par heure et par IP deviendraient dix pour la
       * planète entière, sans que rien ne le signale. La plate-forme se
       * détecte à la construction, le défaut suit — `NUXT_SECURITY_TRUSTED_PROXY`
       * reste prioritaire pour tout autre hébergement.
       */
      trustedProxy: process.env.VERCEL ? 'vercel' : 'direct',
      trustedProxyHops: '1',
    },
    public: {
      siteUrl: ORIGINE,
      siteName: 'TBS Distribution S.A.R.L',
      phonePrimary: '+22890108510',
      phoneSecondary: '+22897800880',
      whatsapp: '22890108510',
      /**
       * Adresse professionnelle, sur le domaine du site : c'est elle que le
       * bandeau, le menu, les pages légales et le JSON-LD annoncent. L'adresse
       * Gmail reste joignable, en seconde ligne, comme le second téléphone.
       */
      email: 'contact@tbstogo.com',
      emailSecondary: 'tbstogo228@gmail.com',
      address: 'Agôè - Démakpoè, Lomé, Togo',
      /**
       * Mesure d'audience — cf. `shared/utils/analytics.ts`.
       * `provider` : `plausible`, `umami` ou `vercel`, tous sans cookie, donc
       * sans bandeau de consentement. Vide : rien n'est chargé, aucune requête
       * ne part, et la politique de confidentialité l'annonce en conséquence.
       * `host` alimente aussi la CSP (inutile pour `vercel`, servi par le site).
       *
       * Construit sur Vercel (`VERCEL=1`, posé par la plateforme), le site
       * mesure son audience avec Vercel Web Analytics sans rien configurer :
       * les pages vues se lisent dans l'onglet « Analytics » du projet. En
       * local, en CI et dans les parcours Playwright, rien ne s'allume.
       * `NUXT_PUBLIC_ANALYTICS_PROVIDER` l'emporte toujours.
       */
      analytics: {
        provider: process.env.VERCEL ? 'vercel' : '',
        host: '',
        siteId: '',
      },
      /**
       * Coordonnées de l'entrepôt, à relever sur place — cf.
       * `app/utils/businessLocation.ts`. Laissées vides tant que le relevé
       * n'a pas eu lieu : le JSON-LD n'annonce alors aucune position, et la
       * carte de `/contact` reste sur son cadrage de quartier. Une latitude
       * approximative publiée comme un fait vaut moins que rien.
       */
      geoLatitude: '',
      geoLongitude: '',
      /** Fiche d'établissement Google, une fois créée et validée. */
      googleBusinessUrl: '',
    },
  },

  /**
   * Cache des images. Les URL `/_ipx/` portent format, qualité et dimensions
   * dans leur chemin : elles sont adressées par leur contenu, donc immuables
   * par construction — exactement comme les fichiers hachés de `/_nuxt/`.
   * Les originaux de `/images/` gardent un nom fixe : un an serait un piège,
   * trente jours laissent une purge possible.
   */
  routeRules: {
    /**
     * En-têtes de sécurité — cf. `buildEnTetesStatiques()` en tête de fichier.
     *
     * Chaque règle porte les siens, sans compter sur `/**` pour compléter :
     * dans la table de routage produite pour Vercel, une règle d'asset qui
     * correspond **arrête** le routage, et `/(.*)` n'est jamais atteint. Le
     * vérifier vaut mieux que le supposer — `.vercel/output/config.json` le
     * montre en clair.
     *
     * La CSP ne va qu'aux documents : un navigateur l'ignore sur une réponse
     * qui n'en est pas un, et c'est déjà la règle que suit le plugin Nitro
     * (`shouldSendContentSecurityPolicy`). Deux points d'application, une
     * seule politique.
     */
    '/**': { headers: enTetesDocuments },
    '/admin/**': { prerender: false },
    '/_ipx/**': {
      headers: { ...enTetesStatiques, 'cache-control': 'public, max-age=31536000, immutable' },
    },
    '/images/**': {
      headers: { ...enTetesStatiques, 'cache-control': 'public, max-age=2592000' },
    },
    // Textes du site : l'adresse porte l'empreinte de leur contenu. Ils étaient
    // revalidés à chaque page, qui attend leur arrivée pour devenir interactive.
    '/_i18n/**': {
      headers: { ...enTetesStatiques, 'cache-control': 'public, max-age=31536000, immutable' },
    },
  },

  future: { compatibilityVersion: 4 },

  experimental: {
    payloadExtraction: true,
  },
  compatibilityDate: '2025-07-15',

  nitro: {
    compressPublicAssets: { gzip: true, brotli: true },

    /**
     * Durée maximale d'une fonction sur Vercel : 30 s.
     *
     * Le pire cas légitime est l'envoi d'un devis — base qui se réveille
     * (10 s de délai de connexion au plus), puis les e-mails, plafonnés à 8 s
     * chacun et partis en parallèle : une vingtaine de secondes. Sans plafond,
     * une requête bloquée tiendrait jusqu'à la limite de la plate-forme,
     * facturée à la durée, et le visiteur attendrait d'autant. Le formulaire,
     * lui, rend la main à 30 s.
     */
    vercel: {
      functions: { maxDuration: 30 },
      // Anciennes adresses : vers la fonction, avant le CDN — cf. l'en-tête
      // de `server/utils/routesVercel.ts`.
      config: { routes: ROUTES_ANCIENNES_ADRESSES },
    },

    /**
     * Anonymisation des demandes de devis expirées, chaque nuit à 3 h.
     * Le planificateur est fourni par le préréglage Node ; sur une plate-forme
     * sans cron intégré, déclencher `quotes:anonymise` depuis le cron maison.
     */
    experimental: { tasks: true },
    scheduledTasks: { '0 3 * * *': ['quotes:anonymise'] },

    prerender: {
      crawlLinks: true,
      /**
       * L'optimiseur d'images de Vercel n'existe qu'à l'exécution : le
       * crawler qui suit les `src` des pages y récolte autant de 404, et le
       * build s'arrête sur « Exiting due to prerender errors ». Ces URL sont
       * servies par la plate-forme, elles n'ont rien à faire dans le rendu
       * anticipé.
       */
      ignore: ['/_vercel/image'],
      routes: [
        '/',
        '/services',
        '/galerie',
        '/a-propos',
        '/contact',
        '/faq',
        '/mentions-legales',
        '/conditions-de-location',
        '/confidentialite',
        '/conseils',
        // Les articles sont découverts par `crawlLinks` depuis le sommaire.
      ],
    },
  },

  vite: {
    plugins: [tailwindcss()],
  },

  typescript: {
    strict: true,
    typeCheck: false,
  },
  /**
   * `/sitemap.xml` : redirection **permanente** vers l'index.
   *
   * Le site étant bilingue, `@nuxtjs/sitemap` produit un index et deux
   * sitemaps (`fr-TG.xml`, `en.xml`) ; `/sitemap.xml` n'existe pas en propre,
   * et le module y pose lui-même une redirection — en 307, c'est-à-dire
   * « temporaire ». Elle ne l'est pas : tant que le site reste bilingue,
   * l'adresse ne reviendra pas. Une 301 dit la vérité, et transmet le
   * capital de l'ancienne adresse plutôt que de le retenir.
   *
   * Le réglage passe par ce hook et non par `routeRules` : le module écrit
   * `nuxt.options.nitro.routeRules['/sitemap.xml']` dans son propre `setup`,
   * donc **après** la lecture de ce fichier, et écrasait la règle. Vérifié
   * dans `.vercel/output/config.json` et sur le serveur Nitro.
   */
  hooks: {
    'nitro:config': (nitroConfig) => {
      nitroConfig.routeRules ??= {}
      nitroConfig.routeRules['/sitemap.xml'] = {
        redirect: { to: '/sitemap_index.xml', statusCode: 301 },
      }

      /**
       * Optimiseur d'images de Vercel : n'accepter que ce que le site demande.
       *
       * Sans ces deux listes, que `@nuxt/image` ne sait pas transmettre, il
       * traite toute photo du site à toute qualité de 1 à 100. N'importe qui
       * pouvait donc épuiser le quota mensuel en quelques milliers de requêtes.
       * Le total permis reste supérieur au quota : le repli de
       * `app/plugins/images-secours.client.ts` couvre ce qui passe encore.
       */
      const images = nitroConfig.vercel?.config?.images
      if (images) {
        Object.assign(images, {
          qualities: [QUALITE_VIGNETTE, QUALITE_PHOTO],
          localPatterns: [{ pathname: '^/images/.*$', search: '' }],
        })
      }
    },
  },

  /**
   * Le module fournit la configuration Vue + TypeScript adaptée à
   * l'arborescence du projet ; `eslint.config.mjs` l'étend à la racine.
   * `stylistic` active le formatage dans ESLint : une seule chaîne d'outils,
   * pas de Prettier à tenir en parallèle.
   */
  eslint: {
    config: {
      stylistic: {
        indent: 2,
        quotes: 'single',
        semi: false,
        commaDangle: 'always-multiline',
      },
    },
  },

  fonts: {
    families: [
      { name: 'Cormorant Garamond', provider: 'google', weights: [300, 400, 500], styles: ['normal', 'italic'] },
      { name: 'Jost', provider: 'google', weights: [300, 400, 500], styles: ['normal'] },
    ],
    defaults: { subsets: ['latin', 'latin-ext'] },
  },

  /**
   * Français par défaut, anglais sous `/en/`.
   *
   * `prefix_except_default` garde les URL françaises inchangées — aucune
   * redirection, aucun lien cassé, aucun capital de référencement perdu.
   *
   * La détection par la langue du navigateur est **désactivée**. Elle
   * enverrait un moteur d'indexation ou un visiteur francophone en voyage sur
   * une version qu'il n'a pas demandée, et rendrait le pré-rendu non
   * déterministe. Le choix passe par le sélecteur du bandeau supérieur, qui
   * est explicite et se voit.
   *
   * Seules les trois pages légales n'existent qu'en français : elles engagent
   * la société au regard du droit togolais, et une traduction non relue par un
   * juriste serait une prise de risque, pas un service. La rubrique Conseils,
   * longtemps francophone pour la même raison d'économie, est désormais
   * traduite — ses sept articles ont leur version anglaise dans
   * `content/en/conseils/`.
   */
  i18n: {
    defaultLocale: 'fr',
    strategy: 'prefix_except_default',
    locales: [
      { code: 'fr', language: 'fr-TG', name: 'Français', file: 'fr.json', dir: 'ltr' },
      { code: 'en', language: 'en', name: 'English', file: 'en.json', dir: 'ltr' },
    ],
    // Le chargement à la demande des fichiers de langue est le défaut en v10.
    detectBrowserLanguage: false,
    baseUrl: ORIGINE,
  },

  image: {
    /**
     * Sans `provider` explicite, `@nuxt/image` devine la plate-forme, et ne
     * devine pas la même chose d'un build à l'autre : un déploiement a servi
     * des URL `/_ipx/…`, le suivant des `/_vercel/image?…`. Or le pré-rendu
     * échoue sur les secondes — elles n'existent qu'à l'exécution — et le
     * build casse sans qu'une seule ligne du dépôt ait changé.
     *
     * Sur Vercel on prend donc l'optimiseur natif de la plate-forme, qui
     * dispense la fonction d'embarquer `sharp` ; ailleurs, IPX, qui tourne
     * dans le processus et sert aussi `nuxt dev`.
     */
    provider: process.env.VERCEL ? 'vercel' : 'ipx',
    /**
     * Pas de `quality` globale : `<NuxtImg>` la transmet à chaque image, où
     * elle l'emporte sur celle du préréglage. Toutes les images sortaient ainsi
     * à 74, vignettes comprises. En échange, chaque image doit porter un
     * `preset` ou un `quality` — `tests/unit/images.spec.ts` y veille —, faute
     * de quoi Vercel la servirait à 100.
     */
    format: ['webp'],
    /**
     * Largeurs ajoutées aux points de rupture. L'optimiseur de Vercel ne sert
     * que les largeurs déclarées ici et arrondit à la suivante : sans elles,
     * une vignette de 42 px partait en 640 px de large. IPX, en local, sert
     * n'importe quelle largeur — rien ne s'y voyait.
     */
    screens: { vignette: 96, carte: 384 },
    presets: {
      // Sur une vignette rendue à ~300 px de large, la différence avec une
      // photo est indiscernable, et le fichier perd plus du quart de son poids.
      card: { modifiers: { format: 'webp', quality: QUALITE_VIGNETTE } },
      hero: { modifiers: { format: 'webp', quality: QUALITE_PHOTO } },
    },
  },

  /**
   * L'espace de suivi est privé : ni indexé, ni pré-rendu. `noindex` double la
   * garde d'authentification — une page protégée qui fuit dans un index reste
   * une fuite d'information.
   */
  robots: {
    disallow: ['/admin'],
  },

  sitemap: {
    autoLastmod: true,
    exclude: ['/admin', '/admin/**'],
    /**
     * Les articles de la rubrique Conseils ne sont pas des routes déclarées :
     * sans cette source, un article publié n'entrerait au sitemap qu'une fois
     * découvert par un lien. Cf. `server/api/__sitemap__/urls.get.ts`.
     */
    sources: ['/api/__sitemap__/urls'],
  },
})
