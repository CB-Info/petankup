import type { StartTournamentErrorCode, TournamentFormat } from '../types'
import { MIN_TEAMS_FOR_POOLS } from './pools'

// Traduction des refus des RPC start_tournament et start_pool_tournament : du message brut
// PostgREST vers un code typé, puis du code vers le message français affiché
// et vers la décision de recharger l'écran. Pur, exhaustif (les switch sans
// default font signaler par TypeScript tout code ajouté à
// StartTournamentErrorCode).

const KNOWN_START_TOURNAMENT_ERROR_CODES: readonly Exclude<StartTournamentErrorCode, 'unknown'>[] = [
  'not_authenticated',
  'not_owner',
  'tournament_not_draft',
  'wrong_tournament_format',
  'not_enough_teams',
  'matches_already_generated',
  'invalid_bracket_size',
  'invalid_pools',
  'incomplete_pools',
  'invalid_matches',
  'incomplete_matches',
]

// Le message PostgREST d'un `raise exception 'code'` est exactement le code.
// Égalité stricte (après trim), même règle que free-match-errors et
// friendship-errors : un code embarqué dans un message plus long (« error:
// not_owner … ») ne doit pas passer pour un refus typé, et un futur code qui
// en contiendrait un autre ne créerait aucune ambiguïté. Le message n'est
// pas garanti : hors PostgREST (passerelle en panne, corps 502), l'objet
// d'erreur peut ne pas en porter — tout ce qui n'est pas une chaîne est
// `unknown`, jamais une exception technique.
export function parseStartTournamentErrorCode(rawMessage: unknown): StartTournamentErrorCode {
  if (typeof rawMessage !== 'string') return 'unknown'
  const normalizedMessage = rawMessage.trim()
  const matchedCode = KNOWN_START_TOURNAMENT_ERROR_CODES.find(code => code === normalizedMessage)
  return matchedCode ?? 'unknown'
}

// Le format ne change que le minimum d'équipes annoncé.
export function startTournamentErrorMessage(
  code: StartTournamentErrorCode,
  format: TournamentFormat,
): string {
  switch (code) {
    case 'not_authenticated':
      return 'Vous devez être connecté.'
    case 'not_owner':
      return "Seul l'organisateur peut lancer ce tournoi."
    case 'tournament_not_draft':
      return 'Ce tournoi a déjà été lancé.'
    case 'wrong_tournament_format':
      return "Le format de ce tournoi a changé entre-temps. Vérifiez-le, puis relancez le tournoi."
    case 'not_enough_teams':
      return format === 'pools'
        ? `Il faut au moins ${MIN_TEAMS_FOR_POOLS} équipes pour lancer un tournoi en poules.`
        : 'Il faut au moins deux équipes pour lancer le tournoi.'
    case 'matches_already_generated':
      return 'Les matchs de ce tournoi existent déjà.'
    case 'invalid_matches':
      return "Les matchs n'ont pas pu être enregistrés. Rechargez la page et réessayez."
    case 'invalid_bracket_size':
    case 'invalid_pools':
    case 'incomplete_pools':
    case 'incomplete_matches':
      return 'Les équipes ont changé entre-temps. Vérifiez-les, puis relancez le tournoi.'
    case 'unknown':
      return 'Une erreur est survenue. Réessayez.'
  }
}

// Vrai pour les refus qui disent « l'écran ment » : le tournoi a été lancé
// ou terminé ailleurs, ses matchs existent déjà, il ne reste plus assez
// d'équipes, ou une équipe a été ajoutée ailleurs (incomplete_matches). En
// poules, une équipe ajoutée ou retirée ailleurs fausse aussi le tirage
// (incomplete_pools, invalid_pools) ou la taille du tableau choisie
// (invalid_bracket_size). La page recharge alors le tournoi en place.
// Faux pour not_owner (un droit refusé ; il couvre aussi un tournoi disparu
// — anti-fuite côté base — mais recharger mènerait à une page introuvable :
// choix assumé), pour invalid_matches (plusieurs causes, dont un lot mal
// formé où recharger n'a aucun sens ; une équipe disparue alors qu'il en
// reste deux tombe ici), pour une session perdue et pour une panne.
// matches_already_generated : la base interdit désormais un brouillon avec
// matchs (20260925120000) ; le code reste traité tant que la RPC le lève.
export function startTournamentErrorMeansStaleScreen(code: StartTournamentErrorCode): boolean {
  switch (code) {
    case 'tournament_not_draft':
    case 'wrong_tournament_format':
    case 'not_enough_teams':
    case 'matches_already_generated':
    case 'invalid_bracket_size':
    case 'invalid_pools':
    case 'incomplete_pools':
    case 'incomplete_matches':
      return true
    case 'not_authenticated':
    case 'not_owner':
    case 'invalid_matches':
    case 'unknown':
      return false
  }
}
