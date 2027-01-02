<script setup lang="ts">
// Saisie d'un joueur de match libre : un nom tapé au clavier, puis — au blur
// ou à Entrée — recherche du compte portant EXACTEMENT ce pseudo. Trouvé :
// proposition d'inviter ce compte (pseudo canonique ; le match ne compte pour
// lui que s'il accepte). Non
// trouvé : joueur libre, cas nominal (aucune erreur). Pas de liste où
// piocher (un match libre n'a pas d'invités), pas de recherche à la frappe :
// une requête par nom distinct, mémorisée par slot.
//
// Le parent maintient { userId, displayName } via deux v-model, comme
// PlayerSlotInput. Trois états visuels : verrouillé (le créateur : pas de
// saisie, pas d'annulation), invité (pseudo canonique + Annuler), libre (saisie).
// La distinction compte / joueur libre est visible sur chaque ligne avant
// l'enregistrement.
import type { AccountMatch } from '../types'

const props = withDefaults(
  defineProps<{
    userId: string | null
    displayName: string
    placeholder: string
    // Comptes déjà présents ailleurs dans le match : « Inviter » est refusé pour
    // eux (un compte ne joue qu'une fois — règle Zod + base, reflétée ici).
    takenUserIds: string[]
    locked?: boolean
  }>(),
  { locked: false },
)

const emit = defineEmits<{
  (e: 'update:userId', value: string | null): void
  (e: 'update:displayName', value: string): void
}>()

const profileStore = useProfileStore()
const { showError } = useErrorToast()

type AccountLookup = {
  // Même normalisation que la base (lower(trim)) : retaper le même nom avec
  // une autre casse ne relance pas la requête.
  normalizedName: string
  account: AccountMatch | null
}

// Dernière recherche effectuée pour ce slot. Sert de mémo et de source du
// statut affiché, tant que le nom saisi lui correspond encore.
const lastLookup = ref<AccountLookup | null>(null)
const isLookingUp = ref(false)

function normalizeName(name: string): string {
  return name.trim().toLowerCase()
}

const normalizedDisplayName = computed(() => normalizeName(props.displayName))

const lookupForCurrentName = computed<AccountLookup | null>(() => {
  const lookup = lastLookup.value
  if (lookup === null || lookup.normalizedName !== normalizedDisplayName.value) return null
  return lookup
})

const foundAccount = computed<AccountMatch | null>(
  () => lookupForCurrentName.value?.account ?? null,
)

const isKnownFreePlayer = computed(
  () => lookupForCurrentName.value !== null && foundAccount.value === null,
)

const foundAccountIsAlreadyInMatch = computed(() => {
  const account = foundAccount.value
  return account !== null && props.takenUserIds.includes(account.userId)
})

function onInput(value: string | number) {
  emit('update:displayName', String(value))
}

// Une seule recherche à la fois : qui en redemande une attend celle en cours.
let lookupInProgress: Promise<void> | null = null

function lookupAccount(): Promise<void> {
  lookupInProgress ??= searchAccountByName().finally(() => {
    lookupInProgress = null
  })
  return lookupInProgress
}

async function searchAccountByName() {
  if (props.userId !== null) return
  const normalizedName = normalizedDisplayName.value
  if (normalizedName === '') return
  if (lastLookup.value?.normalizedName === normalizedName) return

  isLookingUp.value = true
  try {
    const account = await profileStore.findAccountByDisplayName(props.displayName)
    lastLookup.value = { normalizedName, account }
  }
  catch (error) {
    showError(error)
  }
  finally {
    isLookingUp.value = false
  }
}

function inviteAccount() {
  const account = foundAccount.value
  if (account === null || foundAccountIsAlreadyInMatch.value) return
  emit('update:userId', account.userId)
  emit('update:displayName', account.displayName)
}

// Annuler garde le pseudo canonique comme nom libre (modifiable) ; le mémo
// de recherche s'applique toujours, la proposition « Inviter » réapparaît.
function cancelInvitation() {
  emit('update:userId', null)
}

// Le compte que le joueur pourrait encore inviter, une fois la recherche
// finie. Demandé avant de passer à la question suivante, où la proposition disparaîtrait.
async function findAccountToInvite(): Promise<AccountMatch | null> {
  await lookupAccount()
  const canBeInvited
    = props.userId === null && !foundAccountIsAlreadyInMatch.value
  return canBeInvited ? foundAccount.value : null
}

defineExpose({ findAccountToInvite })
</script>

<template>
  <div>
    <div
      v-if="userId !== null"
      class="flex min-h-14 items-center gap-2.5 rounded-(--pk-r-md) bg-(--pk-page) ps-4"
      :class="locked ? 'pe-4' : 'pe-1'"
    >
      <span class="min-w-0 flex-1 truncate text-base text-(--pk-ink)">
        {{ displayName }}
      </span>
      <span class="shrink-0 text-[15px] text-(--pk-subtle)">
        {{ locked ? 'Vous' : 'Sera invité' }}
      </span>
      <UButton
        v-if="!locked"
        variant="ghost"
        color="neutral"
        class="shrink-0"
        :aria-label="`Ne pas inviter ${displayName}`"
        @click="cancelInvitation"
      >
        Annuler
      </UButton>
    </div>

    <template v-else>
      <UInput
        variant="soft"
        :model-value="displayName"
        :placeholder="placeholder"
        :loading="isLookingUp"
        autocomplete="off"
        class="w-full"
        @update:model-value="onInput"
        @blur="lookupAccount"
        @keydown.enter.prevent="lookupAccount"
      />

      <div v-if="foundAccount" class="mt-1.5 flex flex-wrap items-center gap-2">
        <UBadge color="neutral" variant="subtle" size="sm">
          {{ foundAccount.displayName }} a un compte
        </UBadge>
        <UButton
          color="primary"
          variant="soft"
          :disabled="foundAccountIsAlreadyInMatch"
          @click="inviteAccount"
        >
          Inviter
        </UButton>
        <span
          v-if="foundAccountIsAlreadyInMatch"
          class="text-sm text-(--pk-subtle)"
        >
          déjà dans le match
        </span>
      </div>
      <div v-else-if="isKnownFreePlayer" class="mt-1.5">
        <UBadge color="neutral" variant="subtle" size="sm">
          Joueur libre
        </UBadge>
      </div>
    </template>
  </div>
</template>
