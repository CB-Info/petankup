# Spec — Poules puis phase finale (Horizon 3, chantier 1)

> **Statut : à valider par Clément.** Souhait du 2026-12-26 : que l'organisateur choisisse la formule dans l'application. L'option A du §1 est proposée par défaut, l'option B au choix. Les règles par défaut du §2 sont validées par la fusion de ce document. Aucun code avant. Ce document décrit les règles du jeu et ce que la base doit garantir ; le SQL s'écrira dans les tickets.

Le championnat (toutes les équipes se rencontrent) ne change pas. L'organisateur choisit l'un des deux formats à la création du tournoi.

---

## 1. Les formules

Exemple : le dernier tournoi de Clément, 12 doublettes, donc 3 poules de 4.

| Option | En poule | Qualifiées | Ensuite | Matchs |
| ------ | -------- | ---------- | ------- | ------ |
| **A — par défaut** | Chacun rencontre toute sa poule : 3 matchs | 8 sur 12 : les 2 premières de chaque poule et les 2 meilleures troisièmes | Quarts, demies, finale | 26 |
| **B — au choix de l'organisateur** | Comme A | 4 sur 12 : les 3 premières et la meilleure deuxième | Demies, finale | 22 |
| C — poules à barrage, plus tard | 2 victoires qualifient, 2 défaites éliminent, et un barrage départage les équipes à une victoire : 2 ou 3 matchs | 6 sur 12 : 2 par poule | 2 équipes vont directement en demies, les 4 autres jouent un tour de plus | 21 |

Ces totaux comprennent la petite finale. Le championnat demanderait 66 matchs.

**A et B ne diffèrent que par la taille du tableau final.** Les poules, le classement, la phase finale et le rang final sont les mêmes. Le choix coûte donc peu : une information enregistrée au lancement, son contrôle en base et un sélecteur à l'écran.

**C est une autre mécanique**, décrite par le règlement des championnats de France de la FFPJP. Les matchs d'une poule y dépendent des résultats précédents, deux équipes peuvent s'y rencontrer deux fois, et le classement ne suit plus le calcul actuel. Elle est reportée ; le §4 évite de lui fermer la porte.

---

## 2. Règles par défaut

### 2.1 Taille des poules

- Des poules de 4, complétées par des poules de 3 quand le compte ne tombe pas juste. Jamais d'autre taille.
- Ce format demande **au moins 6 équipes**. En dessous, seul le championnat est possible.
- Nombre de poules : nombre d'équipes divisé par 4, arrondi au-dessus.

### 2.2 Tirage

- L'application répartit les équipes **au hasard** au lancement du tournoi. Le tirage est définitif.
- Pas de composition manuelle ni de tête de série dans cette version.

### 2.3 Qualifiées

- Le tableau final compte 4, 8, 16… équipes, sans dépasser les deux tiers des inscrites. Aucune équipe n'est donc dispensée d'un tour.
- Il compte au moins autant de places qu'il y a de poules : une première de poule est toujours qualifiée.
- Quand deux tailles respectent ces règles, **l'organisateur choisit au lancement du tournoi**, car le nombre d'équipes est alors connu. L'écran annonce le nombre de matchs de chaque formule et présélectionne le plus grand tableau.
- Quand une seule taille convient, l'application l'applique sans poser de question.
- Le choix est fixé au lancement : personne ne change le nombre de qualifiées une fois les résultats connus.
- Les places vont d'abord aux premières de poule, puis aux deuxièmes, puis aux troisièmes. Quand il n'y a pas assez de places pour tout un rang, les meilleures équipes de ce rang passent.

| Équipes | Poules | Tableau | Qualifiées | Matchs | En championnat |
| ------- | ------ | ------- | ---------- | ------ | -------------- |
| 6 | 3 + 3 | Demies | 2 premières de chaque poule | 10 | 15 |
| 8 | 4 + 4 | Demies | 2 premières de chaque poule | 16 | 28 |
| 9 | 3 + 3 + 3 | Demies | 3 premières et la meilleure deuxième | 13 | 36 |
| 10 | 4 + 3 + 3 | Demies | 3 premières et la meilleure deuxième | 16 | 45 |
| **12** | **4 + 4 + 4** | **Quarts** | **2 premières de chaque poule et 2 meilleures troisièmes** | **26** | **66** |
| 13 | 4 + 3 + 3 + 3 | Quarts | 2 premières de chaque poule | 23 | 78 |
| 16 | 4 × 4 | Quarts | 2 premières de chaque poule | 32 | 120 |
| 20 | 5 × 4 | Quarts | 5 premières et 3 meilleures deuxièmes | 38 | 190 |
| 24 | 6 × 4 | Huitièmes | 2 premières de chaque poule et 4 meilleures troisièmes | 52 | 276 |

Ce tableau donne la formule par défaut. L'organisateur a le choix dans deux cas, jusqu'à 32 équipes :

| Équipes | Par défaut | Autre choix | Exemple |
| ------- | ---------- | ----------- | ------- |
| 12 à 16 | Quarts | Demies | À 12 équipes : 26 ou 22 matchs |
| 24 à 32 | Huitièmes | Quarts | À 24 équipes : 52 ou 44 matchs |

### 2.4 Égalités

- **Dans une poule** : l'ordre actuel du championnat, soit victoires, différence de points, points marqués, puis résultat direct.
- **Entre équipes de poules différentes** : les poules de 3 jouent un match de moins, donc on compare des moyennes par match : taux de victoires, différence moyenne, points marqués moyens.
- **Égalité parfaite** : l'ordre du tirage au sort initial départage. Il est enregistré, donc l'écran et les statistiques donnent toujours le même résultat.

### 2.5 Phase finale

- L'organisateur la lance d'un bouton quand tous les matchs de poule ont un score.
- La mieux classée rencontre la moins bien classée, et ainsi de suite. Deux équipes d'une même poule ne se retrouvent pas au premier tour ; elles peuvent se retrouver ensuite.
- Chaque tour suivant se remplit tout seul dès que les deux vainqueurs sont connus.
- Une **petite finale** oppose les perdants des demies : le podium a ainsi un vrai troisième.
- Les scores suivent la règle habituelle : 13 points exactement pour le vainqueur.

### 2.6 Corriger un score

- Un score de poule reste modifiable jusqu'au lancement de la phase finale.
- La phase finale peut être annulée tant qu'aucun de ses matchs n'a de score. Les scores de poule redeviennent alors modifiables.
- Un score de phase finale reste modifiable tant que le match qui en dépend n'a pas de score.

### 2.7 Rang final

| Rang | Équipe |
| ---- | ------ |
| 1 et 2 | Gagnante et perdante de la finale |
| 3 et 4 | Gagnante et perdante de la petite finale |
| 5 et suivants | Perdantes du même tour, départagées par leur classement à l'issue des poules (§2.3 et §2.4) |
| Derniers rangs | Équipes non qualifiées, départagées de la même façon |

Le vainqueur du tournoi est donc celui de la finale, même si une autre équipe a gagné plus de matchs.

### 2.8 Statistiques des joueurs

- Tous les matchs comptent, poules et phase finale : victoires, défaites, points marqués et encaissés.
- Tournoi gagné et podium viennent du rang final ci-dessus.
- Les statistiques des championnats déjà joués ne bougent pas.

### 2.9 Hors de cette version

Poules à barrage, concours de consolation pour les éliminées, abandon d'une équipe, têtes de série, attribution des terrains, horaires. En cas d'abandon, l'organisateur saisit 13-0.

---

## 3. État réel du code (`develop`, 2026-12-26)

Ce qui suppose aujourd'hui un championnat :

| Où | Contrainte actuelle | Conséquence |
| -- | ------------------- | ----------- |
| `tournament_format` (type en base), `TournamentFormat`, `tournamentSchema` | Une seule valeur, `round_robin` | Ajouter un second format |
| `private.start_tournament` | Refuse un lot qui ne couvre pas toutes les paires du tournoi (`incomplete_matches`) | Exiger toutes les paires **de chaque poule** pour le nouveau format |
| Index `tournament_matches_unique_pair_per_tournament` | Deux équipes ne se rencontrent qu'une fois par tournoi | Autoriser une seconde rencontre en phase finale |
| Privilège `INSERT` sur les matchs, révoqué | `start_tournament` est la seule voie d'entrée | Une opération dédiée doit créer les matchs de phase finale |
| `tournament_matches.round_number` | Seul repère d'un match | Enregistrer aussi la phase, la poule et la place dans le tableau |
| `private.materialize_tournament_results` et `computeRanking` | Le rang vient du nombre de victoires | Calculer le rang final du §2.7 des deux côtés |
| Page du tournoi, `canCompleteTournament` | « Terminer » apparaît dès que tous les matchs **existants** ont un score | Sinon, un tournoi en poules pourrait se terminer avant sa phase finale |

## 4. Ce que la base doit garantir

1. Les tournois existants et le format championnat gardent exactement leur comportement.
2. Le lancement reste une seule opération : statut, poules, ordre de tirage et matchs de poule, ou rien.
3. Chaque équipe appartient à une seule poule, chaque poule compte 3 ou 4 équipes et tous ses matchs existent.
4. La phase finale ne se crée que si tous les matchs de poule ont un score, une seule fois, et par l'organisateur seul.
5. Une place du tableau ne porte qu'un match. Un tour suivant ne reçoit que les vainqueurs du tour précédent, et la petite finale les perdants des demies.
6. Les verrous de correction du §2.6 tiennent en base, pas seulement à l'écran.
7. Un tournoi en poules ne se termine pas sans score en finale et en petite finale.
8. L'application et la base donnent le même rang final, prouvé par des jeux d'essai partagés, comme aujourd'hui pour le championnat.

9. La taille du tableau est enregistrée au lancement, contrôlée par la base selon le §2.3, puis immuable.
10. Les poules à barrage doivent pouvoir s'ajouter plus tard sans reprendre les tournois existants : la phase et la poule d'un match sont enregistrées, jamais déduites de son numéro de manche.

## 5. Découpage proposé

Un ticket à la fois, base et interface séparées. Chaque migration en production demande l'accord explicite de Clément.

| # | Ticket | Contenu |
| - | ------ | ------- |
| 1 | Calculs purs | Poules, qualifiées, tableau, égalités, rang final, testés de 6 à 32 équipes. Rien de visible |
| 2 | Base : lancer en poules | Second format, poules, tirage et taille du tableau enregistrés, lancement vérifié par poule |
| 3 | Base : phase finale | Création, annulation, tours suivants, verrous de correction, fin du tournoi |
| 4 | Base : rang final et statistiques | Rang du §2.7 dans les statistiques des joueurs |
| 5 | Écran : création et poules | Choix du format à la création, choix de la formule au lancement, matchs et classement par poule |
| 6 | Écran : phase finale | Lancement, tableau, podium |

Le choix du format n'apparaît à l'écran qu'une fois le ticket 6 prêt : un organisateur ne doit pas pouvoir commencer un tournoi qu'il ne pourrait pas finir.

Point technique du ticket 2 : PostgreSQL n'autorise pas l'usage d'une nouvelle valeur de type énuméré dans la transaction qui l'ajoute. Cet ajout demande donc sa propre migration.

## 6. C'est fini quand

Un tournoi de 12 équipes se joue des poules à la finale jusqu'au podium, avec les bonnes statistiques sur les profils, et un championnat de 5 équipes fonctionne comme avant.

---

**Source** : [règlement des championnats de France 2025, FFPJP](https://ffpjp06.fr/wp-content/uploads/2025/01/REGLEMENT-DES-CHAMPIONNATS-DE-FRANCE-2025-.pdf), articles 11 et 11.1, pour les poules à barrage.
