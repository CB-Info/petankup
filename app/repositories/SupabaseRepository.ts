import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../types/database.types'
import type {
  AccountMatch,
  CreateFreeMatchInput,
  FreeMatch,
  FriendshipBundle,
  FriendshipRequestOutcome,
  InviteMemberErrorCode,
  MyProfile,
  Profile,
  ReceivedInvitations,
  ProfileViewpoint,
  ProfileVisibility,
  Pool,
  TournamentContent,
  Team,
  Tournament,
  TournamentDetailsChange,
  TournamentMatch,
  TournamentInvitation,
  TournamentMember,
  TournamentStatus,
  TournamentVisibility,
  UserProfileBundle,
} from '../types'
import {
  FinalPhaseError,
  FreeMatchError,
  FriendshipError,
  InvitationError,
  InviteMemberError,
  ProfileError,
  StartTournamentError,
  TeamError,
  WriteRefusedError,
} from '../types'
import { parseFinalPhaseErrorCode } from '../utils/final-phase-errors'
import { parseFreeMatchErrorCode } from '../utils/free-match-errors'
import { parseFriendshipErrorCode } from '../utils/friendship-errors'
import { parseInvitationErrorCode } from '../utils/invitation-errors'
import { parseStartTournamentErrorCode } from '../utils/start-tournament-errors'
import { parseTeamErrorCode } from '../utils/team-errors'
import type { TournamentRepository } from './TournamentRepository'
import {
  mapAccountMatchRowToDomain,
  mapCreateFreeMatchInputToRpcPayload,
  mapFreeMatchRowToDomain,
  mapMatchDomainToFinalPhasePayload,
  mapMatchDomainToStartPayload,
  mapMatchDomainToUpdate,
  mapMatchRowToDomain,
  mapMyProfileRowToDomain,
  mapPoolTeamRowsToDomain,
  mapProfileRowToDomain,
  mapPublicTournamentJsonToDomain,
  mapReceivedInvitationsJsonToDomain,
  mapTeamRowToDomain,
  mapTournamentDetailsToUpdate,
  mapTournamentDomainToInsert,
  mapTournamentInvitationRowToDomain,
  mapTournamentMemberRowToDomain,
  mapTournamentRowToDomain,
  mapFriendshipsJsonToDomain,
  mapUserProfileBundleJsonToDomain,
  type RawFriendshipsJson,
  type RawPublicTournamentJson,
  type RawReceivedInvitationsJson,
  type RawUserProfileBundleJson,
} from './supabase-mappers'

// Codes d'erreur connus levés par la RPC invite_tournament_member_by_display_name
// (cf. migration Phase E). PostgREST surface le `raise exception 'code'`
// comme un message texte ; on reconnaît le code par sous-chaîne. Aucun
// code n'est sous-chaîne d'un autre, donc `includes` est suffisant et
// non ambigu.
const KNOWN_INVITE_ERROR_CODES: readonly InviteMemberErrorCode[] = [
  'not_authenticated',
  'not_owner',
  'display_name_not_found',
  'self_invite',
  'already_member',
  'already_invited',
  'player_blocked',
  'player_unavailable',
  'tournament_completed',
  'member_in_team',
]

function parseInviteErrorCode(rawMessage: unknown): InviteMemberErrorCode {
  if (typeof rawMessage !== 'string') return 'unknown'
  const matched = KNOWN_INVITE_ERROR_CODES.find(code => rawMessage.includes(code))
  return matched ?? 'unknown'
}

// Mappe le shape domaine de l'argument createTeam/updateTeam vers le payload
// jsonb attendu par les RPCs create_team_with_players /
// update_team_with_players (snake_case côté DB). Helper local : aucun usage
// hors de ce fichier, pas exporté.
function mapPlayersToRpcPayload(
  players: Array<{ userId: string | null, displayName: string }>,
): Array<{ user_id: string | null, display_name: string }> {
  return players.map(player => ({
    user_id: player.userId,
    display_name: player.displayName,
  }))
}

// Lectures avec les joueurs. L'invitation rattachée à un joueur n'est rendue
// qu'à celui qui a invité ; null pour tout autre lecteur.
const TEAM_WITH_PLAYERS = '*, team_players(*, tournament_invitations(user_id))' as const
const FREE_MATCH_WITH_PLAYERS = '*, free_match_players(*, free_match_invitations(user_id))' as const

// Une intention par écriture : jamais le tournoi entier.
type TournamentColumnsUpdate =
  | { visibility: TournamentVisibility }
  | { status: 'completed' | 'in_progress' }
  | ReturnType<typeof mapTournamentDetailsToUpdate>

// Implémentation Supabase du contrat TournamentRepository.
// Les cascades de suppression sont gérées par la DB via ON DELETE CASCADE
// (voir migration initiale) — le repo se contente de DELETE l'entité ciblée.
//
// Gestion d'erreur, selon le contexte :
//   - Par défaut : Error standard portant le message Supabase, propagée au
//     site d'appel UI qui affiche un toast (cf. composables/useErrorToast).
//   - inviteMemberByDisplayName / removeMember : InviteMemberError typée
//     avec code discriminant, mappée depuis les raise exception SQL via
//     parseInviteErrorCode. Le composant dispatch via instanceof + switch.
//   - updateMyProfile : ProfileError('display_name_taken') sur conflit 23505
//     vérifié par code Postgres ET nom de l'index unique ; Error standard
//     pour les autres erreurs (réseau, RLS, etc.).
//   - createFreeMatch : FreeMatchError typée, mappée depuis les raise
//     exception SQL par parseFreeMatchErrorCode (égalité stricte du message,
//     cf. utils/free-match-errors). La page dispatch via instanceof + code.
//   - startTournament / startPoolTournament : StartTournamentError typée, même mécanisme
//     (parseStartTournamentErrorCode, cf. utils/start-tournament-errors). La
//     page annonce via useStartTournamentFeedback et recharge le tournoi si
//     le refus dit l'écran périmé.
//   - startFinalPhase / cancelFinalPhase : FinalPhaseError typée. updateMatch
//     et completeTournament la lèvent aussi quand un verrou de la phase finale
//     refuse l'écriture ; leurs autres erreurs restent des Error.
//   - createTeam / updateTeam : TeamError typée (parseTeamErrorCode, cf.
//     utils/team-errors), annoncée par useTeamFeedback.
// Le store gère le toggle isLoading dans tous les cas.
export class SupabaseRepository implements TournamentRepository {
  constructor(private readonly client: SupabaseClient<Database>) {}

  // --- Tournaments ---

  async getAllTournaments(): Promise<Tournament[]> {
    const { data, error } = await this.client.from('tournaments').select('*')
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapTournamentRowToDomain)
  }

  async getTournamentById(id: string): Promise<Tournament | undefined> {
    const { data, error } = await this.client
      .from('tournaments')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error !== null) throw new Error(error.message)
    return data === null ? undefined : mapTournamentRowToDomain(data)
  }

  async getPublicTournament(id: string): Promise<TournamentContent | undefined> {
    const { data, error } = await this.client.rpc('get_public_tournament', {
      p_tournament_id: id,
    })
    if (error !== null) throw new Error(error.message)
    return data === null
      ? undefined
      : mapPublicTournamentJsonToDomain(data as unknown as RawPublicTournamentJson)
  }

  // Le client rend le canal en cours de fermeture si on redemande le même
  // tournoi aussitôt, et ce canal ne se rouvre pas : on attend donc la fin de
  // la fermeture précédente.
  private previousChannelClosing: Promise<unknown> = Promise.resolve()

  followTournament(tournamentId: string, onChange: () => void): () => void {
    let isStopped = false
    let channel: RealtimeChannel | null = null

    const openChannel = async (): Promise<void> => {
      await this.previousChannelClosing
      // Un canal privé se rejoint avec le jeton de l'utilisateur, qui peut ne
      // pas être encore transmis au démarrage de l'application.
      await this.client.realtime.setAuth()
      if (isStopped) return
      channel = this.client
        .channel(`tournament:${tournamentId}`, { config: { private: true } })
        .on('broadcast', { event: 'tournament_changed' }, onChange)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') onChange()
        })
    }

    // Sans connexion en direct, l'écran reste utilisable : pas d'erreur.
    openChannel().catch((error: unknown) => {
      console.warn('[tournament] live updates unavailable', error)
    })

    return () => {
      isStopped = true
      if (channel === null) return
      this.previousChannelClosing = this.client
        .removeChannel(channel)
        .catch(() => undefined)
    }
  }

  async createTournament(tournament: Tournament): Promise<void> {
    const { error } = await this.client
      .from('tournaments')
      .insert(mapTournamentDomainToInsert(tournament))
    if (error !== null) throw new Error(error.message)
  }

  // Écritures directes (UPDATE / DELETE) : le nombre de lignes touchées
  // (Prefer: count=exact) est le seul signal de succès disponible sans
  // relecture. Une règle d'accès qui refuse ne lève pas — elle filtre, et la
  // base répond « succès, zéro ligne ». Zéro ligne n'est donc jamais un
  // succès : c'est un refus (ou une ligne déjà disparue), rapporté en
  // WriteRefusedError, distinct d'une panne (error !== null, levée avant).
  // Un compte absent est traité comme zéro : sans signal, pas de succès.
  private static requireOneRowAffected(
    count: number | null,
    code: WriteRefusedError['code'],
  ): void {
    if (count !== 1) throw new WriteRefusedError(code)
  }

  // Écriture d'un tournoi limitée aux colonnes de l'intention (cf. contrat) :
  // jamais le tournoi entier, dont le statut local peut être périmé.
  private async updateTournamentColumns(
    id: string,
    columns: TournamentColumnsUpdate,
    requiredStatus?: TournamentStatus,
  ): Promise<void> {
    const updateById = this.client
      .from('tournaments')
      .update(columns, { count: 'exact' })
      .eq('id', id)
    const { error, count } = await (
      requiredStatus === undefined ? updateById : updateById.eq('status', requiredStatus)
    )
    if (error !== null) throw SupabaseRepository.toWriteError(error.message)
    SupabaseRepository.requireOneRowAffected(count, 'update_refused')
  }

  // Une écriture directe peut buter sur un verrou de la phase finale (trigger
  // qui lève un code) : refus typé. Tout autre message reste une panne.
  private static toWriteError(message: string): Error {
    const code = parseFinalPhaseErrorCode(message)
    return code === 'unknown' ? new Error(message) : new FinalPhaseError(code)
  }

  async updateTournamentVisibility(id: string, visibility: TournamentVisibility): Promise<void> {
    await this.updateTournamentColumns(id, { visibility })
  }

  async completeTournament(id: string): Promise<void> {
    await this.updateTournamentColumns(id, { status: 'completed' })
  }

  // Sans ce filtre, la base accepterait aussi de passer en cours un brouillon
  // de championnat, sans aucun match.
  async reopenTournament(id: string): Promise<void> {
    await this.updateTournamentColumns(id, { status: 'in_progress' }, 'completed')
  }

  async updateTournamentDetails(id: string, change: TournamentDetailsChange): Promise<void> {
    const changesFormat = change.format !== undefined
    await this.updateTournamentColumns(
      id,
      mapTournamentDetailsToUpdate(change),
      changesFormat ? 'draft' : undefined,
    )
  }

  async deleteTournament(id: string): Promise<void> {
    const { error, count } = await this.client
      .from('tournaments')
      .delete({ count: 'exact' })
      .eq('id', id)
    if (error !== null) throw new Error(error.message)
    SupabaseRepository.requireOneRowAffected(count, 'nothing_deleted')
  }

  // Une seule écriture, tout ou rien : la RPC passe le statut en cours puis
  // insère le lot dans la même transaction. Résultat void — rien à lire.
  // Tout refus arrive en message = code (raise exception), traduit en
  // StartTournamentError, jamais en Error nue : aucun code brut n'atteint
  // un toast.
  async startTournament(tournamentId: string, matches: TournamentMatch[]): Promise<void> {
    const { error } = await this.client.rpc('start_tournament', {
      p_tournament_id: tournamentId,
      p_matches: matches.map(mapMatchDomainToStartPayload),
    })
    if (error !== null) {
      throw new StartTournamentError(parseStartTournamentErrorCode(error.message))
    }
  }

  // Même principe que startTournament. Les poules partent en listes d'ids,
  // dans l'ordre du tirage : leur position donne leur numéro.
  async startPoolTournament(
    tournamentId: string,
    pools: Pool[],
    finalBracketSize: number,
    poolMatches: TournamentMatch[],
  ): Promise<void> {
    const { error } = await this.client.rpc('start_pool_tournament', {
      p_tournament_id: tournamentId,
      p_pools: pools.map(pool => pool.teamIds),
      p_final_bracket_size: finalBracketSize,
      p_matches: poolMatches.map(mapMatchDomainToStartPayload),
    })
    if (error !== null) {
      throw new StartTournamentError(parseStartTournamentErrorCode(error.message))
    }
  }

  async startFinalPhase(
    tournamentId: string,
    firstRoundMatches: TournamentMatch[],
  ): Promise<void> {
    const { error } = await this.client.rpc('start_final_phase', {
      p_tournament_id: tournamentId,
      p_matches: firstRoundMatches.map(mapMatchDomainToFinalPhasePayload),
    })
    if (error !== null) {
      throw new FinalPhaseError(parseFinalPhaseErrorCode(error.message))
    }
  }

  async cancelFinalPhase(tournamentId: string): Promise<void> {
    const { error } = await this.client.rpc('cancel_final_phase', {
      p_tournament_id: tournamentId,
    })
    if (error !== null) {
      throw new FinalPhaseError(parseFinalPhaseErrorCode(error.message))
    }
  }

  async getPoolsByTournament(tournamentId: string): Promise<Pool[]> {
    const { data, error } = await this.client
      .from('tournament_pool_teams')
      .select('*')
      .eq('tournament_id', tournamentId)
    if (error !== null) throw new Error(error.message)
    return mapPoolTeamRowsToDomain(data ?? [])
  }

  // --- Teams ---

  async getTeamsByTournament(tournamentId: string): Promise<Team[]> {
    const { data, error } = await this.client
      .from('teams')
      .select(TEAM_WITH_PLAYERS)
      .eq('tournament_id', tournamentId)
      .order('created_at')
      .order('id')
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapTeamRowToDomain)
  }

  // Reconstitue un Team complet (avec ses joueurs) après une RPC qui ne
  // retourne que l'id. Deux round-trips assumés (write RPC puis read embed).
  private async getTeamByIdWithPlayers(teamId: string): Promise<Team> {
    const { data, error } = await this.client
      .from('teams')
      .select(TEAM_WITH_PLAYERS)
      .eq('id', teamId)
      .single()
    if (error !== null) throw new Error(error.message)
    return mapTeamRowToDomain(data)
  }

  // Écriture atomique team + joueurs via RPC. Le payload mappe le contrat
  // domaine { userId, displayName } vers le jsonb attendu par la RPC
  // { user_id, display_name }.
  async createTeam(
    tournamentId: string,
    name: string,
    players: Array<{ userId: string | null, displayName: string }>,
  ): Promise<Team> {
    const playersPayload = mapPlayersToRpcPayload(players)
    const { data: createdTeamId, error } = await this.client.rpc(
      'create_team_with_players',
      { p_tournament_id: tournamentId, p_name: name, p_players: playersPayload },
    )
    if (error !== null) throw new TeamError(parseTeamErrorCode(error))
    if (createdTeamId === null) {
      throw new Error('create_team_with_players returned null')
    }
    return this.getTeamByIdWithPlayers(createdTeamId)
  }

  async updateTeam(
    teamId: string,
    name: string,
    players: Array<{ userId: string | null, displayName: string }>,
  ): Promise<Team> {
    const playersPayload = mapPlayersToRpcPayload(players)
    const { data: updatedTeamId, error } = await this.client.rpc(
      'update_team_with_players',
      { p_team_id: teamId, p_name: name, p_players: playersPayload },
    )
    if (error !== null) throw new TeamError(parseTeamErrorCode(error))
    if (updatedTeamId === null) {
      throw new Error('update_team_with_players returned null')
    }
    return this.getTeamByIdWithPlayers(updatedTeamId)
  }

  async deleteTeam(id: string): Promise<void> {
    const { error, count } = await this.client
      .from('teams')
      .delete({ count: 'exact' })
      .eq('id', id)
    if (error !== null) throw new Error(error.message)
    SupabaseRepository.requireOneRowAffected(count, 'nothing_deleted')
  }

  // --- Matches ---

  async getMatchesByTournament(tournamentId: string): Promise<TournamentMatch[]> {
    const { data, error } = await this.client
      .from('tournament_matches')
      .select('*')
      .eq('tournament_id', tournamentId)
      // Sans ordre demandé, un match change de place quand son score est saisi.
      .order('created_at')
      .order('id')
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapMatchRowToDomain)
  }

  async updateMatch(match: TournamentMatch): Promise<void> {
    const { error, count } = await this.client
      .from('tournament_matches')
      .update(mapMatchDomainToUpdate(match), { count: 'exact' })
      .eq('id', match.id)
    if (error !== null) throw SupabaseRepository.toWriteError(error.message)
    SupabaseRepository.requireOneRowAffected(count, 'update_refused')
  }

  // --- Tournament members ---

  async getMembersByTournament(tournamentId: string): Promise<TournamentMember[]> {
    const { data, error } = await this.client
      .from('tournament_members')
      .select('*')
      .eq('tournament_id', tournamentId)
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapTournamentMemberRowToDomain)
  }

  async getMyMemberships(userId: string): Promise<TournamentMember[]> {
    const { data, error } = await this.client
      .from('tournament_members')
      .select('*')
      .eq('user_id', userId)
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapTournamentMemberRowToDomain)
  }

  async getInvitationsByTournament(tournamentId: string): Promise<TournamentInvitation[]> {
    const { data, error } = await this.client
      .from('tournament_invitations')
      .select('*')
      .eq('tournament_id', tournamentId)
      .order('created_at')
      .order('id')
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapTournamentInvitationRowToDomain)
  }

  // Invitation par pseudo. Pass-through total : pas de normalisation côté
  // client — la RPC fait `lower(trim(p_display_name))` côté DB. Les erreurs
  // métier (display_name_not_found, already_member, self_invite, not_owner)
  // sont mappées vers InviteMemberError via parseInviteErrorCode. Tout autre
  // cas (réseau, schéma DB inattendu, data null sans error) tombe dans le
  // code 'unknown'.
  async inviteMemberByDisplayName(
    tournamentId: string,
    displayName: string,
  ): Promise<TournamentInvitation> {
    const { data, error } = await this.client.rpc(
      'invite_tournament_member_by_display_name',
      { p_tournament_id: tournamentId, p_display_name: displayName },
    )
    if (error !== null) {
      throw new InviteMemberError(parseInviteErrorCode(error.message))
    }
    if (data === null) {
      throw new InviteMemberError('unknown')
    }
    return mapTournamentInvitationRowToDomain(data)
  }

  async cancelTournamentInvitation(invitationId: string): Promise<void> {
    const { error } = await this.client.rpc('cancel_tournament_invitation', {
      p_invitation_id: invitationId,
    })
    if (error !== null) {
      throw new InviteMemberError(parseInviteErrorCode(error.message))
    }
  }

  // Retrait d'un membre via la RPC remove_tournament_member (le DELETE direct
  // n'est plus autorisé depuis G.1 — policy retirée). Gates côté DB : owner,
  // tournoi non terminé, et member_in_team. Les codes métier remontent en
  // InviteMemberError (même mécanique que inviteMemberByDisplayName).
  async removeMember(memberId: string): Promise<void> {
    const { error } = await this.client.rpc('remove_tournament_member', {
      p_member_id: memberId,
    })
    if (error !== null) {
      throw new InviteMemberError(parseInviteErrorCode(error.message))
    }
  }

  // --- Accord et retrait du joueur ---

  private static throwOnInvitationError(error: { message: string } | null): void {
    if (error !== null) throw new InvitationError(parseInvitationErrorCode(error.message))
  }

  async getMyInvitations(): Promise<ReceivedInvitations> {
    const { data, error } = await this.client.rpc('get_my_invitations')
    SupabaseRepository.throwOnInvitationError(error)
    if (data === null) throw new InvitationError('unknown')
    return mapReceivedInvitationsJsonToDomain(data as unknown as RawReceivedInvitationsJson)
  }

  async acceptTournamentInvitation(invitationId: string): Promise<void> {
    const { error } = await this.client.rpc('accept_tournament_invitation', {
      p_invitation_id: invitationId,
    })
    SupabaseRepository.throwOnInvitationError(error)
  }

  async refuseTournamentInvitation(invitationId: string): Promise<void> {
    const { error } = await this.client.rpc('refuse_tournament_invitation', {
      p_invitation_id: invitationId,
    })
    SupabaseRepository.throwOnInvitationError(error)
  }

  async acceptFreeMatchInvitation(invitationId: string): Promise<void> {
    const { error } = await this.client.rpc('accept_free_match_invitation', {
      p_invitation_id: invitationId,
    })
    SupabaseRepository.throwOnInvitationError(error)
  }

  async refuseFreeMatchInvitation(invitationId: string): Promise<void> {
    const { error } = await this.client.rpc('refuse_free_match_invitation', {
      p_invitation_id: invitationId,
    })
    SupabaseRepository.throwOnInvitationError(error)
  }

  async leaveTournament(tournamentId: string): Promise<void> {
    const { error } = await this.client.rpc('leave_tournament', {
      p_tournament_id: tournamentId,
    })
    SupabaseRepository.throwOnInvitationError(error)
  }

  async leaveFreeMatch(matchId: string): Promise<void> {
    const { error } = await this.client.rpc('leave_free_match', { p_match_id: matchId })
    SupabaseRepository.throwOnInvitationError(error)
  }

  // --- Profiles ---
  // La table profiles est peuplée par le trigger DB au signup (cf.
  // migration C.1). Le repo ne fait ni insert ni delete : la RPC
  // get_profiles_by_ids pour les pseudos des autres, et pour soi la RPC
  // get_my_profile (lecture) et deux UPDATE (display_name, visibility).
  // En direct, chacun ne lit que sa propre ligne (20261227190000), et
  // jamais le réglage visibility, ni en select ni en RETURNING : seule
  // get_my_profile le rend, à son propriétaire. Le CONTENU d'un profil est
  // protégé en base, dans get_user_profile.

  async getMyProfile(): Promise<MyProfile | undefined> {
    const { data, error } = await this.client.rpc('get_my_profile')
    if (error !== null) throw new Error(error.message)
    // `returns table` : un tableau d'au plus une ligne — la sienne, résolue
    // sur auth.uid(). Vide = pas de ligne profiles (cas dégénéré).
    const myRow = data?.[0]
    return myRow === undefined ? undefined : mapMyProfileRowToDomain(myRow)
  }

  async getProfilesByIds(ids: string[]): Promise<Profile[]> {
    if (ids.length === 0) return []
    const uniqueIds = [...new Set(ids)]
    const { data, error } = await this.client.rpc('get_profiles_by_ids', {
      p_user_ids: uniqueIds,
    })
    if (error !== null) throw new Error(error.message)
    return (data ?? []).map(mapProfileRowToDomain)
  }

  // Relu par .single() : zéro ligne y est une erreur PostgREST (PGRST116),
  // pas un succès silencieux — pas de comptage ici. Son texte, technique,
  // atteint encore le toast : chantier « unification des erreurs » (roadmap).
  async updateMyProfile(userId: string, displayName: string): Promise<Profile> {
    const { data, error } = await this.client
      .from('profiles')
      .update({ display_name: displayName })
      .eq('id', userId)
      .select('id, display_name, created_at, updated_at')
      .single()
    if (error !== null) {
      // 23505 = unique_violation Postgres. On vérifie en plus le nom de
      // l'index pour ne pas confondre avec un futur autre unique sur
      // profiles (cf. index unique posé en D.1).
      const isDisplayNameConflict
        = error.code === '23505'
          && typeof error.message === 'string'
          && error.message.includes('profiles_display_name_lower_idx')
      if (isDisplayNameConflict) throw new ProfileError('display_name_taken')
      throw new Error(error.message)
    }
    return mapProfileRowToDomain(data)
  }

  // Pas de .select() : RETURNING lirait la colonne visibility, masquée
  // (grant SELECT par colonne) — 42501. Le compte de lignes, lui, ne lit
  // rien : c'est le seul signal de succès disponible (cf.
  // requireOneRowAffected — ce cas a été le premier corrigé, avant que le
  // défaut ne soit reconnu comme général).
  async updateMyProfileVisibility(userId: string, visibility: ProfileVisibility): Promise<void> {
    const { error, count } = await this.client
      .from('profiles')
      .update({ visibility }, { count: 'exact' })
      .eq('id', userId)
    if (error !== null) throw new Error(error.message)
    SupabaseRepository.requireOneRowAffected(count, 'update_refused')
  }

  async confirmMyProfile(displayName: string, visibility: ProfileVisibility): Promise<void> {
    const { error } = await this.client.rpc('confirm_my_profile', {
      p_display_name: displayName,
      p_visibility: visibility,
    })
    if (error === null) return
    if (error.message === 'display_name_taken') throw new ProfileError('display_name_taken')
    throw new Error(error.message)
  }

  async deleteMyAccount(): Promise<void> {
    const { error } = await this.client.rpc('delete_my_account')
    if (error !== null) throw new Error(error.message)
  }

  async getUserProfile(userId: string, viewpoint: ProfileViewpoint): Promise<UserProfileBundle> {
    // Le booléen est toujours envoyé explicitement (jamais omis) : le
    // point de vue fait partie du contrat de l'appel.
    const { data, error } = await this.client.rpc('get_user_profile', {
      p_user_id: userId,
      p_as_stranger: viewpoint === 'stranger',
    })
    if (error !== null) throw new Error(error.message)
    if (data === null) {
      throw new Error('get_user_profile returned null')
    }
    // Le retour de la RPC est typé Json (cf. database.types.ts). On le cast
    // vers la forme brute attendue par le mapper avant traduction. Pas de
    // classe d'erreur typée (cf. décision Phase J) : 'not_authenticated'
    // et 'not_owner' remontent tels quels dans le message de l'Error
    // standard.
    return mapUserProfileBundleJsonToDomain(data as RawUserProfileBundleJson)
  }

  // --- Free matches ---

  async getFreeMatchById(id: string): Promise<FreeMatch | undefined> {
    const { data, error } = await this.client
      .from('free_matches')
      .select(FREE_MATCH_WITH_PLAYERS)
      .eq('id', id)
      .maybeSingle()
    if (error !== null) throw new Error(error.message)
    if (data === null) return undefined
    return mapFreeMatchRowToDomain(data)
  }

  async createFreeMatch(input: CreateFreeMatchInput): Promise<string> {
    const payload = mapCreateFreeMatchInputToRpcPayload(input)
    // Cast ciblé : le type généré déclare p_played_on: string alors que la
    // RPC accepte NULL (« aujourd'hui » en date de Paris) — le générateur ne
    // connaît pas la nullabilité des arguments de fonction. La vraie forme
    // est celle de CreateFreeMatchRpcPayload.
    const { data, error } = await this.client.rpc(
      'create_free_match',
      payload as Database['public']['Functions']['create_free_match']['Args'],
    )
    if (error !== null) {
      throw new FreeMatchError(parseFreeMatchErrorCode(error.message))
    }
    if (typeof data !== 'string') throw new FreeMatchError('unknown')
    return data
  }

  async deleteFreeMatch(id: string): Promise<void> {
    const { error, count } = await this.client
      .from('free_matches')
      .delete({ count: 'exact' })
      .eq('id', id)
    if (error !== null) throw new Error(error.message)
    SupabaseRepository.requireOneRowAffected(count, 'nothing_deleted')
  }

  async findAccountByDisplayName(displayName: string): Promise<AccountMatch | undefined> {
    const { data, error } = await this.client.rpc('find_account_by_display_name', {
      p_display_name: displayName,
    })
    if (error !== null) throw new Error(error.message)
    const firstRow = (data ?? [])[0]
    return firstRow === undefined ? undefined : mapAccountMatchRowToDomain(firstRow)
  }

  // --- Amitié (A3) ---
  // Toutes les erreurs de ces RPC sont remontées en FriendshipError typée
  // (le message PostgREST est exactement le code) — jamais en Error nue :
  // c'est ce qui garantit qu'aucun code brut n'atteint un toast.

  async getFriendships(): Promise<FriendshipBundle> {
    const { data, error } = await this.client.rpc('get_friendships')
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
    if (data === null) throw new FriendshipError('unknown')
    // Retour typé Json (cf. database.types.ts) : cast vers la forme brute
    // attendue par le mapper, comme pour get_user_profile.
    return mapFriendshipsJsonToDomain(data as unknown as RawFriendshipsJson)
  }

  async requestFriendship(displayName: string): Promise<FriendshipRequestOutcome> {
    const { data, error } = await this.client.rpc('request_friendship', {
      p_display_name: displayName,
    })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
    if (data !== 'pending' && data !== 'accepted') throw new FriendshipError('unknown')
    return data
  }

  async acceptFriendship(userId: string): Promise<void> {
    const { error } = await this.client.rpc('accept_friendship', { p_user_id: userId })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
  }

  async refuseFriendship(userId: string): Promise<void> {
    const { error } = await this.client.rpc('refuse_friendship', { p_user_id: userId })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
  }

  async cancelFriendshipRequest(userId: string): Promise<void> {
    const { error } = await this.client.rpc('cancel_friendship_request', { p_user_id: userId })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
  }

  async removeFriendship(userId: string): Promise<void> {
    const { error } = await this.client.rpc('remove_friendship', { p_user_id: userId })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
  }

  async blockPlayer(userId: string): Promise<void> {
    const { error } = await this.client.rpc('block_player', { p_user_id: userId })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
  }

  async unblockPlayer(userId: string): Promise<void> {
    const { error } = await this.client.rpc('unblock_player', { p_user_id: userId })
    if (error !== null) {
      throw new FriendshipError(parseFriendshipErrorCode(error.message))
    }
  }
}
