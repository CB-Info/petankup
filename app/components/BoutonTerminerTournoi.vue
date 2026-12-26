<script setup lang="ts">
// Le même bouton dans les onglets Matchs et Classement.
const emit = defineEmits<{ complete: [] }>();
</script>

<template>
  <UButton
    color="navy"
    icon="i-lucide-trophy"
    block
    class="h-13.5 gap-2.25 rounded-[14px] font-disp text-[14.5px] font-extrabold tracking-[0.03em] uppercase text-(--pk-cream)"
    :ui="{ leadingIcon: 'size-4.5' }"
    @click="emit('complete')"
  >
    Terminer le tournoi
  </UButton>
</template>
