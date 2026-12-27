<script setup lang="ts">
// Confirmation de retrait d'un joueur, pour un tournoi ou un match libre. Même
// motif que les autres confirmations : le composant signale `confirmed`, la
// page agit.
const props = defineProps<{
  open: boolean
  title: string
  description: string
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'confirmed'): void
}>()

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})
</script>

<template>
  <UModal
    v-model:open="openModel"
    :title="title"
  >
    <template #body>
      <p class="text-sm text-default">
        {{ description }}
      </p>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2">
        <UButton
          color="error"
          size="lg"
          :loading="isSubmitting"
          block
          @click="emit('confirmed')"
        >
          Me retirer
        </UButton>
        <UButton
          variant="ghost"
          color="neutral"
          block
          @click="openModel = false"
        >
          Annuler
        </UButton>
      </div>
    </template>
  </UModal>
</template>
