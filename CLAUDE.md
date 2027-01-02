# Pétanque Tournament Manager

Application web mobile-first de gestion de parties et de tournois de
pétanque, destinée au grand public (joueurs d'abord, clubs à terme).
Persistance Supabase, auth magic link et Google OAuth.

Pour la vision produit, le périmètre fonctionnel et les règles métier,
voir `references/cahier_des_charges.md`. Le présent CLAUDE.md reste la
référence technique opérationnelle.

## Stack

- Nuxt 4 en mode SPA (`ssr: false`)
- Vue 3 + TypeScript strict
- **Nuxt UI v4** (lib de composants) — Tailwind CSS v4 + Reka UI sous le capot
- Pinia (state)
- Vitest (tests unitaires)
- Supabase (Postgres + auth magic link, persistance active)
- Zod (validation formulaires, intégré avec UForm)
- Vercel (déploiement cible)

## Authentification

Providers actifs :

- Magic link email (via Resend, en attente de vérification de
  domaine — actuellement limité à l'adresse personnelle vérifiée)
- Google OAuth (mode Testing, max 100 test users, suffisant pour
  le projet)

Pages :

- `/login` : formulaire email + bouton Google
- `/confirm` : callback commun aux deux providers (PKCE)

Pages légales, lisibles sans compte et hors du layout par défaut (il afficherait
l'écran de première connexion à leur place) : `/conditions` et
`/donnees-personnelles`. Une nouvelle donnée gardée, un nouveau prestataire ou une
nouvelle durée demande de corriger la seconde.

Secrets :

- Client Secret Google : uniquement dans Supabase Dashboard.
  Jamais dans le code, `.env`, `NUXT_PUBLIC_*`, ni dans un prompt.
- `service_role` key Supabase : non utilisée dans ce projet. Ne
  JAMAIS l'introduire côté frontend ni côté repo.
- Seules `NUXT_PUBLIC_SUPABASE_URL` et `NUXT_PUBLIC_SUPABASE_KEY`
  (clé anon/publishable) vivent dans le frontend.

Manual linking : volontairement DÉSACTIVÉ côté Supabase. Si un
user se connecte avec le même email via magic link puis Google,
le comportement attendu est que Supabase associe automatiquement
les identités lorsque les conditions d'email vérifié sont réunies.
Ce comportement doit être vérifié manuellement dans Supabase
Dashboard. Ne pas activer `enableManualLinking` pour l'instant.

## UI — Nuxt UI v4

- **Toujours utiliser les composants Nuxt UI** (`UButton`, `UInput`, `UCard`,
  `UModal`, `UTable`, `UForm`, etc.) plutôt que de recoder en HTML+Tailwind.
- Si un composant Nuxt UI n'existe pas pour le besoin → composant maison
  dans `/components`, en réutilisant les classes Tailwind cohérentes.
- Accessibilité (ARIA, focus, clavier) gérée automatiquement par Nuxt UI.
  Ne pas réimplémenter à la main sauf cas spécifique.
- `<UApp>` wrap la racine dans `app.vue` (requis pour toasts, modals
  programmatiques).
- Theming : utiliser `app.config.ts` pour personnaliser couleurs et tokens,
  pas de surcharge CSS sauvage.
- Doc : https://ui.nuxt.com

### Audit Nuxt UI avant de coder un composant

- Avant de proposer ou de coder un nouveau composant maison, **audit
  obligatoire** des composants Nuxt UI v4 existants (`UAvatar`, `UUser`,
  `UCard`, `UEmpty`, `UBadge`, etc.).
- Ne recoder à la main que si le composant Nuxt UI n'existe vraiment pas
  ou ne couvre vraiment pas le besoin.
- Documenter ce que Nuxt UI fait déjà (initiales auto sur `UAvatar`
  quand `alt` est fourni, etc.) plutôt que de réimplémenter.

## Charte graphique — « Atelier »

Mode clair forcé (le dark mode est supprimé). Fond gris clair, grands blocs blancs très arrondis, sans ombre ni contour, texte presque noir, orange du cochonnet pour l'action principale. Un seul écran est noir : le podium, dit « de nuit », et l'image partagée qui le reprend.

Refonte appliquée en janvier 2027, en six étapes : https://claude.ai/artifact/78XGKWemfWsqEJq2dv11f8 (maquettes : https://claude.ai/artifact/EDmiQxS8J7w96w7nk5gXEm).

### Police

Une seule famille, **Bricolage Grotesque** (`--font-sans`, utilisée par défaut). Titres en `font-bold` avec `tracking-[-0.03em]`, libellés en `font-semibold`. Pas de capitales ni de lettres espacées. Scores et colonnes de chiffres : `tabular-nums`.

### Couleurs de marque = tokens sémantiques Nuxt UI

Mappées sur les rôles sémantiques dans `app/app.config.ts` (ne pas les redéfinir ailleurs), avec leur rampe complète (50→950) dans `main.css` :

- **primary = flame (orange)** — deux usages à ne pas mélanger. Aplat : `bg-primary-500` (`#FF5A1F`), toujours avec un texte `primary-950` ou `--pk-ink`, jamais blanc. Texte et icône sur fond clair : `text-primary`, qui vaut le 700 (`#B93A08`), seul lisible.
- **secondary = gold (doré) `#E2B45A`** — première place (pastille du journal de bord) et confettis du podium, rien d'autre.
- **success = green** — messages de réussite.
- **error = danger `#B23B45`** — erreurs, suppression.

**Ne jamais créer de tokens `--pk-*`** qui dupliqueraient ces rôles.

### Surfaces et textes = variables `--pk-*` (dans `main.css`)

À utiliser via `bg-(--pk-…)` / `text-(--pk-…)` :

- `--pk-page: #E9ECEB` (fond) · `--pk-card: #FFFFFF` (cartes, champs) · `--pk-track: #D8DDDB` (rail des onglets, élément éteint)
- `--pk-ink: #171A1C` (texte, et fond de ce qui est choisi ou en tête) · `--pk-subtle: #5A6167` (texte secondaire)
- Podium de nuit seulement : `--pk-night` · `--pk-night-card` · `--pk-on-night` · `--pk-on-night-subtle`

### Rayons (tokens)

`--pk-r-panel: 32px` (grand bloc, fenêtre) · `--pk-r-card: 24px` (carte, ligne) · `--pk-r-md: 20px` (bouton, champ) · `--pk-r-sm: 16px` (petit élément). Pas d'ombre, sauf sur ce qui flotte (menus, fenêtres, toasts).

### Boutons, champs, fenêtres

Leur forme est donnée **une seule fois**, dans `app/app.config.ts`. Un écran choisit `color`, `variant` et `size`, puis la mise en page (marges, largeur) ; il ne redonne ni couleur, ni rayon, ni taille de texte.

- `color="primary"` — l'action principale de l'écran, orange. Une seule par écran, sauf dans une liste.
- `color="neutral"` — bouton noir, pour l'autre action importante (« Terminer le tournoi », « Valider le score »).
- `variant="ghost"` — annuler, action discrète. `variant="dashed"` — ajouter (« Ajouter une équipe »).
- `color="light"` — bouton blanc, sur l'écran de nuit.
- `size="xl"` (56 px, boutons et champs d’un écran de création) pour l'action principale, `lg` (52 px) dans une fenêtre, `md` (44 px) ailleurs.

Contrôles à forme fixe (boutons ronds blancs et onglets de l'en-tête, boutons +/− du score) = `<button>` natifs.

Choix sélectionné (`CarteSelection`) : contour intérieur noir de 3 px et coche. Onglets (`AppHeader`, `FiltrePilules`) : rail gris, onglet actif blanc.

### Créer, une question par écran

- Créer un tournoi (`tournaments/new.vue`) et noter un match libre (`free-matches/new.vue`) montrent une seule question par écran (`EtapeParcours`). L'en-tête porte la barre d'avancement ; sa flèche revient à la question d'avant.
- Toucher une réponse passe à la suite (`ReponsesAuChoix`) ; un texte attend « Continuer ». Rien n'est coché d'avance, sauf le jour et la visibilité d'un match libre, modifiables depuis l'écran du score (`ReponseModifiable`).
- La question ouverte est dans l'adresse (`?etape=`, `useStepByStep`), pour que le geste de retour du téléphone fonctionne. Les réponses restent en mémoire : une page rechargée reprend au début. On ne saute pas une question sans réponse (`app/utils/step-by-step.ts`).
- Les équipes s'ajoutent ensuite, sur la page du tournoi. La modification d'un tournoi reste un formulaire complet (`TournamentForm`).

### Navigation : la barre du bas

- `BarreOnglets` : Accueil, « + », Profil. Le « + » ouvre « Créer » (tournoi ou match libre) ; l'accueil ne porte donc pas de bouton de création, sauf celui du premier tournoi (`CartePremierTournoi`).
- Elle n'est montrée que sur l'accueil et sur son propre profil (`mainTabOf`, `app/utils/main-navigation.ts`). Les autres écrans ont la flèche de retour.

### Page d'un tournoi

Un brouillon n'a pas d'onglets, seulement ses équipes. Ensuite : « En jeu » (la manche à jouer, `listMatchesToPlayNow`, puis le classement ; l'onglet s'appelle « Classement » une fois terminé), « Matchs », « Équipes ».

### Profil, amis, match libre

- Un titre n'est écrit qu'une fois, dans l'en-tête. Les gestes rares (retirer un ami, bloquer, signaler) sont dans son menu « ⋯ », sur le profil du joueur.
- Un joueur se montre par `UAvatar` (initiale), jamais par une photo.
- À l'écran, un match hors tournoi s'appelle « Match libre », jamais « Simple partie ». Celui qui le note est toujours dans le camp A, « Mon équipe ».

### Illustrations

Images 3D sur fond transparent dans `app/assets/illustrations/`, une par type de tournoi (`useTournamentIllustration`). `podium-nuit.webp` a son propre fond noir : elle ne sert qu'au podium de nuit et à l'image partagée. Elles sont décoratives (`alt` vide) et ne viennent jamais des utilisateurs.

### Composants maison

`AppHeader`, `BarreOnglets`, `StatutBadge`, `CarteTournoi`, `CarteTournoiEnCours`, `CartePremierTournoi`, `TuileCreation`, `EtapeParcours` (une question du parcours), `ReponsesAuChoix`, `ReponseModifiable`, `ChoixJour`, `ChampJour`, `CarteEquipe`, `BlocScore` et `SaisieScore` (saisie ; `is-compact` dans un match libre), `ScoreboardEquipe` (un match dans une liste), `CarteMatchsAJouer`, `TableauClassement` (+ `LigneClassement`), `CarteSelection`, `LigneJoueur` (un joueur et son action), `CarteJournal` (une ligne du journal de bord), `GoogleLogo`, `PremiereConnexion`, `PageLegale`, `LiensLegaux`, `ConfettisPodium`. **Audit Nuxt UI obligatoire avant tout nouveau composant maison.**

### Règles de couleur transverses

- Écart de points : en noir, avec son signe (`formatPointDifference`).
- Vainqueur d'un match : bloc orange (saisie du score, page d'un match libre).
- Première place du classement : ligne noire, texte blanc.
- Une seule source par couleur : le rôle sémantique s'il existe ; un `--pk-*` seulement pour une surface ou un texte ; nouveau token seulement après validation.

### Mobile-first

- Layouts en colonne unique sur mobile
- Boutons full-width (w-full)
- Touch targets min 44px
- Pas de hover-only — tout au tap
- Texte min 14px

## Design system de référence

Le dossier `/references/design-system/` contient un design system
complet généré séparément (Claude Design) :

- `petankup-design/README.md` — direction artistique, tonalité,
  vocabulaire métier, fundamentals visuels
- `petankup-design/colors_and_type.css` — tokens canoniques
- `petankup-design/preview/` — previews HTML des composants
- `petankup-design/ui_kits/petankup-mobile/` — UI kit mobile
  pixel-perfect en JSX (référence pour la mise en page)

⚠️ **Dette consignée (2026-09-09)** : le `README.md` du design system
affirme que l'application est « privée … entre amis » et qu'elle n'a
« pas de backend » (persistance localStorage). Les deux sont faux —
application destinée au grand public, persistance Supabase. Fichier
généré, non corrigé : `CLAUDE.md` et `references/cahier_des_charges.md`
font foi sur le produit et la stack.

### Règles d'usage

1. **Référence uniquement, pas de copier-coller.** Le code JSX du UI
   kit ne doit JAMAIS être copié dans le code Nuxt. Il sert à voir
   l'intention visuelle, pas à fournir le code.
2. **En cas de contradiction**, `CLAUDE.md` (Charte graphique) fait
   foi sur les couleurs et tokens. Le design system fait foi sur
   la tonalité, le vocabulaire métier et la composition d'écrans.
3. **Vocabulaire métier obligatoire** : Tournoi, Équipe, Match,
   Manche, Classement, Podium, Brouillon, En cours, Terminé.
   Voir `references/design-system/petankup-design/README.md`
   section "Content fundamentals".
4. **Pas d'emoji dans l'UI produit.**
5. **Aucun fichier ne doit être créé ou modifié dans `/references/`.**
   C'est un dossier en lecture seule pour le développement. Seul le
   cahier des charges s'y révise, par des tickets documentaires.

## Variables d'environnement

Définies dans `.env` (gitignored) :

- `NUXT_PUBLIC_SUPABASE_URL` — URL du projet Supabase (ex :
  `https://xxx.supabase.co`)
- `NUXT_PUBLIC_SUPABASE_KEY` — clé publique anon du projet (legacy JWT,
  pas la nouvelle clé `sb_publishable_*`)

`.env.example` est versionné et liste les variables attendues.

Le préfixe `NUXT_PUBLIC_` est requis (convention `runtimeConfig` Nuxt).
Les variables `SUPABASE_URL` et `SUPABASE_KEY` sans préfixe sont
supportées en fallback mais à éviter.

## Migrations Supabase

- Migrations versionnées dans `supabase/migrations/`, format timestampé
  `YYYYMMDDHHMMSS_<nom>.sql`.
- Source de vérité : Git. Pas d'éditions DDL hors fichier de migration
  committed.
- Workflow :
  1. Éditer ou créer une migration dans `supabase/migrations/`
  2. Commit
  3. Appliquer avec `npx supabase db push`
  4. Régénérer les types : `npm run gen:types`

## Commandes

- `npm run dev` — serveur de développement
- `npm run build` — build production
- `npm run test` — tests Vitest
- `npm run typecheck` — vérification TypeScript : l'app (`nuxt typecheck`),
  puis les tests unitaires (`tests/tsconfig.json`, projet dédié hors du
  chemin de build)
- `npm run gen:types` — régénère les types TS depuis le schéma Supabase

## Décisions d'architecture (ne pas remettre en cause sans demander)

1. **SPA only** — `ssr: false` dans `nuxt.config.ts`. Pas de SSR, pas de SSG.
2. **Pattern Repository** — les stores Pinia n'accèdent JAMAIS directement à
   la base de données. Tout passe par une interface `TournamentRepository`.
   `SupabaseRepository` est l'implémentation active.
3. **Persistance Supabase** — Postgres avec RLS appliquée sur toutes les
   tables applicatives. La visibilité d'un tournoi suit trois cas : owner,
   membre invité, ou tournoi public. Les autorisations transverses
   (équipes, matchs, joueurs d'équipe, membres) passent par des helpers
   privés `SECURITY DEFINER` dans le schéma `private`, exposés au besoin
   par des wrappers publics `SECURITY INVOKER`, avec grants explicites
   par colonne plutôt que `GRANT ALL`. Migrations versionnées dans
   `supabase/migrations/`, idempotentes (`DO/EXCEPTION`, `IF EXISTS`),
   `search_path=''` enforced.
4. **Auth magic link + Google OAuth** — magic link email (via Resend) et
   Google OAuth. La page `/confirm` est le callback PKCE commun aux deux
   providers. Pas de password, pas d'auth anonyme.
5. **Deux formats de tournoi : round-robin, et poules + phase finale** —
   l'organisateur choisit à la création. Les règles du second sont dans
   `docs/spec_poules_phase_finale.md`. Aucun autre format.
6. **IDs : UUID v4 client** via `crypto.randomUUID()`. Pas d'auto-increment.
7. **Dates : strings ISO** dans tous les types et la persistance. Jamais
   d'objet `Date` stocké.
8. **`ownerId: string | null` sur `Tournament`** — peuplé via
   `useSupabaseUser().value.sub` dans le store, mappé vers `owner_id`
   côté DB. `null` seulement quand l'organisateur a supprimé son compte, donc
   sur un tournoi Terminé (contrainte en base).

### Repository : écritures explicites

- Pas d'`upsert` aveugle dans le repository : une écriture est soit une
  création, soit une mise à jour, jamais un mélange spéculatif des deux.
  (Convention généralisée après un bug réel : la phase INSERT spéculative
  d'un upsert déclenchait une CHECK constraint Postgres `23514` sur un
  tournoi terminé.)
- Pour chaque opération de persistance, deux méthodes distinctes :
  `create*` (`INSERT`) et `update*` (`UPDATE` avec `.eq('id')`).
- Mappers domain → DB séparés pour la création et pour la mise à jour
  (le mapper update n'inclut que les colonnes mutables).
- Critère de complétude : `grep -R "\.upsert(" app/repositories/` doit
  retourner vide.
- Toute écriture directe `UPDATE` / `DELETE` sans relecture demande le
  nombre de lignes touchées (`{ count: 'exact' }`) et lève
  `WriteRefusedError` si ce n'est pas exactement une : une règle d'accès
  qui refuse ne lève pas, elle filtre, et la base répond « succès, zéro
  ligne ». Les écrans annoncent ce refus via `useWriteRefusedFeedback`
  (jamais `showError`) puis rechargent l'objet affiché. Pas de comptage
  ailleurs : un `UPDATE … RETURNING` relu par `.single()` lève de lui-même
  sur zéro ligne, les `INSERT` lèvent (`WITH CHECK`), les RPC lèvent leurs
  codes typés ou sont idempotentes par conception (retrait d'un membre,
  d'un ami).

## Auth

### Flow magic link

1. User saisit email sur `/login` → `signInWithOtp`
2. Mail reçu avec un lien `?code=<uuid>`
3. Clic ouvre `/confirm?code=...` (configuré dans `redirectOptions.callback`)
4. Le SDK Supabase auto-échange le code PKCE et écrit la session en
   localStorage
5. Watcher de `confirm.vue` détecte la session et redirige vers la page
   demandée avant la connexion (retenue par le module via
   `saveRedirectToCookie`, lue par `usePathAfterLogin`), sinon vers `/`

### Pièges connus du module @nuxtjs/supabase v2 (ne pas oublier)

- **`useSupabaseUser()` retourne un `JwtPayload`, pas un `User`.** Le ref
  est hydraté via `client.auth.getClaims()`, donc l'user ID est dans
  `user.value.sub`, pas `user.value.id`. Ne pas se fier au typage qui
  laisse penser le contraire.
- **`useSupabaseSession()` est mis à jour de façon fiable** par le plugin
  du module via `getSession()` au boot. À utiliser comme indicateur
  d'authentification dans les composants UI (layout, page de callback,
  page de login). Si on a besoin de l'user ID dans un composant UI, lire
  `session.value.user.id` (objet `User` standard, pas un JwtPayload).
- **`useSupabaseUser()` n'est pas hydraté immédiatement après auth via
  magic link.** Le hook `page:start` du module ne fire pas pour la
  transition initiale `/confirm` → `/`. Conséquence : utiliser
  `useSupabaseSession()` dans les composants où la condition d'auth doit
  être réactive dès le mount initial.
- **Le store reste sur `useSupabaseUser().value.sub`** car son contexte
  d'usage (pages applicatives navigées normalement où `page:start` a fire)
  garantit que le ref est hydraté à ce moment.

### Configuration `nuxt.config.ts` à ne pas casser

- `useSsrCookies: false` → impose le storage de session en localStorage
  (compatible SPA, évite les problèmes de cookie path scope).
- `clientOptions.auth.flowType: 'pkce'` → override nécessaire car avec
  `useSsrCookies: false`, le module utilise `createClient` standard de
  `@supabase/supabase-js` dont le default est `implicit`.

## Domaine métier

### Validation des scores (pétanque)

Règle STRICTE, exprimée une seule fois côté app dans `app/utils/score.ts`
(`WINNING_SCORE`, `validateMatchScore`, `clampScoreToInputBounds`) et
consommée par les deux domaines (tournoi et match libre) — les CHECK en
base restent le filet, jamais la première ligne :

- Les deux scores sont des entiers ≥ 0
- `max(scoreA, scoreB) === 13` : le vainqueur a exactement 13 points,
  le perdant de 0 à 12
- `scoreA !== scoreB` (pas de match nul à la pétanque)
- Les steppers de saisie sont bornés [0, 13] nativement par
  `BlocScore` (jamais les props d'affichage) ; la saisie clavier
  est validée à la soumission

### Équipe

- 1 à 3 joueurs par équipe : `players: TeamPlayer[]`. UI : doublette
  par défaut.
- Chaque joueur d'équipe (`TeamPlayer`, cf. `app/types/index.ts`)
  distingue deux cas :
  - **Joueur lié à un compte** : `userId` non-null, avec
    `displayNameSnapshot` figé au moment de l'écriture — fallback utile
    si le pseudo change a posteriori, ou si le compte est supprimé
    (`userId` repasse alors à NULL via la cascade DB).
  - **Joueur libre** : `userId: null`, seul le nom saisi à la main est
    conservé. Concept durable du domaine (joueurs occasionnels qui ne
    veulent pas créer de compte), pas une feature de transition.
- Un joueur lié à un compte ne peut pas être dans deux équipes du même
  tournoi (verrouillé en base par un index unique partiel).
- **Joueur en attente** : un invité qui n'a pas répondu s'écrit avec
  `userId: null` et `pendingUserId` ; seul l'organisateur (ou le créateur du
  match libre) voit ce second champ. Pour tout autre lecteur, c'est un joueur
  libre.
- Ajout et suppression en brouillon seulement. Le nom et les joueurs se
  corrigent jusqu'à la fin du tournoi ; terminé, il faut d'abord le rouvrir.

### Classement (ordre de tri pour départage)

1. Victoires (desc)
2. Différence de points (desc)
3. Points marqués (desc)
4. Résultat direct si applicable

### Visibilité et cycle de vie

- Trois statuts de tournoi : Brouillon (`draft`), En cours
  (`in_progress`), Terminé (`completed`).
- Cycle de vie : Brouillon → En cours (au démarrage) → Terminé (à la
  complétion). Un tournoi Terminé est **gelé en base** — verrou livré
  (migration `20260819190000_tournament_freeze`) : scores, équipes,
  joueurs et format immuables. Cinq exceptions : le **lien entre un nom et un
  compte** (accord ou retrait du joueur ; le nom écrit reste), la **visibilité**, les
  **infos** (nom, date, lieu, description — migration
  `20261226210000_organizer_corrections`), la **suppression** par l'owner
  (cohérence des stats garantie) et l'**effacement** (nom remplacé par « Joueur
  supprimé », organisateur retiré ; voir « Suppression d'un compte »). **Réouverture** Terminé → En cours par
  l'organisateur (`reopenTournament`, qui ne vise qu'un tournoi terminé) :
  les stats matérialisées sont retirées à la réouverture et recalculées à la
  re-complétion. Jamais de retour en Brouillon.
- **Terminer un championnat** demande un score à chaque match, garde en base
  (`matches_not_completed`). Le verrou du tournoi fait passer l'un après
  l'autre un score et la fin du tournoi. La garde des poules est à part
  (`final_phase_not_completed`).
- Le **démarrage** (Brouillon → En cours) est **une seule opération en
  base** : la RPC `start_tournament` passe le statut puis insère les matchs
  générés par l'application, dans une transaction (tout ou rien ; l'INSERT
  direct des matchs n'existe plus dans le contrat applicatif). Ses refus
  typés (`StartTournamentError`) sont traduits par
  `useStartTournamentFeedback` ; ceux qui disent l'écran périmé (lancé
  ailleurs, équipes changées entre-temps) rechargent le tournoi en place.
- **Garde en base** (migration `20260925120000_match_lifecycle_guard`) :
  aucun match ne peut exister sur un Brouillon, quel que soit le chemin
  DML (triggers sur les matchs et sur la création d'un brouillon) ;
  l'insertion directe d'un match est révoquée aux rôles applicatifs (la RPC
  est la seule voie d'entrée) ; jamais de retour en Brouillon (trigger sur
  les tournois, code `tournament_started`) ; la RPC exige un lot qui couvre
  toutes les paires d'équipes (`incomplete_matches`) — elle vérifie, elle
  ne recalcule pas. Côté application, `incomplete_matches` est traduit et
  recharge le tournoi.
- **Poules** (migration `20261226120100_start_pool_tournament`) : un tournoi
  au format `pools` se lance par la RPC `start_pool_tournament`, qui
  enregistre la taille du tableau final, le tirage (`tournament_pool_teams`,
  lecture seule pour le client) et les matchs de poule. `start_tournament` le
  refuse.
- **Phase finale** (migration `20261226150000_final_phase`) :
  `start_final_phase` crée le premier tour,
  `cancel_final_phase` l'annule tant qu'aucun de ses matchs n'a de score. Les
  tours suivants et la petite finale sont créés **par la base** quand un score
  est saisi ; l'application ne les insère jamais et doit relire les matchs.
  Les verrous de correction et la fin du tournoi sont aussi gardés en base ;
  leurs refus (`FinalPhaseError`) sont traduits par `useFinalPhaseFeedback`.
- **Droits d'écriture par colonne** sur `tournaments` et
  `tournament_matches` : une colonne ajoutée plus tard reste fermée à
  l'application tant qu'un `GRANT` explicite ne l'ouvre pas.
- **Mise à jour d'un tournoi** : une méthode du dépôt par intention
  (`updateTournamentVisibility`, `completeTournament`, `reopenTournament`,
  `updateTournamentDetails`), qui n'envoie que ses colonnes. Ne jamais
  renvoyer le tournoi entier : depuis un écran périmé, l'ancien statut
  rouvrirait un tournoi Terminé.
- **Podium animé** : la page de résultats dévoile le podium à chaque ouverture
  (`usePodiumReveal`, durées dans `app/utils/podium-reveal.ts`), sauf si le
  téléphone demande de réduire les animations. L'organisateur qui termine y est
  amené ; ceux qui suivent en direct reçoivent une annonce
  (`usePodiumAnnouncement`), leur écran ne change pas seul.
- **Image du podium** : même texte que l'écran (`buildPodiumContent`), dessinée
  sur le téléphone (`usePodiumImage`), jamais envoyée ni gardée par Pétankup. Elle porte les noms des équipes et des
  joueurs. L'adresse du tournoi ne l'accompagne que s'il est public.
- Deux visibilités : `private` (par défaut : owner + membres invités)
  ou `public` (visible de tous les utilisateurs authentifiés, et d'un
  visiteur sans compte qui a son identifiant). Modifiable à tout moment,
  y compris sur un tournoi terminé (exception au gel).
- **Visiteur sans compte** (migration `20261227150000_live_tournament`) : il
  lit un tournoi public par la RPC `get_public_tournament`, réservée au rôle
  `anon`. Elle rend les noms des joueurs (pseudo actuel, sinon nom
  enregistré), jamais un identifiant de compte ni l'organisateur. Le rôle `anon` n'a
  aucune règle de lecture sur les tables : ne pas en ajouter, il pourrait
  alors lister tous les tournois publics. Côté application, la page du
  tournoi et son podium s'ouvrent sans compte (`redirectOptions.exclude` dans
  `nuxt.config.ts`) ; le store lit alors par `getPublicTournament`, et le
  tournoi affiché (`DisplayedTournament`) n'a pas d'`ownerId`.
- **Suivi en direct** (même migration) : tout changement d'un tournoi, de ses
  équipes, de ses matchs, de ses membres ou de ses invitations envoie
  l'événement `tournament_changed` sur le canal Realtime privé
  `tournament:<id>`, une fois par transaction. Le signal ne porte
  aucune donnée : l'écran relit le tournoi avec ses propres droits. L'écoute suit
  la même règle que la lecture. Une table qui change ce qu'affiche un tournoi
  doit avoir son trigger d'annonce.
  Côté application, un seul point d'écoute (`app/plugins/live-tournament.client.ts`)
  pour la page du tournoi et le podium ; la relecture
  (`refreshCurrentTournament`) est silencieuse et ne passe jamais par
  `loadTournament`, qui vide l'écran.

### Accord et retrait du joueur

- **Personne n'est relié à une partie sans son accord**, amis compris
  (migration `20261227210000_player_consent`). L'organisateur invite par pseudo ;
  le joueur accepte ou refuse depuis l'accueil. Les invitations sans réponse sont
  dans `tournament_invitations` et `free_match_invitations`.
- L'organisateur n'attend personne : il met un invité dans une équipe et lance le
  tournoi. Le compte n'est relié (visibilité, journal, statistiques) qu'à
  l'accord, même si le tournoi est déjà terminé.
- Match libre : seul le créateur est relié à la création, les autres comptes
  reçoivent une invitation.
- **Chacun se retire quand il veut**, même d'un tournoi terminé
  (`leave_tournament`, `leave_free_match`). Le pseudo reste écrit, sans lien
  avec le compte. Un match libre sans plus aucun compte relié est supprimé.
- `tournament_members`, `team_players` et les deux tables d'invitations ne
  s'écrivent que par RPC : une écriture directe contournerait l'accord. Ne pas y
  ajouter de droit d'écriture.

### Suppression d'un compte

- Migration `20261228100000_delete_account`. La règle vit dans un trigger
  `before delete` sur `auth.users` : elle est la même par la RPC
  `delete_my_account` et par le tableau de bord Supabase. Pas de clé
  `service_role`.
- Le nom devient « Joueur supprimé » partout où le compte était relié, et là où
  il n'avait pas encore répondu à une invitation. Les scores, le classement et
  les statistiques des autres ne changent pas.
- Ses brouillons et tournois en cours sont supprimés. Ses tournois terminés
  restent sans organisateur tant qu'un joueur y est relié à un compte ; ils
  disparaissent avec le dernier. Plus personne ne peut les modifier.
- Côté application, « Supprimer mon compte » (page de compte) demande de retaper
  le pseudo, puis déconnecte l'appareil : le jeton de connexion survit au compte.
- Une table qui garde une donnée d'un compte doit avoir une cascade depuis
  `auth.users`, ou être vidée par ce trigger.
- Effacer un nom sans compte, à la demande d'une personne : dans le SQL Editor,
  `select private.erase_player_name('<id de la partie>', 'Nom écrit');`.

### Blocage

- Migration `20261227230000_player_blocks`. Bloquer retire l'amitié, la demande
  et les invitations sans réponse entre les deux joueurs. La personne bloquée ne
  peut plus demander en ami, inviter, ni lire le contenu du profil ; elle voit un
  profil privé.
- Toute nouvelle RPC qui s'adresse à un autre joueur doit appeler
  `private.refuse_if_players_are_blocked` (refus `player_blocked` quand
  l'appelant a bloqué, `player_unavailable` quand il est bloqué).
- Le blocage ne se dit jamais à la personne bloquée : `player_blocks` est fermée à
  toute lecture directe, et `get_friendships` ne rend que ses propres blocages.
- Les parties déjà communes et les tournois publics restent lisibles.

### Profil et pseudo

- Chaque utilisateur authentifié a un profil créé automatiquement au
  premier login.
- Le pseudo est **unique** entre utilisateurs (insensible à la casse
  et aux espaces de bord), 1 à 50 caractères après trim (CHECK côté
  DB).
- Le pseudo est modifiable à tout moment.
- La page de profil est ouverte à tout utilisateur connecté, mais son
  **contenu** est protégé **en base** : chaque profil est `private`
  (défaut d'un nouveau compte) ou `public` (colonne `profiles.visibility`), réglage
  modifiable par son propriétaire seul, depuis la page de compte (C1 —
  pas sur la page de profil). Le bundle complet (stats + journal) n'est
  renvoyé que si le profil est public, si l'appelant est un ami
  (relation `friendships` acceptée) ou s'il est le propriétaire, et jamais à une
  personne bloquée ; sinon
  la RPC renvoie le pseudo seul, accompagné du marqueur `restricted`
  (règle partagée : `private.profile_content_is_visible_to_current_user`).
  Le filtrage n'est jamais fait côté client. Dans le journal, qui n'est ni le
  propriétaire ni un ami ne lit que les noms des joueurs dont il peut lire le
  profil ; les autres, comptes ou non, sont rendus « Un joueur »
  (`private.journal_player`). Le pseudo, lui, reste
  toujours lisible (et déjà résoluble par recherche exacte), mais jamais
  par liste : en direct, un utilisateur ne lit que sa propre ligne de
  `profiles` ; les pseudos des autres passent par la RPC
  `get_profiles_by_ids`, qui demande des identifiants connus (migration
  `20261227190000_close_personal_data_leaks`).
- L'adresse e-mail d'un compte ne sort jamais de `auth.users` : aucune table
  ni RPC de l'application ne la recopie ou ne la rend.
- `confirm_my_profile` enregistre en une fois le pseudo et la visibilité choisis,
  et date ce choix (`confirmed_at`, vide tant que le joueur n'a rien confirmé).
- **Première connexion** : tant que `confirmed_at` est vide, le layout par défaut
  affiche `PremiereConnexion` à la place de la page, à la même adresse (pas de
  redirection). « Privé » y est toujours coché, comptes déjà publics compris. Un
  profil qui ne se charge pas laisse passer.
- Son propre réglage ne se lit que par la RPC `get_my_profile` (la
  colonne `visibility` est masquée de toute lecture directe, y compris en
  `RETURNING` : l'écriture se fait sans relecture, avec le compte de
  lignes). L'aperçu extérieur (« voir mon profil comme un non-ami ») est
  composé **par la base** : `get_user_profile(p_user_id, p_as_stranger)`,
  réservé au propriétaire, applique la règle d'un tiers
  (`private.profile_content_is_visible_to_strangers`) — jamais une
  simulation côté client.

### Statistiques pré-calculées (matérialisées)

- Les statistiques de joueur (par tournoi terminé et agrégées
  globales) sont **matérialisées** dans des tables dédiées via des
  triggers Postgres à la complétion d'un tournoi.
- Le rang final d'un tournoi en poules vient de la phase finale, pas du
  nombre de victoires (migration `20261226180000_pool_tournament_results`).
  Deux paires de calculs jumeaux, à modifier ensemble : `rankTeamsAfterPools`
  et `private.rank_teams_after_pools`, `computeFinalRanking` et
  `private.rank_pool_tournament`.
- Pas de requêtes live qui recalculent les stats à chaque consultation
  de profil : une seule lecture par chargement de profil.
- Les **joueurs libres sont exclus** des statistiques (pas de compte =
  pas de profil). Ils restent visibles en snapshot dans le journal de
  bord des autres joueurs.
- Le profil utilisateur est récupéré via une RPC unique qui retourne
  le bundle complet (profil + stats + journal).

### Vocabulaire métier

Termes canoniques à utiliser dans le code, l'UI, les commits et les
tickets :

- Tournoi, Équipe, Match, Manche, Classement, Podium, Vainqueur.
- Brouillon, En cours, Terminé.
- Pseudo, Profil, Journal de bord.
- Organisateur (côté UI / produit), `owner` (côté technique / DB).
- Joueur lié à un compte, Joueur libre.
- Membre invité, Invitation, En attente, Tournoi privé, Tournoi public.
- Ami, Demande (reçue, envoyée), Profil public, Profil privé, Aperçu
  extérieur.

## Structure du projet

Le code applicatif vit dans `app/` (convention Nuxt 4) :

- `app/pages` — pages Nuxt (file-based routing)
- `app/layouts` — layouts Nuxt
- `app/components` — composants Vue réutilisables
- `app/composables` — composables Vue
- `app/stores` — stores Pinia
- `app/repositories` — interface + implémentations de persistance
- `app/types` — types TS du domaine
- `app/utils` — fonctions pures (logique métier)
- `app/assets/css` — Tailwind + Nuxt UI

À la racine : `tests/unit` (tests Vitest), `tests/helpers` (fabrique du
faux dépôt des tests de store, `repository-double.ts`), `tests/fixtures`
(données de test partagées), `supabase/migrations` (migrations DDL
versionnées).

## Conventions de code

- TypeScript strict, `any` interdit sauf justification en commentaire
- Composition API exclusivement (`<script setup lang="ts">`)
- Composants en PascalCase, composables préfixés `use`
- Pas de logique métier dans les composants → composable ou util
- Fonctions de `/utils` strictement pures : pas de side effect, pas de
  `Date.now()` interne (timestamps injectés en paramètre)
- Pas de CSS custom quand Tailwind suffit

## Lisibilité du code (RÈGLE PRIORITAIRE)

L'utilisateur doit pouvoir lire le code une fois et se l'approprier sans
avoir à demander d'explication. Optimiser pour la compréhension humaine,
PAS pour la concision ni pour la performance d'écriture.

- **Noms explicites obligatoires.** Pas de variables d'une lettre
  (`a`, `b`, `i`, `n`, `m`), pas d'abréviations cryptiques (`opp`, `pf`,
  `idx`, `tmp`). Préférer `pointsScoredByOpponent` à `opp`,
  `roundNumber` à `r`, `pairIndex` à `i`. Tolérés : conventions
  universelles (`id`, `url`, `db`).
- **Décomposer les fonctions denses.** Une fonction = une intention. Si
  elle fait deux choses (construire un objet ET itérer, par exemple),
  extraire la sous-tâche dans un helper nommé — même si appelé une seule
  fois. Le nom du helper sert de documentation.
- **Pas d'astuce sans nom.** Une expression « élégante » mais cryptique
  comme `rest.unshift(rest.pop()!)` doit être extraite dans une fonction
  nommée (`rotateAllExceptFirst`, etc.).
- **Algorithmes non triviaux = commentaire court en tête.** Pour un
  algorithme classique (cercle round-robin, tri custom, parsing) ou un
  choix non évident, 2–4 lignes en tête de fonction expliquant l'idée
  et le pourquoi. Pas de détail ligne par ligne.
- **Types nommés pour les retours composites.** Préférer
  `type ScoreValidationResult = { valid: boolean, error?: string }` à
  un objet anonyme dans la signature.
- **Variables booléennes auto-explicatives.** Préférer
  `const teamCountIsOdd = ...` à un `if (n % 2 !== 0)` brut dans une
  condition.

## À NE JAMAIS faire

- ❌ Accéder directement à la DB Supabase (ou à `localStorage` pour des
  données métier) ailleurs que dans `/repositories`
- ❌ Ajouter une AUTRE lib UI ou design system par-dessus Nuxt UI (PrimeVue,
  Vuetify, shadcn-vue, etc.) — Nuxt UI est notre référence unique
- ❌ Ajouter Supabase ou une dépendance backend sans validation explicite
- ❌ Recoder à la main un composant qui existe déjà dans Nuxt UI
- ❌ Créer un autre format de tournoi que le round-robin et les poules +
  phase finale décrites dans `docs/spec_poules_phase_finale.md`
- ❌ Stocker un objet `Date` au lieu d'une string ISO
- ❌ Utiliser un ID auto-increment
- ❌ Mettre de la logique métier dans un composant Vue
- ❌ Confondre `useSupabaseUser()` (JwtPayload, champ `sub`) avec
  `session.value.user` (objet User Supabase, champ `id`)
- ❌ Skipper les tests Vitest pour les fonctions de `/utils`
- ❌ Utiliser une autre lib de validation que Zod (pas Yup, pas Valibot,
  pas de validation manuelle dans UForm)
- ❌ Utiliser `flame-*` ou `gold-*` dans un fichier `.vue` — toujours
  `primary-*` / `secondary-*`
- ❌ Créer des variables CSS custom `--app-*` ou `--petankup-*` pour les
  neutres — utiliser les classes Nuxt UI (`bg-default`, `text-toned`, etc.)
- ❌ Faire un `upsert` dans un repository — toujours `create*` / `update*`
  explicites
- ❌ Créer ou modifier un fichier dans `references/` (dossier read-only)
- ❌ Ajouter un `Co-Authored-By` dans un message de commit
- ❌ Contourner le gel d'un tournoi `terminé` — invariant produit,
  verrou en place côté base (seules exceptions : visibilité, infos,
  suppression, lien entre un nom et un compte, effacement d'un nom ou de
  l'organisateur, réouverture vers `en cours`)

## Conventions Git

- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`,
  `refactor:`, etc.).
- Conventional Branch (`feature/...`, `fix/...`, `chore/...`,
  `docs/...`).
- Un ticket = un commit lisible et revertable.
- Pas de `Co-Authored-By` Claude dans les messages de commit.

## Workflow

- Un ticket = un focus
- `npm run typecheck`, `npm run test` et `npm run build` doivent passer
  avant tout commit
- En cas de doute sur le scope ou une décision : demander avant de coder

## Hors scope MVP (refuser proactivement si suggéré)

- Autres formats de tournoi (élimination directe seule,
  double-élimination)
- Statistiques avancées de confrontation, duos préférés, ELO (V2+)
- Gamification au-delà du podium animé à partager (`docs/roadmap.md`,
  Horizon 3)
- Export PDF, partage social au-delà de l'image du podium
- Chat, notifications push
