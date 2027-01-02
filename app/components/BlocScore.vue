<script setup lang="ts">
import { WINNING_SCORE, clampScoreToInputBounds } from "../utils/score";

// Le score d'une équipe pendant la saisie : gros chiffre, boutons − et +, et
// treize points qui se remplissent. Il se resserre sur un écran bas, pour que les
// deux équipes et le bouton de validation tiennent sans défiler. Le chiffre se tape aussi au clavier. Le
// parent garde la valeur et dit qui a gagné.
const props = defineProps<{
  name: string;
  /** null : champ vidé au clavier. */
  score: number | null;
  isWinner: boolean;
  /** Bloc bas, sans les treize points. */
  isCompact?: boolean;
}>();

// Toujours en texte : la saisie au clavier peut être vide.
const emit = defineEmits<{ "set-score": [value: string] }>();

function keepDigitsOnly(event: Event) {
  const input = event.target as HTMLInputElement;
  input.value = input.value.replace(/\D/g, "");
  emit("set-score", input.value);
}

function addPoints(pointCount: 1 | -1) {
  const nextScore = clampScoreToInputBounds((props.score ?? 0) + pointCount);
  emit("set-score", String(nextScore));
}

function dotClass(dotNumber: number): string {
  if (dotNumber <= (props.score ?? 0)) return "bg-(--pk-ink)";
  return props.isWinner ? "bg-primary-600" : "bg-(--pk-track)";
}

const ROUND_BUTTON_CLASS =
  "flex shrink-0 items-center justify-center rounded-full";

type BlocClasses = {
  block: string;
  name: string;
  roundButton: string;
  buttonIcon: string;
  score: string;
};

const LARGE_CLASSES: BlocClasses = {
  block:
    "min-h-48 gap-2 rounded-(--pk-r-panel) p-5 [@media(max-height:620px)]:min-h-38 [@media(max-height:620px)]:gap-1 [@media(max-height:620px)]:py-3.5",
  name: "text-[27px] leading-[1.05]",
  roundButton: "size-18 max-[340px]:size-14 [@media(max-height:620px)]:size-14",
  buttonIcon: "size-8",
  score: "text-[clamp(80px,32vw,130px)] [@media(max-height:620px)]:text-[80px]",
};

const COMPACT_CLASSES: BlocClasses = {
  block: "gap-1 rounded-(--pk-r-card) px-5 pt-4 pb-5",
  name: "text-[22px] leading-tight",
  roundButton: "size-16",
  buttonIcon: "size-7",
  score: "text-[88px] [@media(max-height:620px)]:text-[64px]",
};

const classes = computed(() =>
  props.isCompact ? COMPACT_CLASSES : LARGE_CLASSES,
);
</script>

<template>
  <section
    class="flex flex-col justify-between text-(--pk-ink) transition-colors duration-150"
    :class="[classes.block, isWinner ? 'bg-primary-500' : 'bg-(--pk-card)']"
  >
    <div class="flex items-baseline justify-between gap-3">
      <h2
        class="line-clamp-2 min-w-0 font-bold tracking-[-0.03em] wrap-anywhere"
        :class="classes.name"
      >
        {{ name }}
      </h2>
      <span v-if="isWinner" class="shrink-0 text-[15px] font-semibold">
        Vainqueur
      </span>
    </div>

    <div class="flex items-center justify-between">
      <button
        type="button"
        :class="[
          ROUND_BUTTON_CLASS,
          classes.roundButton,
          isWinner ? 'bg-primary-400' : 'bg-(--pk-page)',
        ]"
        :aria-label="`Retirer un point à ${name}`"
        @click="addPoints(-1)"
      >
        <UIcon name="i-lucide-minus" :class="classes.buttonIcon" />
      </button>
      <input
        type="text"
        inputmode="numeric"
        pattern="[0-9]*"
        maxlength="2"
        placeholder="0"
        :value="score ?? ''"
        :aria-label="`Points de ${name}`"
        class="h-[0.9em] w-full min-w-0 bg-transparent text-center leading-[0.85] font-bold tracking-[-0.035em] tabular-nums focus-visible:outline-none focus-visible:underline focus-visible:decoration-4 focus-visible:underline-offset-8"
        :class="classes.score"
        @input="keepDigitsOnly"
      >
      <button
        type="button"
        :class="[
          ROUND_BUTTON_CLASS,
          classes.roundButton,
          'bg-(--pk-ink) text-white',
        ]"
        :aria-label="`Ajouter un point à ${name}`"
        @click="addPoints(1)"
      >
        <UIcon name="i-lucide-plus" :class="classes.buttonIcon" />
      </button>
    </div>

    <div v-if="!isCompact" aria-hidden="true" class="flex justify-between">
      <span
        v-for="dotNumber in WINNING_SCORE"
        :key="dotNumber"
        class="size-4 rounded-full"
        :class="dotClass(dotNumber)"
      />
    </div>
  </section>
</template>
