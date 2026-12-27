import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { createRepository } from '../repositories'
import type { TournamentRepository } from '../repositories'
import type { Database } from '../types/database.types'
import type { ReceivedInvitations } from '../types'
import { useIdentityStore } from './identity'

// Les invitations reçues : personne n'est relié à une partie sans les avoir
// acceptées. Dépend du store identity seul ; la page recharge les tournois
// après un accord.
export const useInvitationStore = defineStore('invitation', () => {
  const client = useSupabaseClient<Database>()
  const session = useSupabaseSession()
  const repository: TournamentRepository = createRepository(client)
  const identityStore = useIdentityStore()

  // null = jamais chargé. Une liste en place reste affichée pendant une
  // relecture.
  const receivedInvitations = ref<ReceivedInvitations | null>(null)
  const lastLoadInvitationsError = ref<unknown>(null)

  // La réponse en vol, pour un :loading par bouton.
  type InvitationAnswer = 'accept' | 'refuse'
  const pendingAnswer = ref<{ invitationId: string, answer: InvitationAnswer } | null>(null)

  const hasInvitations = computed<boolean>(() => {
    const invitations = receivedInvitations.value
    if (invitations === null) return false
    return invitations.tournaments.length > 0 || invitations.freeMatches.length > 0
  })

  // Seule la dernière lecture a le droit d'écrire, et jamais une lecture partie
  // avant une réponse : elle ferait réapparaître l'invitation.
  let lastLoadRequestId = 0

  // Ne throw jamais : l'erreur va dans lastLoadInvitationsError.
  async function loadInvitations(): Promise<void> {
    const userId = identityStore.currentUserId
    if (userId === null) return
    const requestId = ++lastLoadRequestId
    const isOutdated = () =>
      requestId !== lastLoadRequestId || identityStore.currentUserId !== userId

    lastLoadInvitationsError.value = null
    try {
      const invitations = await repository.getMyInvitations()
      if (!isOutdated()) receivedInvitations.value = invitations
    }
    catch (error) {
      if (!isOutdated()) lastLoadInvitationsError.value = error
    }
  }

  function forgetInvitation(invitationId: string): void {
    const invitations = receivedInvitations.value
    if (invitations === null) return
    receivedInvitations.value = {
      tournaments: invitations.tournaments.filter(({ id }) => id !== invitationId),
      freeMatches: invitations.freeMatches.filter(({ id }) => id !== invitationId),
    }
  }

  // THROW (InvitationError) vers l'écran, qui l'annonce.
  async function sendAnswer(
    invitationId: string,
    answer: InvitationAnswer,
    write: (invitationId: string) => Promise<void>,
  ): Promise<void> {
    identityStore.requireAuthenticatedUserId()
    pendingAnswer.value = { invitationId, answer }
    try {
      await write(invitationId)
      ++lastLoadRequestId
      forgetInvitation(invitationId)
    }
    finally {
      pendingAnswer.value = null
    }
  }

  async function acceptTournamentInvitation(invitationId: string): Promise<void> {
    return sendAnswer(invitationId, 'accept', id => repository.acceptTournamentInvitation(id))
  }

  async function refuseTournamentInvitation(invitationId: string): Promise<void> {
    return sendAnswer(invitationId, 'refuse', id => repository.refuseTournamentInvitation(id))
  }

  async function acceptFreeMatchInvitation(invitationId: string): Promise<void> {
    return sendAnswer(invitationId, 'accept', id => repository.acceptFreeMatchInvitation(id))
  }

  async function refuseFreeMatchInvitation(invitationId: string): Promise<void> {
    return sendAnswer(invitationId, 'refuse', id => repository.refuseFreeMatchInvitation(id))
  }

  // Rien ne survit à une session.
  watch(
    () => session.value,
    (currentSession) => {
      if (currentSession !== null) return
      ++lastLoadRequestId
      receivedInvitations.value = null
      lastLoadInvitationsError.value = null
      pendingAnswer.value = null
    },
    { immediate: true },
  )

  return {
    receivedInvitations,
    lastLoadInvitationsError,
    pendingAnswer,
    hasInvitations,
    loadInvitations,
    acceptTournamentInvitation,
    refuseTournamentInvitation,
    acceptFreeMatchInvitation,
    refuseFreeMatchInvitation,
  }
})
