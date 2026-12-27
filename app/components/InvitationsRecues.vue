<script setup lang="ts">
// Les invitations en attente de réponse, en tête de l'accueil. Rien ne
// s'affiche quand il n'y en a pas.
import type {
  ReceivedFreeMatchInvitation,
  ReceivedTournamentInvitation,
} from '../types'
import {
  describeFreeMatchInvitation,
  describeTournamentInvitation,
} from '../utils/invitation-display'

const emit = defineEmits<{
  // Le tournoi accepté doit rejoindre la liste de l'accueil.
  tournamentAccepted: []
}>()

const invitationStore = useInvitationStore()
const {
  receivedInvitations,
  lastLoadInvitationsError,
  pendingAnswer,
  hasInvitations,
} = storeToRefs(invitationStore)
const { currentUserId } = storeToRefs(useIdentityStore())
const { announceInvitationRefusal } = useInvitationFeedback()
const { showError } = useErrorToast()
const toast = useToast()

// Relues à chaque ouverture de l'accueil : elles arrivent en cours de session.
watch(
  currentUserId,
  (userId) => {
    if (userId !== null) void invitationStore.loadInvitations()
  },
  { immediate: true },
)

const loadingHasFailed = computed(
  () => receivedInvitations.value === null && lastLoadInvitationsError.value !== null,
)

function pendingAnswerFor(invitationId: string) {
  const pending = pendingAnswer.value
  return pending?.invitationId === invitationId ? pending.answer : null
}

// Rend false si la réponse n'a pas été enregistrée ; le refus est alors annoncé
// et la liste relue, car une invitation annulée n'y a plus sa place.
async function trySendingAnswer(sendAnswer: () => Promise<void>): Promise<boolean> {
  try {
    await sendAnswer()
    return true
  }
  catch (error) {
    if (!announceInvitationRefusal(error)) showError(error)
    await invitationStore.loadInvitations()
    return false
  }
}

function announceAcceptance(title: string, buttonLabel: string, path: string) {
  toast.add({
    title,
    color: 'success',
    icon: 'i-lucide-check',
    actions: [{ label: buttonLabel, onClick: () => void navigateTo(path) }],
  })
}

function announceInvitationRefused() {
  toast.add({ title: 'Invitation refusée', color: 'neutral', icon: 'i-lucide-check' })
}

async function acceptTournament(invitation: ReceivedTournamentInvitation) {
  const isSaved = await trySendingAnswer(() =>
    invitationStore.acceptTournamentInvitation(invitation.id),
  )
  if (!isSaved) return
  emit('tournamentAccepted')
  announceAcceptance(
    'Vous participez au tournoi',
    'Voir le tournoi',
    `/tournaments/${invitation.tournamentId}`,
  )
}

async function refuseTournament(invitation: ReceivedTournamentInvitation) {
  const isSaved = await trySendingAnswer(() =>
    invitationStore.refuseTournamentInvitation(invitation.id),
  )
  if (isSaved) announceInvitationRefused()
}

async function acceptFreeMatch(invitation: ReceivedFreeMatchInvitation) {
  const isSaved = await trySendingAnswer(() =>
    invitationStore.acceptFreeMatchInvitation(invitation.id),
  )
  if (!isSaved) return
  announceAcceptance(
    'Match ajouté à votre journal',
    'Voir le match',
    `/free-matches/${invitation.matchId}`,
  )
}

async function refuseFreeMatch(invitation: ReceivedFreeMatchInvitation) {
  const isSaved = await trySendingAnswer(() =>
    invitationStore.refuseFreeMatchInvitation(invitation.id),
  )
  if (isSaved) announceInvitationRefused()
}
</script>

<template>
  <section v-if="loadingHasFailed" class="flex items-center justify-between gap-3">
    <p class="font-sans text-sm text-(--pk-subtle)">
      Vos invitations n'ont pas pu être chargées.
    </p>
    <UButton
      variant="ghost"
      color="primary"
      class="h-11 shrink-0"
      @click="invitationStore.loadInvitations()"
    >
      Réessayer
    </UButton>
  </section>

  <section v-else-if="receivedInvitations && hasInvitations">
    <h2
      class="mb-3 font-disp text-[11px] font-extrabold tracking-[0.14em] uppercase text-(--pk-subtle)"
    >
      Invitations
    </h2>
    <ul class="space-y-2.75">
      <li v-for="invitation in receivedInvitations.tournaments" :key="invitation.id">
        <CarteInvitation
          v-bind="describeTournamentInvitation(invitation)"
          :pending-answer="pendingAnswerFor(invitation.id)"
          @accept="acceptTournament(invitation)"
          @refuse="refuseTournament(invitation)"
        />
      </li>
      <li v-for="invitation in receivedInvitations.freeMatches" :key="invitation.id">
        <CarteInvitation
          v-bind="describeFreeMatchInvitation(invitation)"
          :pending-answer="pendingAnswerFor(invitation.id)"
          @accept="acceptFreeMatch(invitation)"
          @refuse="refuseFreeMatch(invitation)"
        />
      </li>
    </ul>
  </section>
</template>
