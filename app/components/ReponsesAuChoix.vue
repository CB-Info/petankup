<script setup lang="ts" generic="Value extends string">
// Les réponses possibles à une question d'un parcours. Toucher une réponse la
// choisit et passe à la suite : ce sont des boutons, et non des choix à cocher
// (`CarteSelection`), qui ne réagiraient pas à la réponse déjà choisie.
type ReponsePossible = {
  value: Value;
  label: string;
  description?: string;
  image?: string;
};

defineProps<{
  answers: ReponsePossible[];
  /** La réponse déjà donnée, quand on revient la modifier. */
  chosenValue: Value | null;
}>();

const emit = defineEmits<{ choose: [value: Value] }>();
</script>

<template>
  <ul class="space-y-2.75">
    <li v-for="answer in answers" :key="answer.value">
      <button
        type="button"
        :aria-pressed="answer.value === chosenValue"
        class="flex min-h-16 w-full items-center gap-2.5 rounded-(--pk-r-card) bg-(--pk-card) text-left aria-pressed:inset-ring-3 aria-pressed:inset-ring-(--pk-ink)"
        :class="answer.image ? 'py-2.5 ps-2 pe-4' : 'px-5 py-4'"
        @click="emit('choose', answer.value)"
      >
        <img
          v-if="answer.image"
          :src="answer.image"
          alt=""
          width="840"
          height="720"
          class="w-31.5 shrink-0 max-[340px]:w-25"
        >
        <span class="min-w-0 flex-1">
          <span
            class="block text-[22px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)"
          >
            {{ answer.label }}
          </span>
          <span
            v-if="answer.description"
            class="mt-1 block text-[15px] leading-snug text-(--pk-subtle)"
          >
            {{ answer.description }}
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>
