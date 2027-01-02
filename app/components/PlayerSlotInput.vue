<script setup lang="ts">
// Sélecteur d'un joueur d'équipe : un invité du tournoi (option du dropdown,
// pseudo live) OU un nom libre saisi au clavier. Encapsule la complexité du
// combobox Nuxt UI (USelectMenu searchable + create-item) pour que le parent
// (TeamFormModal) ne manipule qu'un couple { userId, displayName }.
//
// Le parent maintient userId et displayName séparément (v-model:user-id /
// v-model:display-name) ; ce composant traduit la sélection/création en ces
// deux émissions.
import type { PlayerOption } from '../utils/team-player-options'
import { resolveTypedPlayer } from '../utils/typed-player-name'

const props = defineProps<{
  userId: string | null
  displayName: string
  options: PlayerOption[]
  placeholder: string
}>()

const emit = defineEmits<{
  (e: 'update:userId', value: string | null): void
  (e: 'update:displayName', value: string): void
}>()

// Item du combobox. `value` = userId (clé de comparaison via `by`). Le label
// porte la raison d'une option grisée, sinon « en attente » pour un invité qui
// n'a pas répondu ; displayName reste le pseudo brut.
type Item = {
  value: string
  label: string
  displayName: string
  disabled: boolean
}

const SENTINEL_FREE = ''

function optionLabel(option: PlayerOption): string {
  const suffix = option.disabledReason ?? (option.isPending ? 'en attente' : undefined)
  return suffix === undefined ? option.displayName : `${option.displayName} (${suffix})`
}

const items = computed<Item[]>(() =>
  props.options.map(option => ({
    value: option.userId,
    label: optionLabel(option),
    displayName: option.displayName,
    disabled: option.disabled,
  })),
)

// Représentation de la valeur courante pour le combobox. Pour un joueur lié,
// l'item correspondant (avec fallback si le profil n'est plus dans les options,
// ex. dé-hydratation). Pour un nom libre non vide, un item synthétique. Sinon
// rien.
const selectedItem = computed<Item | undefined>(() => {
  if (props.userId !== null) {
    return (
      items.value.find(item => item.value === props.userId)
      ?? {
        value: props.userId,
        label: props.displayName,
        displayName: props.displayName,
        disabled: false,
      }
    )
  }
  if (props.displayName.trim() !== '') {
    return {
      value: SENTINEL_FREE,
      label: props.displayName,
      displayName: props.displayName,
      disabled: false,
    }
  }
  return undefined
})

function onSelect(item: Item | undefined) {
  if (item === undefined) {
    emit('update:userId', null)
    emit('update:displayName', '')
    return
  }
  emit('update:userId', item.value === SENTINEL_FREE ? null : item.value)
  emit('update:displayName', item.displayName)
}

// L'utilisateur a tapé un nom qui ne correspond à aucun invité : joueur libre.
function onCreate(rawName: string) {
  emit('update:userId', null)
  emit('update:displayName', rawName)
  typedName.value = ''
  isMenuOpen.value = false
}

const isMenuOpen = ref(false)
const typedName = ref('')

// Refermer la liste en touchant ailleurs garde le nom tapé : le perdre en
// silence laissait l'équipe sans joueur. Après un choix dans la liste, le champ
// de recherche est déjà vide, donc rien n'est réécrit.
function keepTypedName() {
  const typedPlayer = resolveTypedPlayer(typedName.value, props.options)
  typedName.value = ''
  if (typedPlayer === null) return
  emit('update:userId', typedPlayer.userId)
  emit('update:displayName', typedPlayer.displayName)
}

function onMenuOpenChange(menuIsOpen: boolean) {
  if (!menuIsOpen) keepTypedName()
}

// Échap abandonne la saisie.
function discardTypedName() {
  typedName.value = ''
}
</script>

<template>
  <USelectMenu
    v-model:open="isMenuOpen"
    v-model:search-term="typedName"
    :model-value="selectedItem"
    :items="items"
    by="value"
    label-key="label"
    :placeholder="placeholder"
    :create-item="true"
    :search-input="{ placeholder: 'Rechercher ou saisir un nom…' }"
    :content="{ onEscapeKeyDown: discardTypedName }"
    @update:open="onMenuOpenChange"
    @update:model-value="onSelect"
    @create="onCreate"
  >
    <template #create-item-label="{ item }">
      Garder « {{ item }} » comme nom libre
    </template>
  </USelectMenu>
</template>
