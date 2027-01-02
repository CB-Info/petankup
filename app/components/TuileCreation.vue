<script setup lang="ts">
// Entrée de création, ouverte par le « + » de la barre du bas : une image et un nom, toute la tuile se touche.
defineProps<{
  label: string;
  to: string;
  image: string;
}>();
</script>

<template>
  <NuxtLink
    :to="to"
    class="flex flex-col overflow-hidden rounded-(--pk-r-card) bg-(--pk-card) text-(--pk-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
  >
    <img :src="image" alt="" width="840" height="720" class="-mt-1 -mb-2 w-full">
    <span
      class="mt-auto flex items-center justify-between gap-1 px-3.5 pb-4 text-[17px] leading-[1.1] font-bold"
    >
      {{ label }}
      <UIcon name="i-lucide-plus" class="size-6 shrink-0 text-primary" />
    </span>
  </NuxtLink>
</template>
