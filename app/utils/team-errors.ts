import type { TeamErrorCode } from '../types'

// Traduction des refus des RPC create_team_with_players et
// update_team_with_players : de l'erreur brute vers un code typé, puis du
// code vers le message français affiché et vers la décision de recharger
// l'écran. Pur, exhaustif (les switch sans default font signaler par
// TypeScript tout code ajouté à TeamErrorCode).

// Codes levés tels quels par les RPC (`raise exception '<code>'`). Le nom déjà
// pris vient d'un index unique ; player_already_in_team aussi pour un joueur
// relié, et d'un message pour un joueur en attente.
const TEAM_ERROR_CODES_RAISED_BY_RPC: readonly TeamErrorCode[] = [
  'not_authenticated',
  'not_owner',
  'tournament_completed',
  'team_not_found',
  'invalid_player_count',
  'player_not_in_tournament',
  'player_user_not_found',
  'player_already_in_team',
]

const POSTGRES_UNIQUE_VIOLATION = '23505'
const UNIQUE_TEAM_NAME_INDEX = 'teams_unique_name_per_tournament'
const UNIQUE_PLAYER_INDEX = 'team_players_one_per_user_per_tournament'

// Le message n'est pas garanti : hors PostgREST (passerelle en panne, corps
// 502), l'objet d'erreur peut ne pas en porter.
export type RawTeamError = { message?: unknown, code?: unknown }

// Égalité stricte (après trim) sur les codes levés, même règle que
// start-tournament-errors. Les conflits d'unicité, eux, sont reconnus au
// code Postgres ET au nom de l'index, que Postgres cite dans une phrase.
export function parseTeamErrorCode(rawError: RawTeamError): TeamErrorCode {
  if (typeof rawError.message !== 'string') return 'unknown'
  const normalizedMessage = rawError.message.trim()
  if (rawError.code === POSTGRES_UNIQUE_VIOLATION) {
    if (normalizedMessage.includes(UNIQUE_TEAM_NAME_INDEX)) return 'team_name_taken'
    if (normalizedMessage.includes(UNIQUE_PLAYER_INDEX)) return 'player_already_in_team'
    return 'unknown'
  }
  const matchedCode = TEAM_ERROR_CODES_RAISED_BY_RPC.find(code => code === normalizedMessage)
  return matchedCode ?? 'unknown'
}

export function teamErrorMessage(code: TeamErrorCode): string {
  switch (code) {
    case 'not_authenticated':
      return 'Vous devez être connecté.'
    // Couvre aussi un tournoi supprimé ailleurs : la base ne distingue pas
    // les deux (anti-fuite). Le message reste vrai dans les deux cas.
    case 'not_owner':
      return 'Vous ne pouvez plus modifier ce tournoi.'
    case 'tournament_completed':
      return 'Ce tournoi est terminé, ses équipes ne peuvent plus changer.'
    case 'team_not_found':
      return "Cette équipe n'existe plus."
    case 'invalid_player_count':
      return 'Une équipe compte de 1 à 3 joueurs.'
    case 'player_not_in_tournament':
      return "Un des joueurs n'est plus invité à ce tournoi."
    case 'player_user_not_found':
      return "Le compte d'un des joueurs n'existe plus."
    case 'team_name_taken':
      return 'Une équipe de ce tournoi porte déjà ce nom.'
    case 'player_already_in_team':
      return 'Un des joueurs est déjà dans une autre équipe.'
    case 'unknown':
      return 'Une erreur est survenue. Réessayez.'
  }
}

// Vrai pour les refus qui disent « l'écran ment » : tournoi terminé, équipe
// supprimée, invité retiré ou joueur engagé ailleurs entre-temps.
// Faux pour not_owner (recharger un tournoi supprimé mènerait à une page
// introuvable, même choix que startTournamentErrorMeansStaleScreen) et pour
// ce que l'utilisateur corrige dans le formulaire, qui doit rester ouvert.
export function teamErrorMeansStaleScreen(code: TeamErrorCode): boolean {
  switch (code) {
    case 'tournament_completed':
    case 'team_not_found':
    case 'player_not_in_tournament':
    case 'player_already_in_team':
      return true
    case 'not_authenticated':
    case 'not_owner':
    case 'invalid_player_count':
    case 'player_user_not_found':
    case 'team_name_taken':
    case 'unknown':
      return false
  }
}
