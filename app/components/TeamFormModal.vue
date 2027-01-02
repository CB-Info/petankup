<script setup lang="ts">
// Pattern d'erreurs : les actions du store throw ; on attrape ici. Un refus
// de la base (TeamError) est annoncé traduit par useTeamFeedback ; le reste
// passe par useErrorToast.
import type { Team, TeamPlayer } from '../types'
import { teamErrorMeansStaleScreen } from '../utils/team-errors'
import { teamSchema } from '../utils/teamSchema'
import { computeNextTeamNameDefault } from '../utils/team-defaults'
import { computeAvailablePlayerOptions } from '../utils/team-player-options'

const props = defineProps<{
  open: boolean
  team?: Team | null
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'saved', team: Team): void
  // refused : la base a refusé parce que l'écran est périmé — la modale l'a
  // annoncé et s'est fermée, la page recharge le tournoi.
  (e: 'refused'): void
}>()

const tournamentStore = useTournamentStore()
const {
  teams,
  currentTournament,
  currentTournamentMembers,
  currentTournamentInvitations,
} = storeToRefs(tournamentStore)
const profileStore = useProfileStore()
const { profileById } = storeToRefs(profileStore)
const { showError } = useErrorToast()
const { announceTeamRefusal } = useTeamFeedback()

const MAX_PLAYERS_PER_TEAM = 3
// Une doublette, la formation la plus courante. Un emplacement vide est ignoré.
const DEFAULT_PLAYER_SLOT_COUNT = 2

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})

const isEditMode = computed(() => props.team != null)

const modalTitle = computed(() =>
  isEditMode.value ? "Modifier l'équipe" : 'Ajouter une équipe',
)

const submitLabel = computed(() => (isEditMode.value ? 'Modifier' : 'Ajouter'))

// Un slot = un joueur : lié à un compte (userId non-null) ou libre (userId
// null, nom saisi). PlayerSlotInput maintient ce couple via deux v-model.
type PlayerSlot = { userId: string | null, displayName: string }

function createEmptyPlayerSlots(): PlayerSlot[] {
  return Array.from({ length: DEFAULT_PLAYER_SLOT_COUNT }, () => ({
    userId: null,
    displayName: '',
  }))
}

const state = reactive<{ name: string, players: PlayerSlot[] }>({
  name: '',
  players: createEmptyPlayerSlots(),
})

// Un invité en attente garde son compte dans le slot : sans lui, corriger
// l'équipe ferait de lui un joueur libre et détacherait son invitation.
function playerToSlot(player: TeamPlayer): PlayerSlot {
  return {
    userId: player.userId ?? player.pendingUserId ?? null,
    displayName: player.displayNameSnapshot,
  }
}

// Le state du formulaire reflète la team passée à l'ouverture, et repart à
// zéro pour une création (nom prérempli "Équipe N", cf. F.2). Recalculé à
// chaque ouverture via le watch ci-dessous.
function resetStateFromProps() {
  if (props.team) {
    state.name = props.team.name
    state.players = props.team.players.map(playerToSlot)
  }
  else {
    state.name = computeNextTeamNameDefault(teams.value.map(team => team.name))
    state.players = createEmptyPlayerSlots()
  }
}

// Hydrate les pseudos de l'owner + des invités à l'ouverture, pour que le
// sélecteur affiche les pseudos live. Idempotent + fire-and-forget.
function hydrateMemberProfiles() {
  const ownerId = currentTournament.value?.ownerId
  if (!ownerId) return
  const ids = [
    ownerId,
    ...currentTournamentMembers.value.map(member => member.userId),
    ...currentTournamentInvitations.value.map(invitation => invitation.userId),
  ]
  void profileStore.loadProfilesByIds(ids)
}

watch(
  () => [props.open, props.team] as const,
  ([isOpen]) => {
    if (isOpen) {
      resetStateFromProps()
      hydrateMemberProfiles()
    }
  },
  { immediate: true },
)

// Options de base du sélecteur (owner + invités, avec grisage des engagements
// dans d'autres équipes). Recalculées quand membres / profils / équipes changent.
const baseOptions = computed(() => {
  const ownerId = currentTournament.value?.ownerId
  if (!ownerId) return []
  return computeAvailablePlayerOptions({
    ownerId,
    members: currentTournamentMembers.value,
    invitations: currentTournamentInvitations.value,
    profileById: profileById.value,
    teams: teams.value,
    editingTeamId: props.team?.id ?? null,
  })
})

// Pour un slot donné, on grise en plus les invités déjà choisis dans les
// AUTRES slots de l'équipe en cours (un même invité ne peut pas occuper deux
// slots — déjà bloqué côté Zod + DB, l'UI le reflète).
function optionsForSlot(slotIndex: number) {
  const userIdsInOtherSlots = new Set(
    state.players
      .filter((_, index) => index !== slotIndex)
      .map(slot => slot.userId)
      .filter((userId): userId is string => userId !== null),
  )
  return baseOptions.value.map(option => ({
    ...option,
    disabled: option.disabled || userIdsInOtherSlots.has(option.userId),
    disabledReason: userIdsInOtherSlots.has(option.userId)
      ? 'déjà sélectionné'
      : option.disabledReason,
  }))
}

function slotPlaceholder(slotIndex: number): string {
  const playerLabel = `Joueur ${slotIndex + 1}`
  return slotIndex === 0 ? playerLabel : `${playerLabel} (facultatif)`
}

function addPlayerSlot() {
  if (state.players.length < MAX_PLAYERS_PER_TEAM) {
    state.players.push({ userId: null, displayName: '' })
  }
}

function removePlayerAt(slotIndex: number) {
  state.players.splice(slotIndex, 1)
}

// Le schéma Zod valide les joueurs non vides, donc on nettoie avant validation :
// trim du displayName + suppression des slots laissés vides.
function buildSubmissionPayload() {
  const trimmedName = state.name.trim()
  const filteredPlayers = state.players
    .map(slot => ({ userId: slot.userId, displayName: slot.displayName.trim() }))
    .filter(slot => slot.displayName.length > 0)
  return { name: trimmedName, players: filteredPlayers }
}

const trimmedFormState = computed(() => buildSubmissionPayload())

// Les erreurs apparaissent à la validation du formulaire, puis s'effacent dès
// que la saisie les corrige. Valider à la fermeture de la liste des joueurs
// lirait l'état d'avant le choix et réclamerait un joueur déjà saisi.
const teamForm = useTemplateRef('teamForm')

watch(trimmedFormState, () => {
  const form = teamForm.value
  if (form && form.getErrors().length > 0) void form.validate({ silent: true })
}, { flush: 'post' })

const isSubmitting = ref(false)

async function onSubmit() {
  if (isSubmitting.value) return
  isSubmitting.value = true
  try {
    const payload = buildSubmissionPayload()
    let savedTeam: Team
    if (props.team) {
      savedTeam = await tournamentStore.updateTeam(
        props.team.id,
        payload.name,
        payload.players,
      )
    }
    else {
      savedTeam = await tournamentStore.addTeam({
        name: payload.name,
        players: payload.players,
      })
    }
    emit('saved', savedTeam)
    openModel.value = false
  }
  catch (error) {
    if (announceTeamRefusal(error)) {
      if (teamErrorMeansStaleScreen(error.code)) {
        openModel.value = false
        emit('refused')
      }
    }
    else {
      showError(error)
    }
  }
  finally {
    isSubmitting.value = false
  }
}

function close() {
  openModel.value = false
}
</script>

<template>
  <!-- dismissible : toucher à côté ne ferme pas, la saisie serait perdue. -->
  <UModal
    v-model:open="openModel"
    :title="modalTitle"
    :dismissible="false"
  >
    <template #body>
      <UForm
        ref="teamForm"
        :schema="teamSchema"
        :state="trimmedFormState"
        :validate-on="[]"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField
          label="Nom de l'équipe"
          name="name"
        >
          <UInput
            v-model="state.name"
            placeholder="Ex : Les Invincibles"
            class="w-full"
          />
        </UFormField>

        <UFormField
          label="Joueurs"
          name="players"
          help="Un prénom suffit, sans compte."
        >
          <div class="space-y-2">
            <div
              v-for="(slot, slotIndex) in state.players"
              :key="slotIndex"
              class="flex items-center gap-2"
            >
              <PlayerSlotInput
                v-model:user-id="slot.userId"
                v-model:display-name="slot.displayName"
                :options="optionsForSlot(slotIndex)"
                :placeholder="slotPlaceholder(slotIndex)"
                class="flex-1"
              />
              <UButton
                v-if="slotIndex > 0"
                variant="ghost"
                color="neutral"
                icon="i-lucide-x"
                :aria-label="`Retirer le joueur ${slotIndex + 1}`"
                @click="removePlayerAt(slotIndex)"
              />
            </div>
            <UButton
              v-if="state.players.length < MAX_PLAYERS_PER_TEAM"
              variant="ghost"
              color="neutral"
              icon="i-lucide-plus"
              @click="addPlayerSlot"
            >
              Ajouter un joueur
            </UButton>
          </div>
        </UFormField>

        <div class="flex flex-col gap-2 pt-2">
          <UButton
            type="submit"
            color="primary"
            size="lg"
            :loading="isSubmitting"
            block
          >
            {{ submitLabel }}
          </UButton>
          <UButton
            type="button"
            variant="ghost"
            color="neutral"
            block
            @click="close"
          >
            Annuler
          </UButton>
        </div>
      </UForm>
    </template>
  </UModal>
</template>
