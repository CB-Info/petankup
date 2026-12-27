import type { InvitationErrorCode } from '../types'

// Traduction des refus opposés au joueur : lire, accepter ou refuser une
// invitation, se retirer. Pur, exhaustif.

const KNOWN_INVITATION_ERROR_CODES: readonly InvitationErrorCode[] = [
  'not_authenticated',
  'invitation_not_found',
]

// Égalité stricte, même règle que start-tournament-errors. Le message n'est pas
// garanti (passerelle en panne) : tout le reste est `unknown`.
export function parseInvitationErrorCode(rawMessage: unknown): InvitationErrorCode {
  if (typeof rawMessage !== 'string') return 'unknown'
  const normalizedMessage = rawMessage.trim()
  return (
    KNOWN_INVITATION_ERROR_CODES.find(code => code === normalizedMessage) ?? 'unknown'
  )
}

export function invitationErrorMessage(code: InvitationErrorCode): string {
  switch (code) {
    case 'not_authenticated':
      return 'Vous devez être connecté.'
    case 'invitation_not_found':
      return "Cette invitation n'existe plus."
    case 'unknown':
      return 'Une erreur est survenue. Réessayez.'
  }
}
