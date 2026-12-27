import { InvitationError } from '../types'
import { invitationErrorMessage } from '../utils/invitation-errors'

// Annonce d'un refus de la base sur une invitation ou un retrait. Rend true si
// l'erreur était de ce domaine.
export function useInvitationFeedback() {
  const toast = useToast()

  function announceInvitationRefusal(error: unknown): error is InvitationError {
    if (!(error instanceof InvitationError)) return false
    const isUnexpectedFailure = error.code === 'unknown'
    toast.add({
      title: invitationErrorMessage(error.code),
      color: isUnexpectedFailure ? 'error' : 'warning',
      icon: isUnexpectedFailure ? 'i-lucide-alert-triangle' : 'i-lucide-info',
    })
    return true
  }

  return { announceInvitationRefusal }
}
