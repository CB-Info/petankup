<script setup lang="ts">
// Une réponse remplie d'avance, montrée en petit : la toucher ouvre sa question.
defineProps<{
  /** Ce que la réponse décrit, pour un lecteur d'écran : « Jour ». */
  label: string;
  answer: string;
}>();

const emit = defineEmits<{ edit: [] }>();
</script>

<template>
  <button
    type="button"
    class="flex min-h-13 min-w-0 items-center justify-between gap-2 rounded-(--pk-r-md) bg-(--pk-card) px-4 py-2.5 text-left text-base leading-tight font-bold text-balance text-(--pk-ink) max-[340px]:px-3 max-[340px]:text-[15px]"
    @click="emit('edit')"
  >
    <span class="min-w-0">
      <span class="sr-only">{{ label }} :</span>
      {{ answer }}
      <span class="sr-only">, modifier</span>
    </span>
    <UIcon name="i-lucide-pencil" class="size-5 shrink-0 text-(--pk-subtle)" />
  </button>
</template>
