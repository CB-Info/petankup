<script setup lang="ts">
// Le même bouton dans les onglets Matchs et Classement.
const emit = defineEmits<{ complete: [] }>();
</script>

<template>
  <UButton
    color="neutral"
    icon="i-lucide-trophy"
    block
    size="xl"
    @click="emit('complete')"
  >
    Terminer le tournoi
  </UButton>
</template>
