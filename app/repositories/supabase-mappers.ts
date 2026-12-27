import type { Database } from '../types/database.types'
import type {
  AccountMatch,
  CreateFreeMatchInput,
  FreeMatch,
  FreeMatchPlayer,
  FriendshipBundle,
  FriendshipEntry,
  MyProfile,
  Profile,
  ReceivedInvitations,
  UserFreeMatchResult,
  UserFreeMatchStats,
  Pool,
  Team,
  TeamPlayer,
  Teammate,
  Tournament,
  TournamentContent,
  TournamentDetailsChange,
  TournamentMatch,
  BracketPlace,
  TournamentInvitation,
  TournamentMember,
  UserProfileBundle,
  UserStats,
  UserTournamentResult,
} from '../types'
import { sortFreeMatchPlayers } from '../utils/free-match'

// Traductions pures entre les rows Supabase (snake_case, nullables stricts)
// et les types domaine (camelCase, optionnels via `?`). Aucune logique
// métier ici : si une transformation devient conditionnelle, elle a sa
// place dans le repository ou le store, pas ici.

type TournamentRow = Database['public']['Tables']['tournaments']['Row']
// Colonnes rendues à un visiteur sans compte.
type TournamentRowWithoutOwner = Omit<TournamentRow, 'owner_id' | 'completed_at'>
type TournamentInsert = Database['public']['Tables']['tournaments']['Insert']
type TournamentUpdate = Database['public']['Tables']['tournaments']['Update']
type TeamRow = Database['public']['Tables']['teams']['Row']
type TeamPlayerRow = Database['public']['Tables']['team_players']['Row']
// (pas de TeamInsert : teams n'est plus écrit en direct, cf. RPCs.)
// teams est toujours lu avec ses joueurs embarqués (select '*, team_players(*)').
type TeamRowWithPlayers = TeamRow & { team_players: TeamPlayerRowWithInvitation[] }
// L'invitation sans réponse rattachée à ce nom. La base ne la rend qu'à
// l'organisateur ; null pour tout autre lecteur.
type EmbeddedInvitation = { user_id: string } | null
type TeamPlayerRowWithInvitation = TeamPlayerRow & {
  tournament_invitations?: EmbeddedInvitation
}
type MatchRow = Database['public']['Tables']['tournament_matches']['Row']
type MatchUpdate = Database['public']['Tables']['tournament_matches']['Update']
type PoolTeamRow = Database['public']['Tables']['tournament_pool_teams']['Row']
type TournamentMemberRow = Database['public']['Tables']['tournament_members']['Row']
type TournamentInvitationRow = Database['public']['Tables']['tournament_invitations']['Row']
type ProfileRow = Database['public']['Tables']['profiles']['Row']
// Colonnes de profiles réellement lisibles par authenticated depuis A2
// (visibility est masquée du SELECT direct — grant par colonne) : le mapper
// ne doit jamais exiger plus que ce que la base accepte de servir.
type ProfileIdentityRow = Pick<ProfileRow, 'id' | 'display_name' | 'created_at' | 'updated_at'>
type FreeMatchRow = Database['public']['Tables']['free_matches']['Row']
type FreeMatchPlayerRow = Database['public']['Tables']['free_match_players']['Row']
// free_matches est toujours lu avec ses joueurs embarqués
// (select '*, free_match_players(*)'), comme teams avec team_players.
type FreeMatchPlayerRowWithInvitation = FreeMatchPlayerRow & {
  free_match_invitations?: EmbeddedInvitation
}
export type FreeMatchRowWithPlayers = FreeMatchRow & {
  free_match_players: FreeMatchPlayerRowWithInvitation[]
}
type AccountLookupRow = Database['public']['Functions']['find_account_by_display_name']['Returns'][number]
type CreateFreeMatchRpcArgs = Database['public']['Functions']['create_free_match']['Args']
// La RPC accepte p_played_on NULL (coalesce vers la date de Paris), mais le
// générateur de types ignore la nullabilité des arguments de fonction et
// déclare `string`. Le payload porte la vraie forme ; le repository recadre
// au moment de l'appel (cast ciblé, documenté sur place).
export type CreateFreeMatchRpcPayload
  = Omit<CreateFreeMatchRpcArgs, 'p_played_on'> & { p_played_on: string | null }

// --- Tournament ---

export function mapTournamentRowToDomain(row: TournamentRow): Tournament {
  return { ...mapTournamentRowWithoutOwner(row), ownerId: row.owner_id }
}

function mapTournamentRowWithoutOwner(
  row: TournamentRowWithoutOwner,
): Omit<Tournament, 'ownerId'> {
  return {
    id: row.id,
    name: row.name,
    date: row.date,
    location: row.location ?? undefined,
    description: row.description ?? undefined,
    format: row.format,
    finalBracketSize: row.final_bracket_size ?? undefined,
    status: row.status,
    visibility: row.visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapTournamentDomainToInsert(
  tournament: Tournament,
): TournamentInsert {
  return {
    id: tournament.id,
    name: tournament.name,
    date: tournament.date,
    location: tournament.location ?? null,
    description: tournament.description ?? null,
    format: tournament.format,
    status: tournament.status,
    visibility: tournament.visibility,
    owner_id: tournament.ownerId,
  }
}

// Un lieu ou une description vidés partent en null : absents, ils garderaient
// leur ancienne valeur.
export function mapTournamentDetailsToUpdate(
  change: TournamentDetailsChange,
): TournamentUpdate {
  return {
    name: change.name,
    date: change.date,
    location: change.location ?? null,
    description: change.description ?? null,
    ...(change.format === undefined ? {} : { format: change.format }),
  }
}

// --- Team ---
// Pas de mapper Domain → Insert : les écritures sur teams passent
// exclusivement par les RPCs create_team_with_players /
// update_team_with_players (comme tournament_members et team_players).
// La lecture se fait toujours avec l'embed team_players(*).

export function mapTeamPlayerRowToDomain(row: TeamPlayerRowWithInvitation): TeamPlayer {
  return {
    id: row.id,
    teamId: row.team_id,
    tournamentId: row.tournament_id,
    userId: row.user_id,
    displayNameSnapshot: row.display_name,
    pendingUserId: row.tournament_invitations?.user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapTeamRowToDomain(row: TeamRowWithPlayers): Team {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    name: row.name,
    players: row.team_players.map(mapTeamPlayerRowToDomain),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// --- Lecture sans compte ---

// Réponse de la RPC get_public_tournament : les colonnes des tables, sans
// organisateur, et des joueurs réduits à leur nom.
export type RawPublicTournamentJson = {
  tournament: TournamentRowWithoutOwner
  teams: Array<TeamRow & { players: RawPublicPlayerJson[] }>
  matches: MatchRow[]
  pool_teams: PoolTeamRow[]
}
type RawPublicPlayerJson = Pick<TeamPlayerRow, 'id' | 'display_name'>

export function mapPublicTournamentJsonToDomain(
  json: RawPublicTournamentJson,
): TournamentContent {
  return {
    tournament: mapTournamentRowWithoutOwner(json.tournament),
    teams: json.teams.map(({ players, ...team }) =>
      mapTeamRowToDomain({
        ...team,
        team_players: players.map(player => mapPublicPlayerToRow(player, team)),
      }),
    ),
    matches: json.matches.map(mapMatchRowToDomain),
    pools: mapPoolTeamRowsToDomain(json.pool_teams),
  }
}

// La base ne dit pas si le joueur a un compte : sans user_id, son nom s'affiche
// en texte simple, sans lien vers un profil que le visiteur ne peut pas ouvrir.
function mapPublicPlayerToRow(player: RawPublicPlayerJson, team: TeamRow): TeamPlayerRow {
  return {
    id: player.id,
    display_name: player.display_name,
    user_id: null,
    team_id: team.id,
    tournament_id: team.tournament_id,
    created_at: team.created_at,
    updated_at: team.updated_at,
  }
}

// --- TournamentMatch ---

export function mapMatchRowToDomain(row: MatchRow): TournamentMatch {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    teamAId: row.team_a_id,
    teamBId: row.team_b_id,
    scoreA: row.score_a,
    scoreB: row.score_b,
    winnerId: row.winner_id,
    status: row.status,
    roundNumber: row.round_number,
    stage: row.stage,
    poolNumber: row.pool_number,
    bracketPlace: mapMatchRowToBracketPlace(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// La base remplit ces trois colonnes ensemble, pour un match de phase finale
// seulement (CHECK tournament_matches_bracket_place_consistency).
function mapMatchRowToBracketPlace(row: MatchRow): BracketPlace | null {
  if (
    row.teams_in_round === null
    || row.bracket_position === null
    || row.is_third_place_match === null
  ) return null
  return {
    teamsInRound: row.teams_in_round,
    position: row.bracket_position,
    isThirdPlaceMatch: row.is_third_place_match,
  }
}

// Domain → lot de lancement de la phase finale (RPC start_final_phase). La
// base connaît déjà le tour : c'est la taille du tableau.
export type StartFinalPhaseMatchPayload = {
  id: string
  team_a_id: string
  team_b_id: string
  bracket_position: number | null
}

export function mapMatchDomainToFinalPhasePayload(match: TournamentMatch): StartFinalPhaseMatchPayload {
  return {
    id: match.id,
    team_a_id: match.teamAId,
    team_b_id: match.teamBId,
    bracket_position: match.bracketPlace?.position ?? null,
  }
}

// Domain → lot de démarrage : la forme exacte attendue par les RPC
// start_tournament et start_pool_tournament pour chaque match généré. Scores, vainqueur, statut et
// tournament_id sont volontairement absents — la base fixe elle-même « en
// attente, sans score », et l'id du tournoi est le premier argument de la
// RPC ; la base retrouve seule la poule d'un match. Alias d'objet (pas d'interface) : c'est ce qui le rend assignable au
// type Json des arguments générés. Json accepte `undefined` : c'est le type
// domaine (roundNumber: number) qui garantit la présence de chaque clé. Pas
// de mapper Domain → Insert : les matchs ne sont plus insérés en direct.
export type StartTournamentMatchPayload = {
  id: string
  team_a_id: string
  team_b_id: string
  round_number: number
}

export function mapMatchDomainToStartPayload(match: TournamentMatch): StartTournamentMatchPayload {
  return {
    id: match.id,
    team_a_id: match.teamAId,
    team_b_id: match.teamBId,
    round_number: match.roundNumber,
  }
}

// --- Pool ---

// Une ligne par équipe tirée → une poule par numéro. draw_position est le
// rang de tirage dans tout le tournoi : l'ordre des équipes d'une poule en
// découle, et il compte (il départage les égalités parfaites).
export function mapPoolTeamRowsToDomain(rows: PoolTeamRow[]): Pool[] {
  const rowsInDrawOrder = rows.toSorted(
    (rowA, rowB) => rowA.draw_position - rowB.draw_position,
  )
  const teamIdsByPoolNumber = new Map<number, string[]>()
  for (const row of rowsInDrawOrder) {
    const teamIds = teamIdsByPoolNumber.get(row.pool_number) ?? []
    teamIdsByPoolNumber.set(row.pool_number, [...teamIds, row.team_id])
  }
  return [...teamIdsByPoolNumber]
    .map(([poolNumber, teamIds]) => ({ poolNumber, teamIds }))
    .toSorted((poolA, poolB) => poolA.poolNumber - poolB.poolNumber)
}

// Domain → Update : uniquement les colonnes mutables d'un match (le score et
// son issue). id sert de clé (eq) ; tournament_id / team_a_id / team_b_id /
// round_number sont fixés à la création ; timestamps gérés par trigger.
export function mapMatchDomainToUpdate(match: TournamentMatch): MatchUpdate {
  return {
    score_a: match.scoreA,
    score_b: match.scoreB,
    winner_id: match.winnerId,
    status: match.status,
  }
}

// --- TournamentMember ---
// Pas de mapper Domain → Insert : un joueur devient membre en acceptant son
// invitation, par la RPC accept_tournament_invitation.

export function mapTournamentMemberRowToDomain(
  row: TournamentMemberRow,
): TournamentMember {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    userId: row.user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// --- Invitations ---

export function mapTournamentInvitationRowToDomain(
  row: TournamentInvitationRow,
): TournamentInvitation {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    userId: row.user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Réponse de la RPC get_my_invitations, déjà triée : la plus récente d'abord.
export type RawReceivedInvitationsJson = {
  tournaments: Array<{
    id: string
    tournament_id: string
    tournament_name: string
    date: string
    location: string | null
    status: TournamentRow['status']
    visibility: TournamentRow['visibility']
    organizer_name: string | null
    team_name: string | null
  }>
  free_matches: Array<{
    id: string
    match_id: string
    played_on: string
    score_a: number
    score_b: number
    visibility: FreeMatchRow['visibility']
    creator_name: string | null
    players: Array<{ side: FreeMatchPlayerRow['side'], display_name: string }>
  }>
}

export function mapReceivedInvitationsJsonToDomain(
  raw: RawReceivedInvitationsJson,
): ReceivedInvitations {
  return {
    tournaments: raw.tournaments.map(invitation => ({
      id: invitation.id,
      tournamentId: invitation.tournament_id,
      tournamentName: invitation.tournament_name,
      date: invitation.date,
      location: invitation.location ?? undefined,
      status: invitation.status,
      visibility: invitation.visibility,
      organizerName: invitation.organizer_name,
      teamName: invitation.team_name,
    })),
    freeMatches: raw.free_matches.map(invitation => ({
      id: invitation.id,
      matchId: invitation.match_id,
      playedOn: invitation.played_on,
      scoreA: invitation.score_a,
      scoreB: invitation.score_b,
      visibility: invitation.visibility,
      creatorName: invitation.creator_name,
      players: invitation.players.map(player => ({
        side: player.side,
        displayName: player.display_name,
      })),
    })),
  }
}

// --- Profile ---
// Pas de mapper Domain → Insert : les profils sont créés
// automatiquement par le trigger `handle_new_user_profile` à la
// création du compte (cf. migration C.1). Les updates côté app
// n'écrivent que `display_name`, passé en littéral dans le repo.

export function mapProfileRowToDomain(row: ProfileIdentityRow): Profile {
  return {
    id: row.id,
    displayName: row.display_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// --- MyProfile (RPC get_my_profile) ---
// La seule lecture du réglage de confidentialité : sa propre ligne, avec
// visibility. Coupée en deux à la traduction — l'identité (un Profile
// ordinaire, 4 colonnes) et le réglage — pour que visibility ne se glisse
// jamais dans un Profile, donc jamais dans le cache des profils.

// `returns table` : le générateur type toute colonne non nulle, alors que
// confirmed_at est vide tant que le joueur n'a rien confirmé.
type GeneratedMyProfileRow = Database['public']['Functions']['get_my_profile']['Returns'][number]
export type MyProfileRow = Omit<GeneratedMyProfileRow, 'confirmed_at'> & { confirmed_at: string | null }

export function mapMyProfileRowToDomain(row: MyProfileRow): MyProfile {
  return {
    profile: mapProfileRowToDomain(row),
    visibility: row.visibility,
    isConfirmed: row.confirmed_at !== null,
  }
}

// --- UserProfileBundle (RPC get_user_profile) ---
// Formes brutes du JSON retourné par public.get_user_profile. Snake_case,
// nullable strict, miroir exact des json_build_object côté SQL. Exportées
// car le repository (et les tests) en ont besoin pour typer le cast du
// retour RPC (typé Json dans database.types.ts).

// Le sous-objet profile, commun aux formes complète et restreinte : les 4
// colonnes lisibles, jamais visibility.
type RawProfileJson = {
  id: string
  display_name: string
  created_at: string
  updated_at: string
}

// Forme RESTREINTE (A2) : profil privé consulté par un non-ami — le pseudo
// seul et le marqueur ; les clés de contenu sont ABSENTES du JSON, jamais
// calculées côté base.
export type RawRestrictedUserProfileBundleJson = {
  profile: RawProfileJson
  restricted: true
}

// Forme COMPLÈTE — ou inexistante : profile null, listes vides, sans
// marqueur. `restricted` n'y figure jamais ; déclaré `false` optionnel pour
// que TypeScript discrimine l'union sur cette clé.
export type RawFullUserProfileBundleJson = {
  profile: RawProfileJson | null
  restricted?: false
  stats: {
    matches_played: number
    wins: number
    losses: number
    points_scored: number
    points_conceded: number
    tournaments_played: number
    tournaments_won: number
    podiums: number
    last_tournament_at: string | null
  } | null
  results: Array<{
    tournament_id: string
    tournament_name: string
    tournament_date: string
    tournament_completed_at: string
    team_id: string
    team_name: string
    wins: number
    losses: number
    points_scored: number
    points_conceded: number
    final_rank: number
    is_winner: boolean
    is_podium: boolean
    // Optionnel : absent si l'app est déployée avant la migration DB qui
    // l'ajoute (décalage de déploiement). Le mapper retombe alors sur false
    // — fail-closed : carte statique, jamais de lien mort.
    viewer_can_open?: boolean
    teammates: Array<{ user_id: string | null, display_name: string }>
  }>
  // Optionnelles : absentes si l'app est déployée avant la migration
  // H2.c-1 (décalage de déploiement). Le mapper retombe sur [] / null.
  free_matches?: Array<{
    match_id: string
    played_on: string
    created_at: string
    score_a: number
    score_b: number
    side: 'A' | 'B'
    viewer_can_open?: boolean
    teammates: Array<{ user_id: string | null, display_name: string }>
    opponents: Array<{ user_id: string | null, display_name: string }>
  }>
  free_match_stats?: {
    matches_played: number
    wins: number
    losses: number
    points_scored: number
    points_conceded: number
  } | null
}

export type RawUserProfileBundleJson
  = RawRestrictedUserProfileBundleJson | RawFullUserProfileBundleJson

// Sous-formes brutes dérivées par accès indexé : évite de redéclarer les
// shapes et garde une source unique (RawFullUserProfileBundleJson).
type RawUserStatsJson = NonNullable<RawFullUserProfileBundleJson['stats']>
type RawUserTournamentResultJson = RawFullUserProfileBundleJson['results'][number]
type RawTeammateJson = RawUserTournamentResultJson['teammates'][number]
type RawUserFreeMatchResultJson
  = NonNullable<RawFullUserProfileBundleJson['free_matches']>[number]
type RawUserFreeMatchStatsJson
  = NonNullable<RawFullUserProfileBundleJson['free_match_stats']>

function mapUserStatsJsonToDomain(raw: RawUserStatsJson): UserStats {
  return {
    matchesPlayed: raw.matches_played,
    wins: raw.wins,
    losses: raw.losses,
    pointsScored: raw.points_scored,
    pointsConceded: raw.points_conceded,
    tournamentsPlayed: raw.tournaments_played,
    tournamentsWon: raw.tournaments_won,
    podiums: raw.podiums,
    lastTournamentAt: raw.last_tournament_at,
  }
}

function mapTeammateJsonToDomain(raw: RawTeammateJson): Teammate {
  return {
    userId: raw.user_id,
    displayName: raw.display_name,
  }
}

function mapUserTournamentResultJsonToDomain(
  raw: RawUserTournamentResultJson,
): UserTournamentResult {
  return {
    tournamentId: raw.tournament_id,
    tournamentName: raw.tournament_name,
    tournamentDate: raw.tournament_date,
    tournamentCompletedAt: raw.tournament_completed_at,
    teamId: raw.team_id,
    teamName: raw.team_name,
    wins: raw.wins,
    losses: raw.losses,
    pointsScored: raw.points_scored,
    pointsConceded: raw.points_conceded,
    finalRank: raw.final_rank,
    isWinner: raw.is_winner,
    isPodium: raw.is_podium,
    viewerCanOpen: raw.viewer_can_open ?? false,
    teammates: raw.teammates.map(mapTeammateJsonToDomain),
  }
}

// Coéquipiers et adversaires d'un match libre partagent la forme Teammate
// des coéquipiers de tournoi — mapTeammateJsonToDomain sert aux deux listes.
function mapUserFreeMatchResultJsonToDomain(
  raw: RawUserFreeMatchResultJson,
): UserFreeMatchResult {
  return {
    matchId: raw.match_id,
    playedOn: raw.played_on,
    createdAt: raw.created_at,
    scoreA: raw.score_a,
    scoreB: raw.score_b,
    side: raw.side,
    // Même garde fail-closed que viewer_can_open des tournois.
    viewerCanOpen: raw.viewer_can_open ?? false,
    teammates: raw.teammates.map(mapTeammateJsonToDomain),
    opponents: raw.opponents.map(mapTeammateJsonToDomain),
  }
}

function mapUserFreeMatchStatsJsonToDomain(
  raw: RawUserFreeMatchStatsJson,
): UserFreeMatchStats {
  return {
    matchesPlayed: raw.matches_played,
    wins: raw.wins,
    losses: raw.losses,
    pointsScored: raw.points_scored,
    pointsConceded: raw.points_conceded,
  }
}

// Traduction technique pure snake_case → camelCase. Aucune logique métier :
// pas de tri (l'ordre des results et des free_matches est garanti côté
// RPC — la fusion chronologique vit dans utils/journal.ts), pas
// d'agrégation, pas de re-hydratation de pseudo (faite au render).
//
// Les trois formes sont reconnues aux discriminants que la base émet, dans
// cet ordre : profil absent (forme inexistante — et, par sûreté, une
// restreinte sans profil, impossible côté SQL : rien à traduire, fail-closed),
// puis le marqueur restricted, sinon la forme complète — dont le contrat
// n'est pas assoupli : ses clés restent exigées.
export function mapUserProfileBundleJsonToDomain(
  raw: RawUserProfileBundleJson,
): UserProfileBundle {
  if (raw.profile === null) {
    return { kind: 'not_found' }
  }
  if (raw.restricted === true) {
    return { kind: 'restricted', profile: mapProfileRowToDomain(raw.profile) }
  }
  // ?? null : free_match_stats absent (décalage de déploiement) vaut null.
  const rawFreeMatchStats = raw.free_match_stats ?? null
  return {
    kind: 'full',
    profile: mapProfileRowToDomain(raw.profile),
    stats: raw.stats === null ? null : mapUserStatsJsonToDomain(raw.stats),
    results: (raw.results ?? []).map(mapUserTournamentResultJsonToDomain),
    freeMatches: (raw.free_matches ?? []).map(mapUserFreeMatchResultJsonToDomain),
    freeMatchStats:
      rawFreeMatchStats === null
        ? null
        : mapUserFreeMatchStatsJsonToDomain(rawFreeMatchStats),
  }
}

// --- FreeMatch ---
// Pas de mapper Domain → Insert : l'écriture passe exclusivement par la RPC
// create_free_match (match + joueurs atomiques, snapshot des pseudos côté
// DB). La lecture se fait toujours avec l'embed free_match_players(*).

export function mapFreeMatchPlayerRowToDomain(
  row: FreeMatchPlayerRowWithInvitation,
): FreeMatchPlayer {
  return {
    id: row.id,
    matchId: row.match_id,
    side: row.side,
    userId: row.user_id,
    displayNameSnapshot: row.display_name,
    pendingUserId: row.free_match_invitations?.user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Les joueurs sont triés ici (ordre déterministe, cf. sortFreeMatchPlayers) :
// la base ne conserve pas d'ordre de saisie, l'ordre fait partie de la
// forme domaine.
export function mapFreeMatchRowToDomain(row: FreeMatchRowWithPlayers): FreeMatch {
  return {
    id: row.id,
    createdBy: row.created_by,
    playedOn: row.played_on,
    scoreA: row.score_a,
    scoreB: row.score_b,
    visibility: row.visibility,
    players: sortFreeMatchPlayers(row.free_match_players.map(mapFreeMatchPlayerRowToDomain)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function mapAccountMatchRowToDomain(row: AccountLookupRow): AccountMatch {
  return {
    userId: row.user_id,
    displayName: row.display_name,
  }
}

// Domain → arguments de la RPC create_free_match (snake_case côté DB).
export function mapCreateFreeMatchInputToRpcPayload(
  input: CreateFreeMatchInput,
): CreateFreeMatchRpcPayload {
  return {
    p_played_on: input.playedOn,
    p_visibility: input.visibility,
    p_score_a: input.scoreA,
    p_score_b: input.scoreB,
    p_players: input.players.map(player => ({
      side: player.side,
      user_id: player.userId,
      display_name: player.displayName,
    })),
  }
}

// --- Amitié (RPC get_friendships, A3) ---
// Forme brute du JSON retourné par public.get_friendships. Chaque entrée
// désigne L'AUTRE personne de la relation ; l'ordre de stockage du duo et
// le demandeur brut ne sont jamais exposés. Exporté pour typer le cast du
// retour RPC (typé Json dans database.types.ts).
export interface RawFriendshipEntryJson {
  user_id: string
  display_name: string
}

export interface RawFriendshipsJson {
  friends: RawFriendshipEntryJson[]
  received: RawFriendshipEntryJson[]
  sent: RawFriendshipEntryJson[]
  blocked: RawFriendshipEntryJson[]
}

export function mapFriendshipEntryJsonToDomain(raw: RawFriendshipEntryJson): FriendshipEntry {
  return {
    userId: raw.user_id,
    displayName: raw.display_name,
  }
}

// PAS de retri : l'ordre est garanti par la RPC (amis et joueurs
// bloqués par pseudo insensible à la casse, demandes de la plus récente à la plus ancienne) — même règle
// que results/free_matches du bundle de profil. Le coalesce('[]') côté SQL
// garantit des tableaux jamais nuls.
export function mapFriendshipsJsonToDomain(raw: RawFriendshipsJson): FriendshipBundle {
  return {
    friends: raw.friends.map(mapFriendshipEntryJsonToDomain),
    received: raw.received.map(mapFriendshipEntryJsonToDomain),
    sent: raw.sent.map(mapFriendshipEntryJsonToDomain),
    blocked: raw.blocked.map(mapFriendshipEntryJsonToDomain),
  }
}
