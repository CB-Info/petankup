<script setup lang="ts">
defineProps<{
  playerDisplayName: string
  isSubmitting?: boolean
}>()

const emit = defineEmits<{
  (e: 'confirmed'): void
}>()

const isOpen = defineModel<boolean>('open', { required: true })
</script>

<template>
  <UModal
    v-model:open="isOpen"
    title="Bloquer ce joueur"
  >
    <template #body>
      <div class="space-y-3 text-sm text-default">
        <p>
          «&nbsp;<strong>{{ playerDisplayName }}</strong>&nbsp;» ne pourra plus
          vous demander en ami, vous inviter, ni voir vos statistiques et votre
          journal. S'il existe une amitié, une demande ou une invitation sans
          réponse entre vous, elle disparaît.
        </p>
        <p>
          Cette personne n'est pas prévenue. Vous pourrez la débloquer depuis
          l'écran Amis.
        </p>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full flex-col gap-2">
        <UButton
          color="error"
          size="lg"
          :loading="isSubmitting"
          block
          class="min-h-11"
          @click="emit('confirmed')"
        >
          Bloquer
        </UButton>
        <UButton
          variant="ghost"
          color="neutral"
          block
          class="min-h-11"
          @click="isOpen = false"
        >
          Annuler
        </UButton>
      </div>
    </template>
  </UModal>
</template>
