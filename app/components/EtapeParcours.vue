<script setup lang="ts">
// Une question d'un parcours étape par étape : ouverte, elle montre sa question
// et son contenu ; répondue, elle se replie en une ligne qu'on touche pour la
// modifier. Le contenu reste monté une fois replié, pour garder sa saisie.
//
// Pas de UStepper (barre d'étapes numérotées) ni de UAccordion : ici, la
// question suivante n'apparaît qu'une fois la précédente répondue.
import type { StepDisplay } from "../utils/step-by-step";

const props = defineProps<{
  display: StepDisplay;
  question: string;
  /** Ce que la ligne repliée annonce : « Nom », « Jour ». */
  label: string;
  /** La réponse donnée, montrée dans la ligne repliée. */
  answer: string;
  /** La question attend un texte : son champ prend le curseur. */
  asksForText?: boolean;
}>();

const emit = defineEmits<{ edit: [] }>();

const heading = useTemplateRef<HTMLElement>("heading");
const content = useTemplateRef<HTMLElement>("content");

// La question qui s'ouvre prend le focus : un lecteur d'écran la lit, et le
// clavier est prêt quand il faut écrire.
watch(
  () => props.display,
  async (display) => {
    if (display !== "open") return;
    // Un élément encore caché par v-show refuserait le focus.
    await nextTick();
    const textField = content.value?.querySelector<HTMLElement>("input, textarea");
    const target = props.asksForText ? textField : heading.value;
    target?.focus({ preventScroll: true });
    content.value?.scrollIntoView({ block: "nearest" });
  },
);
</script>

<template>
  <section v-show="display !== 'upcoming'">
    <button
      v-if="display === 'answered'"
      type="button"
      class="flex min-h-13 w-full items-center gap-3 rounded-(--pk-r-md) bg-(--pk-card) px-4.5 py-3 text-left"
      @click="emit('edit')"
    >
      <span class="w-20 shrink-0 text-[15px] text-(--pk-subtle)">
        {{ label }}
      </span>
      <span
        class="line-clamp-2 min-w-0 flex-1 text-[17px] leading-snug font-bold text-(--pk-ink) wrap-anywhere"
      >
        {{ answer }}
      </span>
      <UIcon name="i-lucide-pencil" class="size-5 shrink-0 text-(--pk-subtle)" />
      <span class="sr-only">Modifier</span>
    </button>

    <div v-show="display === 'open'" ref="content" class="scroll-my-4 pt-3 pb-2">
      <h2
        ref="heading"
        tabindex="-1"
        class="mb-4 px-1.5 text-[30px] leading-[1.05] font-bold tracking-[-0.03em] text-(--pk-ink) outline-none"
      >
        {{ question }}
      </h2>
      <slot />
    </div>
  </section>
</template>
