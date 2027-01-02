# Pétankup — Roadmap

> **Dernière mise à jour : 2026-12-26.** Source de vérité de la trajectoire produit. Le `cahier_des_charges.md` décrit le produit ; ce document décrit l'ordre dans lequel il se construit.
>
> **Vision** : application de gestion de parties et de tournois de pétanque, destinée au grand public (France puis international). Deux usages : les joueurs aujourd'hui, les clubs et associations à terme.
>
> **Identité visée** (Clément, 2026-12-26) : être l'application de pétanque à la page, avec un design moderne et bien pensé, et une gamification qui apporte de l'intérêt au jeu.
>
> **Objectif en cours** : une application simple, facile d'accès et ouverte à tous les joueurs pour la saison qui commence en avril-mai 2027. Le plan est dans l'[Horizon 3](#horizon-3--ouverture-à-tous-les-joueurs-en-avril-2027).

---

## État actuel

**Livré et vérifié** (716 tests verts, lint/typecheck/build OK) :

- **Tournois** : cycle complet, visibilité public/privé, invitations par pseudo, joueurs libres, gel des tournois terminés, règle de score stricte (vainqueur à exactement 13).
- **Matchs libres** : une partie hors tournoi, enregistrée en une fois par un participant, née terminée et immuable. Création, page de détail, suppression par le créateur.
- **Profils joueurs** : pseudo unique, statistiques persistantes pour les deux pratiques, journal unifié avec filtre, total combinable à l'affichage.
- **Amitié** : relation mutuelle, cinq actions (demander, accepter, refuser, annuler, retirer), écran de gestion avec recherche par pseudo, compteur de demandes, statut depuis un profil.
- **Confidentialité** : réglage public/privé sur la page de compte, contenu protégé **en base**, aperçu extérieur. La page d'un profil est ouverte à tout utilisateur connecté ; c'est son contenu qui est protégé.
- **Architecture** : trois stores aux frontières nettes, authentification amorcée au démarrage, chaque page ne chargeant que ce qu'elle affiche, retour contextuel générique partagé par tous les domaines.
- **Cycle de vie protégé en base** : le lancement d'un tournoi est une seule opération (tout ou rien), et aucun match ne peut exister sur un Brouillon.
- **Refus annoncés** : une écriture refusée par la base n'est plus présentée comme un succès, et un code technique de la base ne s'affiche plus à l'écran.
- **Intégration continue** : lint, typecheck, tests et build sur chaque PR, obligatoires pour fusionner dans `develop` et `master`.
- **Design** : « Atelier » sur tous les écrans (refonte terminée le 02/01/2027, PR 128 à 133), en-tête unifié dans le layout.

---

## Dettes ouvertes

### Petites, sans urgence

| Dette                                                                                                                                                                                  | Origine |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Lire le statut d'amitié **d'une seule personne** — la page de profil charge aujourd'hui toutes les relations                                                                           | A3      |
| Demander en ami **par identifiant** plutôt que par pseudo — un renommage entre l'affichage et le clic fait échouer                                                                     | A3      |
| **Deux fenêtres de visibilité** (tournoi, profil) qui font la même chose — à unifier                                                                                                   | A4      |
| **Pseudo figé** affiché au lieu du pseudo à jour pour un visiteur non-propriétaire sur les cartes d'équipe. Corriger exigerait une requête supplémentaire                              | ancien  |
| Contrainte orpheline en base ; commentaire manquant sur le helper de visibilité des matchs libres                                                                                      | ancien  |

### Décisions en attente

**Personnaliser les messages de confirmation** par action, plutôt qu'un libellé unique pour toutes les suppressions. À trancher après quelques jours d'usage réel.

**Le pseudo figé, dans son principe.** Aucun service n'affiche l'ancien pseudo de quelqu'un. Mais il est la seule donnée existante pour un joueur sans compte. Tranché le 27/12/2026 pour un compte supprimé : son nom devient « Joueur supprimé ».

### Assumées, documentées

**Divergence de classement TS ↔ SQL** sur un cycle parfait entre trois équipes ou plus. Le calcul TypeScript n'est lui-même pas un ordre total dans ce cas. Fixtures partagées, divergence prouvée. Ne se lève qu'avec une décision produit : quel critère départage un cycle ?

**Traitement des erreurs non unifié** : chaque domaine traduit ses refus (tournoi, équipe, match libre, amitié) et un filet commun masque les codes de la base. Une coupure de réseau est dite en français depuis le 02/01/2027 ; une autre panne peut encore afficher une phrase technique en anglais. Le mécanisme unique reste à construire, avec audit préalable.

**Versions majeures laissées de côté** (2026-12-26) : `typescript`, `vitest`, `pinia`, `@pinia/nuxt`, `happy-dom`. L'audit de sécurité signale encore 15 vulnérabilités, aucune critique, toutes dans les outils de test et de compilation. À traiter paquet par paquet.

**Connexion impossible à tester sur un aperçu Vercel** : Supabase n'accepte le retour que vers la production et `localhost:3000`, et renvoie un aperçu vers la production. Pour tester une connexion avant fusion, lancer la branche en local.

**Réouverture de tournoi** : livrée au chantier 3 de l'Horizon 3, avec « Effacer le score » pour revenir en arrière dans une phase finale.

---

## Horizons

### Horizon 1 — Fondations & vérité documentaire ✅

Gel des tournois terminés · spécification du match libre · révision du cahier des charges et versionnage des documents produit · navigation joueur · robustesse du chargement de profil.

### Horizon 2 — Le match libre ✅

Modèle de données dédié · recherche de compte par pseudo · écran de création et page de détail · journal unifié et statistiques combinées.

_Refactors menés en cours de route_ : renommage de la table des matchs de tournoi, découpage des stores, sortie de l'amorçage d'authentification, généralisation du retour contextuel.

### Horizon 2.5 — Finitions ✅

Règle de score des tournois durcie (quatre matchs historiques corrigés par réouverture sanctionnée), puis remontée de la règle dans le composant de saisie partagé — une seule expression côté application, deux en base (une par table, imposé par le modèle).

_Note d'histoire_ : l'extension de la règle d'accès aux profils aux matchs communs a été livrée puis **rendue obsolète** par le chantier suivant, qui a supprimé cette règle. Le travail n'est pas perdu — il a débloqué l'affichage des pseudos à jour dans l'intervalle, et son harnais a servi de base au remplaçant.

### Amitié & confidentialité ✅

Chantier transversal, livré en six lots. Relation mutuelle et ses cinq actions · contenu du profil protégé en base, ancienne règle d'accès supprimée · écran de gestion des amis · série de finitions sur les messages · lecture de son propre réglage et composition « vue par un tiers » · réglage et aperçu extérieur.

**Règle établie au passage** : _ce qui disparaît confirme, ce qui apparaît nomme._ Aucune action d'amitié n'est muette.

### Fiabilisation ✅

Écritures refusées signalées · intégration continue · tests typés · lancement atomique d'un tournoi · garde des matchs en base (appliquée en production le 2026-12-26) · refus traduits pour l'utilisateur · un tournoi terminé ne se rouvre plus depuis un écran périmé · dépendances remises à jour.

### Horizon 3 — Ouverture à tous les joueurs, en avril 2027

Décision de Clément du 2026-12-26 : ouvrir à tout le monde dès avril, sans phase réservée aux amis. Les neuf chantiers sont donc tous nécessaires avant l'ouverture. Les mois sont des repères. Un chantier à la fois, et chacun est cadré avant d'être codé.

| # | Chantier | Repère | C'est fini quand |
| - | -------- | ------ | ---------------- |
| 1 | **Poules puis phase finale** : un second format, qui s'ajoute au championnat sans le remplacer : l'organisateur choisit l'un ou l'autre à la création. Un tournoi à 12 équipes tient alors dans une journée | Livré le 26/12/2026 | Un tournoi de 12 équipes se joue des poules à la finale, jusqu'au podium |
| 2 | **Faire entrer tout le monde** : connexion avec Google, retour au lien d'origine après connexion | Livré le 26/12/2026 | Un nouveau joueur reçoit le lien d'un tournoi, se connecte avec Google et arrive sur ce tournoi |
| 3 | **Corriger une erreur d'organisation** : modifier les infos d'un tournoi, supprimer un tournoi lancé, rouvrir un tournoi terminé, corriger une équipe après le lancement | Livré le 27/12/2026 | Les quatre actions se font depuis l'application |
| 4 | **Suivre un tournoi en direct** : scores mis à jour sans recharger, tournoi public consultable sans compte par lien ou QR code | Livré le 27/12/2026 | Un score saisi sur un téléphone apparaît seul sur un autre, non connecté |
| 5 | **Protéger les joueurs** : accord avant d'être inscrit à une partie, blocage, revue de ce que montre un profil public, choix du pseudo à la première connexion | Livré le 27/12/2026 | Les points R3 à R6 et les statistiques auto-déclarées sont tranchés, et les remèdes retenus sont livrés |
| 6 | **Être en règle** : conditions d'utilisation, page sur les données personnelles, suppression de son compte, signalement d'un contenu | Livré le 27/12/2026 | L'écran de connexion mène à de vraies conditions, et un compte se supprime depuis l'application |
| 7 | **Donner envie de jouer** : un podium animé en fin de tournoi, dont chacun peut partager l'image | Livré le 27/12/2026 | Le podium s'anime à la fin du tournoi et son image s'envoie depuis un téléphone |
| 8 | **Refaire le design et accueillir un nouveau venu** : direction choisie sur quatre écrans (connexion, accueil, tournoi, score) avant de coder, puis appliquée à toute l'application, avec des premiers pas plus simples | Direction avant fin janvier, écrans d'ici mi-mars | Tous les écrans suivent le nouveau design, une personne qui découvre l'application crée un tournoi sans aide, et Clément valide ces écrans sur son téléphone |
| 9 | **Répéter en conditions réelles** : un vrai tournoi, dehors, sur plusieurs téléphones | Fin mars | Le tournoi va jusqu'au podium sans intervention en base |

**Avant d'annoncer l'ouverture**, faire relire les conditions et la page des données personnelles, par Clément puis par un juriste. Vérifier aussi les quotas et le coût de l'hébergement : sur l'offre gratuite, Supabase met en pause un projet peu actif pendant 7 jours.

**Tranché au chantier 5 :**

- **R3 — Enrôlement sans consentement** : tranché le 27/12/2026. Une invitation à chaque tournoi et à chaque match libre, amis compris ; le compte n'est relié qu'à l'accord du joueur, qui peut se retirer à tout moment. Son pseudo reste écrit, sans lien avec son compte.
- **R4 — Insistance possible** : tranché le 27/12/2026. Un joueur se bloque depuis son profil ou une demande reçue. Refuser une demande autorise toujours à redemander.
- **R5 — Exposition des tierces personnes** : tranché le 27/12/2026. Dans le journal d'un profil public, un inconnu ne lit que les noms des joueurs dont il peut ouvrir le profil ; les autres deviennent « Un joueur ».
- **R6 — Objets publics** : accepté le 27/12/2026. Les noms restent visibles dans un tournoi ou un match public ; l'invitation prévient, et chacun peut se retirer.
- **Statistiques auto-déclarées** : un match libre ne compte pour les autres joueurs qu'après leur accord, mais il compte pour son créateur sans confirmation de l'adversaire. Accepté le 27/12/2026.

**Pourquoi les poules en premier.** Le dernier tournoi de Clément réunissait 12 doublettes, en poules puis phase finale. Le championnat donnerait 66 matchs, soit 11 par équipe ; trois poules de quatre puis des quarts de finale en donnent 25, ou 26 avec une petite finale. C'est aussi le chantier le plus lourd : la garde en base exige aujourd'hui toutes les paires d'équipes au lancement, et les matchs de la phase finale naissent en cours de tournoi. Les règles proposées sont dans [`spec_poules_phase_finale.md`](spec_poules_phase_finale.md), à valider avant de coder. Le championnat reste disponible, notamment pour les petits groupes.

**Pourquoi un seul élément de gamification.** Neuf chantiers en trois mois sont déjà serrés. Clément a choisi le podium animé à partager, plutôt que des trophées sur le profil : il touche tous les participants, même sans compte, et chaque image fait connaître l'application. L'image est dessinée sur le téléphone, dans le style actuel ; elle sera à revoir avec la refonte du design. Les trophées et la suite de la gamification viennent après la saison.

**Utile, si le temps le permet** : gérer l'abandon d'une équipe (aujourd'hui, il faut saisir un score pour chacun de ses matchs) · choisir un ami directement dans une équipe · installer l'application sur l'écran d'accueil.

**Reporté, sans date** (Clément, 2026-12-26) : la connexion par email ouverte à toutes les adresses. Elle demande un nom de domaine, et la connexion Google suffit pour l'instant. Le champ email reste affiché, par choix, en attendant ; le lien ne part aujourd'hui que vers l'adresse vérifiée.

**Reporté après la saison** : internationalisation · notifications · recherche ouverte de joueurs (O1 : aujourd'hui un tournoi, un match ou le pseudo exact) · surveillance en production et tests de bout en bout · suite de la gamification · petites dettes, à traiter quand on touche au code concerné.

### Horizon 4 — Clubs & associations

Entité organisation (membres, rôles), tournois rattachés à un club, multi-organisateurs, calendrier et inscriptions. **Aucune action maintenant.** Règle permanente : ne rien décider qui suppose qu'un tournoi appartient à jamais à un individu unique.

---

## Chantiers transversaux

**Notifications** — aucune notification n'existe aujourd'hui. Le compteur de demandes d'amis a été construit délibérément minimal pour qu'une section notifications vienne par-dessus sans rien rendre obsolète.

**Unification du traitement des erreurs** — un seul mécanisme pour tous les domaines, et jamais de message technique affiché, pannes comprises. Audit préalable des cas existants.

**Qualité et outillage** — l'intégration continue est en place. Restent les tests de bout en bout et la surveillance en production, jamais abordés à ce jour. Les contrôles SQL (`supabase/tests`) se lancent encore à la main.

**Refonte du design** — avancée avant l'ouverture, au chantier 8 (Clément, 2027-01-02), pour ne pas adapter la suite à un aspect qui va changer. Pas de nouvelle fonctionnalité pendant ce temps.

---

## Hors trajectoire

Scoring mène par mène · header collant et couleur sous la barre de statut (abandon assumé) · fédérations et licences officielles · applications natives · invitation par email.

## Risques permanents

1. **Dispersion** (développeur solo, vision large) → un horizon actif, un ticket actif.
2. **Construire avant de spécifier** → toute nouvelle capacité passe par une spec avant migration.
3. **Sous-estimer l'ouverture publique** → les chantiers 5 et 6 ne se coupent pas pour tenir la date ; si le temps manque, c'est l'ouverture qui recule.
