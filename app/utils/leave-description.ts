import type { FreeMatch, TournamentVisibility } from '../types'

const NAME_STAYS_WRITTEN = 'Votre pseudo restera écrit, sans lien avec votre compte.'

type TournamentToLeave = {
  visibility: TournamentVisibility
  isOrganizedByMe: boolean
}

// Ce que perd un joueur qui se retire d'un tournoi.
export function describeTournamentLeave(tournament: TournamentToLeave): string {
  const losesAccess
    = tournament.visibility === 'private' && !tournament.isOrganizedByMe
  const sentences = [
    NAME_STAYS_WRITTEN,
    'Ce tournoi ne comptera plus dans votre journal ni dans vos statistiques.',
    losesAccess ? 'Il est privé : vous ne pourrez plus l\'ouvrir.' : null,
    tournament.isOrganizedByMe
      ? null
      : 'Pour revenir, il vous faudra une nouvelle invitation de l\'organisateur.',
  ]
  return sentences.filter(sentence => sentence !== null).join(' ')
}

// Un match libre n'existe que pour les comptes qui y sont reliés : le retrait
// du dernier le supprime. Personne n'y est réinvité.
export function describeFreeMatchLeave(players: FreeMatch['players']): string {
  const linkedPlayerCount = players.filter(player => player.userId !== null).length
  if (linkedPlayerCount <= 1) {
    return 'Aucun autre compte n\'est relié à ce match : le match sera supprimé. Cette action est définitive.'
  }
  return `${NAME_STAYS_WRITTEN} Ce match ne comptera plus dans votre journal ni dans vos statistiques. Cette action est définitive.`
}
