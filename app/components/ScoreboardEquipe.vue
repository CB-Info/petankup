<script setup lang="ts">
import { clampScoreToInputBounds } from "../utils/score";

// Bloc de score d'un match , en deux modes :
// - saisie : deux demi-cartes, gros chiffres, boutons +/−, médaillon VS,
//   équipe qui mène sur fond orange, CTA Valider ;
// - liste : carte compacte d'un match joué (gagnant surligné) ou à jouer
//   (bouton SCORE).
// Zéro logique métier : qui mène / qui gagne est REÇU en props, jamais déduit.
// Seule la forme « à jouer » dérive de scores null (forme des données, pas une
// règle métier). Exception assumée, côté mécanique d'input (pas une règle
// métier) : en mode saisie, les steppers +/− calculent la prochaine valeur
// bornée [0, 13] via clampScoreToInputBounds (utils/score, la source unique —
// jamais dupliquée ici) et l'émettent par `set-score` ; la saisie clavier
// reste purgée chiffres-only, la validation reste chez le parent à la
// soumission, et les props d'affichage ne sont jamais clampées.
// Boutons : les steppers +/− restent natifs (fonds
// selon le meneur, hors système UButton) ; les actions standards (CTA Valider, SCORE) sont des UButton
// (états hover/focus/disabled/loading natifs) — règle actée à l'audit boutons.
//
// `canScore` (mode liste) : le DROIT de saisir/corriger est décidé par
// l'écran (owner, tournoi non terminé) et reçu ici. À true : le bouton
// SCORE émet `score`, et la carte d'un match joué devient cliquable
// (correction de score) en émettant aussi `score`. À false : « À jouer »
// en texte simple, carte jouée inerte.

type ScoreboardMode = "saisie" | "liste";
type TeamSide = "A" | "B";

const props = withDefaults(
  defineProps<{
    mode: ScoreboardMode;
    teamAName: string;
    teamBName: string;
    scoreA: number | null;
    scoreB: number | null;
    leadingSide?: TeamSide | null;
    winnerSide?: TeamSide | null;
    validateDisabled?: boolean;
    /** Spinner du CTA Valider pendant l'enregistrement async (câblé par l'écran). */
    validateLoading?: boolean;
    /** Droit de saisir/corriger un score (mode liste) — reçu, jamais déduit. */
    canScore?: boolean;
    /**
     * Gros chiffre éditable au clavier (mode saisie uniquement). Coexiste
     * avec les steppers : les deux chemins émettent, le parent reste la
     * source de vérité de la valeur.
     */
    editable?: boolean;
    /**
     * Libellé du CTA de validation (mode saisie). Défaut = tournoi ; le match
     * libre l'emploie pour « Enregistrer le match » (même bloc, même geste).
     */
    validateLabel?: string;
  }>(),
  {
    leadingSide: null,
    winnerSide: null,
    validateDisabled: false,
    validateLoading: false,
    canScore: true,
    editable: false,
    validateLabel: "Valider le score",
  },
);

const emit = defineEmits<{
  validate: [];
  score: [];
  /**
   * Nouvelle valeur d'un score, toujours en string : saisie clavier
   * filtrée chiffres-only (peut être vide) ou stepper +/− déjà borné
   * [0, 13]. Le parent reste la source de vérité de la valeur.
   */
  "set-score": [side: TeamSide, value: string];
}>();

// Saisie clavier du gros chiffre : on purge les non-chiffres directement
// dans le champ puis on émet la string filtrée — aucune validation métier
// ici (elle reste chez le parent, à la soumission).
function onScoreInput(side: TeamSide, event: Event) {
  const input = event.target as HTMLInputElement;
  const filtered = input.value.replace(/\D/g, "");
  input.value = filtered;
  emit("set-score", side, filtered);
}

// Steppers +/− : le composant calcule lui-même la prochaine valeur, bornée
// [0, 13] par clampScoreToInputBounds (util partagée, jamais dupliquée ici),
// et l'émet sur le même canal que le clavier. Champ vide (score null) compté
// comme 0. Mécanique d'input : la validation du score reste chez le parent,
// à la soumission.
function stepScore(side: TeamSide, delta: 1 | -1) {
  const currentScore = (side === "A" ? props.scoreA : props.scoreB) ?? 0;
  emit("set-score", side, String(clampScoreToInputBounds(currentScore + delta)));
}

// La carte d'un match joué n'est un vrai <button> que si la correction de
// score est permise — sinon un simple <div> inerte, sans handler.
function onPlayedCardClick() {
  if (props.canScore) emit("score");
}

const slots = useSlots();

// Les deux côtés sont symétriques : on les assemble une fois pour itérer dans
// le template au lieu de dupliquer chaque demi-carte.
const sides = computed(() => [
  {
    side: "A" as TeamSide,
    name: props.teamAName,
    score: props.scoreA,
    isLeading: props.leadingSide === "A",
    isWinner: props.winnerSide === "A",
  },
  {
    side: "B" as TeamSide,
    name: props.teamBName,
    score: props.scoreB,
    isLeading: props.leadingSide === "B",
    isWinner: props.winnerSide === "B",
  },
]);

const isPlayed = computed(() => props.scoreA !== null && props.scoreB !== null);
</script>

<template>
  <!-- ───────────── Mode saisie ───────────── -->
  <div v-if="mode === 'saisie'">
    <div class="relative flex gap-3">
      <section
        v-for="entry in sides"
        :key="entry.side"
        class="relative flex-1 overflow-hidden rounded-(--pk-r-panel) px-3 pt-5 pb-3 text-(--pk-ink) transition-colors duration-150"
        :class="
          entry.isLeading
            ? 'bg-primary-500'
            : 'bg-(--pk-card)'
        "
      >
        <h3
          class="line-clamp-2 min-h-11 text-center text-lg leading-tight font-bold wrap-anywhere"
        >
          {{ entry.name }}
        </h3>
        <p class="h-5 text-center text-sm font-semibold">
          {{ entry.isLeading ? "Mène" : "" }}
        </p>

        <input
          v-if="editable"
          type="text"
          inputmode="numeric"
          pattern="[0-9]*"
          placeholder="0"
          :value="entry.score ?? ''"
          :aria-label="`Score de ${entry.name}`"
          class="mt-2 mb-4 w-full bg-transparent text-center text-[76px] leading-none font-bold tracking-[-0.03em] tabular-nums focus:outline-none"
          @input="onScoreInput(entry.side, $event)"
        >
        <p
          v-else
          class="mt-2 mb-4 text-center text-[76px] leading-none font-bold tracking-[-0.03em] tabular-nums"
        >
          {{ entry.score ?? 0 }}
        </p>

        <div class="flex gap-2">
          <button
            type="button"
            class="h-14 flex-1 rounded-(--pk-r-md) text-3xl font-semibold"
            :class="entry.isLeading ? 'bg-primary-400' : 'bg-(--pk-page)'"
            :aria-label="`Retirer un point à ${entry.name}`"
            @click="stepScore(entry.side, -1)"
          >
            −
          </button>
          <button
            type="button"
            class="h-14 flex-1 rounded-(--pk-r-md) bg-(--pk-ink) text-3xl font-semibold text-white"
            :aria-label="`Ajouter un point à ${entry.name}`"
            @click="stepScore(entry.side, 1)"
          >
            +
          </button>
        </div>
      </section>

      <span
        class="absolute top-32 left-1/2 z-2 flex size-11 -translate-x-1/2 items-center justify-center rounded-full border-4 border-(--pk-page) bg-(--pk-ink) text-sm font-bold text-white"
      >
        VS
      </span>
    </div>

    <!-- Contenu d'écran entre les cartes et le CTA (ex. bandeau d'info) :
         le composant fournit l'emplacement, pas le contenu. -->
    <div v-if="slots['before-validate']" class="mt-4">
      <slot name="before-validate" />
    </div>

    <UButton
      color="neutral"
      block
      icon="i-lucide-check"
      :disabled="validateDisabled"
      :loading="validateLoading"
      size="xl"
      class="mt-4"
      @click="emit('validate')"
    >
      {{ validateLabel }}
    </UButton>
  </div>

  <!-- ───────────── Mode liste ───────────── -->
  <article
    v-else
    class="flex overflow-hidden rounded-(--pk-r-card) bg-(--pk-card)"
  >
    <component
      :is="canScore ? 'button' : 'div'"
      v-if="isPlayed"
      v-bind="
        canScore ? { type: 'button', 'aria-label': 'Modifier le score' } : {}
      "
      class="flex flex-1 items-stretch text-left"
      @click="onPlayedCardClick"
    >
      <template v-for="(entry, sideIndex) in sides" :key="entry.side">
        <div
          v-if="sideIndex === 1"
          class="flex w-9.5 items-center justify-center text-sm text-(--pk-subtle)"
        >
          VS
        </div>
        <div
          class="min-w-0 flex-1 px-4.5 py-4"
          :class="[
            entry.isWinner ? 'text-(--pk-ink)' : 'text-(--pk-subtle)',
            sideIndex === 1 ? 'text-right' : '',
          ]"
        >
          <h3
            class="text-base leading-tight font-semibold wrap-anywhere"
          >
            {{ entry.name }}
          </h3>
          <p
            class="mt-1.5 text-[36px] leading-none font-bold tracking-[-0.03em] tabular-nums"
          >
            {{ entry.score }}
          </p>
        </div>
      </template>
    </component>

    <div v-else class="flex flex-1 items-center gap-3 p-4">
      <div class="min-w-0 flex-1 space-y-1">
        <h3 class="text-[17px] leading-tight font-semibold text-(--pk-ink) wrap-anywhere">
          {{ teamAName }}
        </h3>
        <h3 class="text-[17px] leading-tight font-semibold text-(--pk-ink) wrap-anywhere">
          {{ teamBName }}
        </h3>
      </div>
      <UButton
        v-if="canScore"
        color="primary"
        icon="i-lucide-plus"
        size="lg"
        class="shrink-0 px-4.5"
        @click="emit('score')"
      >
        Score
      </UButton>
      <p v-else class="shrink-0 text-sm text-(--pk-subtle)">À jouer</p>
    </div>
  </article>
</template>
