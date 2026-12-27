import type {
  FreeMatchSide,
  ReceivedFreeMatchInvitation,
  ReceivedTournamentInvitation,
} from '../types'
import { formatDate } from './format'

// Ce qu'un invité lit avant de répondre.
export type InvitationSummary = {
  kicker: string
  title: string
  details: string[]
}

// Accepter rend le pseudo visible : l'invité doit le savoir avant.
const PUBLIC_TOURNAMENT_NOTICE
  = 'Tournoi public : votre pseudo y est visible, même sans compte.'
const PUBLIC_FREE_MATCH_NOTICE
  = 'Match public : tout joueur connecté peut le voir.'

export function describeTournamentInvitation(
  invitation: ReceivedTournamentInvitation,
): InvitationSummary {
  const dateAndPlace = [formatDate(invitation.date), invitation.location]
    .filter(part => part !== undefined)
    .join(' · ')
  const details = [
    dateAndPlace,
    invitation.teamName === null ? null : `Dans l'équipe « ${invitation.teamName} »`,
    invitation.visibility === 'public' ? PUBLIC_TOURNAMENT_NOTICE : null,
  ]
  return {
    kicker: `${invitation.organizerName ?? 'Un organisateur'} vous invite à un tournoi`,
    title: invitation.tournamentName,
    details: details.filter(detail => detail !== null),
  }
}

export function describeFreeMatchInvitation(
  invitation: ReceivedFreeMatchInvitation,
): InvitationSummary {
  function namesOnSide(side: FreeMatchSide): string {
    return invitation.players
      .filter(player => player.side === side)
      .map(player => player.displayName)
      .join(', ')
  }

  const details = [
    `${namesOnSide('A')} contre ${namesOnSide('B')}`,
    invitation.visibility === 'public' ? PUBLIC_FREE_MATCH_NOTICE : null,
  ]
  return {
    kicker: `${invitation.creatorName ?? 'Un joueur'} a noté un match avec vous`,
    title: `${formatDate(invitation.playedOn)} · ${invitation.scoreA} à ${invitation.scoreB}`,
    details: details.filter(detail => detail !== null),
  }
}
