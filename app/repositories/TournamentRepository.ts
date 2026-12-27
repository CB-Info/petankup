import type {
  AccountMatch,
  CreateFreeMatchInput,
  FreeMatch,
  FriendshipBundle,
  FriendshipRequestOutcome,
  MyProfile,
  Pool,
  Profile,
  ReceivedInvitations,
  ProfileViewpoint,
  ProfileVisibility,
  TournamentContent,
  Team,
  Tournament,
  TournamentDetailsChange,
  TournamentMatch,
  TournamentInvitation,
  TournamentMember,
  TournamentVisibility,
  UserProfileBundle,
} from '../types'

// Contrat de persistance pour le domaine pétanque. Toutes les méthodes
// sont asynchrones — l'implémentation actuelle (SupabaseRepository) fait
// des requêtes réseau, le contrat reste agnostique du backend pour
// faciliter d'éventuelles alternatives (mock, cache local, etc.).
//
// Convention d'écriture : chaque écriture dit explicitement ce qu'elle fait —
// createXxx (INSERT) ou updateXxx (UPDATE ciblé par id). Pas d'upsert
// fourre-tout : distinguer créer de modifier évite les pièges Postgres (un
// trigger BEFORE UPDATE ne s'applique pas à la phase INSERT spéculative d'un
// upsert). Les tournois suivent ce pattern ; le démarrage d'un tournoi
// (statut + matchs), les équipes et les membres passent par des RPCs
// dédiées, les matchs ne sont ensuite que mis à jour, le profil par un
// update ciblé — l'ensemble est homogène.
//
// Refus : une écriture directe (UPDATE / DELETE) qu'une règle d'accès filtre
// ne lève rien côté base — zéro ligne, pas d'erreur. L'implémentation la
// rapporte en WriteRefusedError (update_refused / nothing_deleted), jamais
// en succès ; les RPC lèvent leurs codes typés. Une suppression à zéro ligne
// peut être un refus OU une ligne déjà disparue : indistinguable ici.
//
// Membres : un joueur n'entre dans un tournoi qu'en acceptant une invitation.
// L'organisateur invite par inviteMemberByDisplayName (la DB y normalise le
// pseudo et applique les règles owner / self / doublon) ; l'invité répond.
// Le repository reste pass-through : aucune normalisation côté client.
// Le repository est agnostique d'identité — getMyMemberships reçoit le
// userId résolu par le store (cf. currentUserId), il ne le découvre pas
// lui-même.
//
// Équipes : les écritures (createTeam / updateTeam) passent EXCLUSIVEMENT par
// les RPCs create_team_with_players / update_team_with_players (écriture
// atomique team + team_players, snapshot de pseudo côté DB). getTeamsByTournament
// lit l'embed team_players(*). removeMember passe par la RPC
// remove_tournament_member (gates owner + completed + member_in_team) et peut
// throw InviteMemberError.
export interface TournamentRepository {
  getAllTournaments(): Promise<Tournament[]>
  getTournamentById(id: string): Promise<Tournament | undefined>
  // Lecture d'un visiteur sans compte, en une fois. undefined si le tournoi est
  // privé ou n'existe pas : la base ne dit pas lequel. Refusée à un utilisateur
  // connecté, qui lit les tables.
  getPublicTournament(id: string): Promise<TournamentContent | undefined>
  createTournament(tournament: Tournament): Promise<void>
  // Une écriture par intention, limitée à sa colonne : renvoyer le tournoi
  // entier depuis un écran périmé réécrirait un statut ancien (un tournoi
  // Terminé serait rouvert).
  updateTournamentVisibility(id: string, visibility: TournamentVisibility): Promise<void>
  completeTournament(id: string): Promise<void>
  // Terminé → En cours. L'écriture ne vise qu'un tournoi terminé.
  reopenTournament(id: string): Promise<void>
  // Nom, date, lieu et description, quel que soit le statut. Avec un format,
  // l'écriture ne vise qu'un brouillon : lancé entre-temps, rien ne change et
  // la promesse échoue en WriteRefusedError.
  updateTournamentDetails(id: string, change: TournamentDetailsChange): Promise<void>
  deleteTournament(id: string): Promise<void>
  // Suivi en direct : onChange est appelé à chaque changement du tournoi, de ses
  // équipes ou de ses matchs, et à chaque (re)connexion, car un signal a pu
  // passer avant. Il ne porte aucune donnée : relire le tournoi. La fonction
  // rendue arrête l'écoute.
  followTournament(tournamentId: string, onChange: () => void): () => void
  // Démarre un brouillon : passe le tournoi en cours ET insère le lot de
  // matchs en une seule transaction (RPC start_tournament, tout ou rien).
  // Le lot est généré par l'application (generateRoundRobinMatches) ; la
  // base ne vérifie que sa structure (lot non vide, équipes distinctes de ce
  // tournoi, pas de paire ni d'id en double, manche ≥ 1 — aucun contrôle de
  // complétude) et refuse en StartTournamentError typée.
  startTournament(tournamentId: string, matches: TournamentMatch[]): Promise<void>
  // Même contrat pour un tournoi en poules (RPC start_pool_tournament) : la
  // taille du tableau final, le tirage et les matchs de poule partent
  // ensemble. Le tirage est fait par l'application (drawPools).
  startPoolTournament(
    tournamentId: string,
    pools: Pool[],
    finalBracketSize: number,
    poolMatches: TournamentMatch[],
  ): Promise<void>
  // Phase finale : crée le premier tour, ou le retire tant qu'il n'a aucun
  // score. Refus en FinalPhaseError typée. Les tours suivants sont créés par la
  // base quand un score est saisi : relire les matchs après updateMatch.
  startFinalPhase(tournamentId: string, firstRoundMatches: TournamentMatch[]): Promise<void>
  cancelFinalPhase(tournamentId: string): Promise<void>
  // Le tirage enregistré ; vide pour un championnat ou un brouillon.
  getPoolsByTournament(tournamentId: string): Promise<Pool[]>

  getTeamsByTournament(tournamentId: string): Promise<Team[]>
  createTeam(
    tournamentId: string,
    name: string,
    players: Array<{ userId: string | null, displayName: string }>,
  ): Promise<Team>
  updateTeam(
    teamId: string,
    name: string,
    players: Array<{ userId: string | null, displayName: string }>,
  ): Promise<Team>
  deleteTeam(id: string): Promise<void>

  getMatchesByTournament(tournamentId: string): Promise<TournamentMatch[]>
  updateMatch(match: TournamentMatch): Promise<void>

  getMembersByTournament(tournamentId: string): Promise<TournamentMember[]>
  getMyMemberships(userId: string): Promise<TournamentMember[]>
  removeMember(memberId: string): Promise<void>
  // Côté organisateur : les invitations sans réponse. La liste est vide pour
  // tout autre lecteur. Annuler est sans effet si la réponse est déjà arrivée.
  getInvitationsByTournament(tournamentId: string): Promise<TournamentInvitation[]>
  inviteMemberByDisplayName(tournamentId: string, displayName: string): Promise<TournamentInvitation>
  cancelTournamentInvitation(invitationId: string): Promise<void>

  // Côté joueur : ses invitations aux tournois et aux matchs libres. Accepter
  // relie son nom à son compte, même tournoi terminé ; refuser laisse le nom
  // écrit, comme joueur libre. Échecs en InvitationError.
  getMyInvitations(): Promise<ReceivedInvitations>
  acceptTournamentInvitation(invitationId: string): Promise<void>
  refuseTournamentInvitation(invitationId: string): Promise<void>
  acceptFreeMatchInvitation(invitationId: string): Promise<void>
  refuseFreeMatchInvitation(invitationId: string): Promise<void>
  // Se retirer : le pseudo reste écrit, sans lien vers le compte. Sans effet
  // pour qui n'y joue pas. Un match sans plus aucun compte relié est supprimé.
  leaveTournament(tournamentId: string): Promise<void>
  leaveFreeMatch(matchId: string): Promise<void>

  // Profils utilisateurs. La table est peuplée par le trigger DB
  // au signup (cf. C.1), le repo ne fait ni création ni
  // suppression. En direct, chacun ne lit que sa ligne ; le pseudo d'un
  // autre se lit par son identifiant (RPC get_profiles_by_ids), et le
  // CONTENU du profil, stats et journal, via get_user_profile.
  // getMyProfile lit SA ligne avec son réglage de confidentialité via la
  // RPC get_my_profile — la colonne visibility est masquée de toute
  // lecture directe, c'est la seule voie ; undefined si la ligne manque
  // (cas dégénéré). getProfilesByIds est best-effort : les ids inconnus
  // sont silencieusement absents.
  getMyProfile(): Promise<MyProfile | undefined>
  getProfilesByIds(ids: string[]): Promise<Profile[]>
  updateMyProfile(userId: string, displayName: string): Promise<Profile>
  // Bascule SON réglage de confidentialité : UPDATE ciblé sans relecture
  // (RETURNING exigerait le SELECT sur la colonne, masquée) mais avec le
  // compte de lignes — un UPDATE filtré par la RLS à 0 ligne ressemble à
  // un succès, il est remonté en WriteRefusedError (update_refused).
  updateMyProfileVisibility(userId: string, visibility: ProfileVisibility): Promise<void>
  // Première connexion : enregistre ensemble le pseudo et la visibilité choisis
  // (RPC confirm_my_profile). ProfileError('display_name_taken') si pris.
  confirmMyProfile(displayName: string, visibility: ProfileVisibility): Promise<void>
  // Supprime SON compte, sans retour possible (RPC delete_my_account). La base
  // décide de ce qui part et de ce qui reste. Rappelée sur un compte déjà
  // supprimé, elle ne lève pas.
  deleteMyAccount(): Promise<void>

  // Récupère le bundle d'un profil (profil + stats agrégées + journal),
  // sous l'une de ses trois formes (kind : full / restricted / not_found).
  // Implémenté via la RPC SQL get_user_profile : la table
  // user_tournament_results n'est jamais lue en direct. Le point de vue :
  // 'viewer' = le visiteur réel (la base applique sa règle de contenu) ;
  // 'stranger' = tel qu'un tiers le verrait (aperçu extérieur, réservé par
  // la base au propriétaire — not_owner sinon).
  //
  // La RPC peut throw 'not_authenticated' si la session n'est pas
  // résolue ; remontée en Error standard (pas de classe typée, cf.
  // décision Phase J).
  getUserProfile(userId: string, viewpoint: ProfileViewpoint): Promise<UserProfileBundle>

  // Matchs libres (H2). Lecture avec les joueurs embarqués
  // (free_match_players(*)) ; getFreeMatchById retourne undefined si le
  // match n'est pas visible via RLS (maybeSingle), distingué d'une erreur
  // réseau. L'écriture passe EXCLUSIVEMENT par la RPC create_free_match
  // (match + joueurs atomiques, snapshot des pseudos côté DB, règles typées
  // remontées en FreeMatchError) et retourne l'id créé. deleteFreeMatch :
  // DELETE ciblé ; 0 ligne (non créateur, déjà supprimé) est remonté en
  // WriteRefusedError (nothing_deleted), comme deleteTournament.
  // findAccountByDisplayName : RPC d'égalité
  // exacte sur le pseudo, 0 ou 1 compte — undefined si aucun.
  getFreeMatchById(id: string): Promise<FreeMatch | undefined>
  createFreeMatch(input: CreateFreeMatchInput): Promise<string>
  deleteFreeMatch(id: string): Promise<void>
  findAccountByDisplayName(displayName: string): Promise<AccountMatch | undefined>

  // Amitié (A3). Toutes les écritures passent par les RPC A1 (la table
  // friendships est deny-total). requestFriendship prend le PSEUDO (la RPC
  // fait le lookup et lève display_name_not_found) et retourne l'issue :
  // 'pending' (demande envoyée) ou 'accepted' (demandes croisées — l'autre
  // avait déjà demandé, vous êtes amis immédiatement). Les autres actions
  // ciblent l'user_id de l'autre personne, fourni par les listes.
  // Erreurs métier remontées en FriendshipError typée ; removeFriendship
  // est idempotente côté base (cible absente = no-op silencieux).
  // getFriendships retourne les quatre listes déjà triées par la RPC.
  // Bloquer retire l'amitié, la demande et les invitations sans réponse entre
  // les deux joueurs ; débloquer ne les rend pas. Les deux sont idempotentes.
  getFriendships(): Promise<FriendshipBundle>
  requestFriendship(displayName: string): Promise<FriendshipRequestOutcome>
  acceptFriendship(userId: string): Promise<void>
  refuseFriendship(userId: string): Promise<void>
  cancelFriendshipRequest(userId: string): Promise<void>
  removeFriendship(userId: string): Promise<void>
  blockPlayer(userId: string): Promise<void>
  unblockPlayer(userId: string): Promise<void>
}
