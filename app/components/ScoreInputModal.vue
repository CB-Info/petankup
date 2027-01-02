<script setup lang="ts">
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
// La validation métier (vainqueur exactement 13, perdant 0–12, pas
// d'égalité — utils/score) reste affichée inline via errorMessage : c'est
// une erreur utilisateur, pas système.
import type { TournamentMatch, ScoreValidationResult, Team } from "../types";
import { findWinningSide } from "../utils/score";
import type { ScoreSide } from "../utils/score";

const props = defineProps<{
  open: boolean;
  match: TournamentMatch | null;
  teamA: Team | null;
  teamB: Team | null;
}>();

const emit = defineEmits<{
  (e: "update:open", value: boolean): void;
  // saved : score enregistré ou effacé. refused : la base a refusé l'écriture du
  // score (tournoi terminé ou modifié ailleurs, match suivant déjà joué) — la modale l'a annoncé et
  // s'est fermée, la page recharge le tournoi.
  (e: "saved" | "refused"): void;
}>();

const tournamentStore = useTournamentStore();
const { showError } = useErrorToast();
const { announceWriteRefusal } = useWriteRefusedFeedback();
const { announceFinalPhaseRefusal } = useFinalPhaseFeedback();

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit("update:open", value),
});

// On garde les scores en string pour bien gérer le champ vide (sinon
// type=number force "0" et empêche d'effacer pour retaper).
const scoreAInput = ref("");
const scoreBInput = ref("");
const errorMessage = ref<string | null>(null);
const isSubmitting = ref(false);

function resetFromMatch() {
  errorMessage.value = null;
  if (props.match && props.match.status === "completed") {
    scoreAInput.value = String(props.match.scoreA ?? "");
    scoreBInput.value = String(props.match.scoreB ?? "");
  } else {
    // Nouveau match : 0 réel d'entrée de jeu (pas un champ vide affiché
    // « 0 »). Le vide reste toléré pendant la frappe.
    scoreAInput.value = "0";
    scoreBInput.value = "0";
  }
}

watch(
  () => [props.open, props.match?.id] as const,
  ([isOpen]) => {
    if (isOpen) resetFromMatch();
  },
  { immediate: true },
);

function parseScore(rawScore: string): number {
  const parsed = Number.parseInt(rawScore, 10);
  return Number.isNaN(parsed) ? Number.NaN : parsed;
}

// Normalisation d'entrée : un champ resté vide vaut 0. La règle de
// validation (vainqueur exactement 13) ne change pas.
function normalizedScoreInput(raw: string): string {
  return raw.trim() === "" ? "0" : raw;
}

// ── Adaptateurs de PRÉSENTATION entre l'état string (champ vide permis)
// et les props numériques de SaisieScore. Aucune règle métier ici :
// la validation reste dans onSubmit (déléguée au store).

function displayScore(rawScore: string): number | null {
  const parsed = Number.parseInt(rawScore, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

const scoreADisplay = computed(() => displayScore(scoreAInput.value));
const scoreBDisplay = computed(() => displayScore(scoreBInput.value));

// « Valider » s'allume quand la saisie est un score final.
const scoreIsFinal = computed(
  () =>
    findWinningSide(scoreADisplay.value ?? 0, scoreBDisplay.value ?? 0) !== null,
);

const title = computed(() =>
  props.match ? `Score · ${formatMatchContext(props.match)}` : "Score",
);

function setScoreInput(side: ScoreSide, value: string) {
  if (side === "A") scoreAInput.value = value;
  else scoreBInput.value = value;
}

async function onSubmit() {
  if (isSubmitting.value || isErasing.value || !props.match) return;

  const scoreA = parseScore(normalizedScoreInput(scoreAInput.value));
  const scoreB = parseScore(normalizedScoreInput(scoreBInput.value));

  isSubmitting.value = true;
  try {
    // Le store appelle déjà validateMatchScore en interne et nous renvoie
    // { valid, error } : on s'appuie sur ce retour plutôt que de
    // dupliquer la validation côté composant.
    const result: ScoreValidationResult = await tournamentStore.submitScore(
      props.match.id,
      scoreA,
      scoreB,
    );
    if (!result.valid) {
      errorMessage.value = result.error ?? "Score invalide.";
      return;
    }
    emit("saved");
    openModel.value = false;
  } catch (error) {
    handleWriteError(error);
  } finally {
    isSubmitting.value = false;
  }
}

const matchHasScore = computed(() => props.match?.status === "completed");
const isErasing = ref(false);

async function eraseScore() {
  if (isErasing.value || isSubmitting.value || !props.match) return;
  isErasing.value = true;
  try {
    await tournamentStore.eraseScore(props.match.id);
    emit("saved");
    openModel.value = false;
  } catch (error) {
    handleWriteError(error);
  } finally {
    isErasing.value = false;
  }
}

function handleWriteError(error: unknown) {
  if (announceWriteRefusal(error) || announceFinalPhaseRefusal(error)) {
    openModel.value = false;
    emit("refused");
  } else {
    showError(error);
  }
}

function close() {
  openModel.value = false;
}
</script>

<template>
  <UModal v-model:open="openModel" fullscreen :title="title">
    <template #content>
      <form
        class="mx-auto flex h-full w-full max-w-lg flex-col gap-2.5 overflow-y-auto px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]"
        @submit.prevent="onSubmit"
      >
        <div class="flex shrink-0 items-center justify-between gap-3 ps-1.5">
          <h1
            class="text-[25px] leading-[1.05] font-bold tracking-[-0.03em] text-(--pk-ink)"
          >
            {{ title }}
          </h1>
          <button
            type="button"
            aria-label="Fermer sans enregistrer"
            class="flex size-12 shrink-0 items-center justify-center rounded-full bg-(--pk-card) text-(--pk-ink)"
            @click="close"
          >
            <UIcon name="i-lucide-x" class="size-6" />
          </button>
        </div>

        <SaisieScore
          class="flex-1"
          :team-a-name="teamA?.name ?? 'Équipe A'"
          :team-b-name="teamB?.name ?? 'Équipe B'"
          :score-a="scoreADisplay"
          :score-b="scoreBDisplay"
          @set-score="setScoreInput"
        />

        <p
          v-if="errorMessage"
          class="rounded-(--pk-r-md) bg-error/10 px-3.5 py-2.75 text-sm text-error"
          role="alert"
        >
          {{ errorMessage }}
        </p>

        <UButton
          type="submit"
          color="neutral"
          block
          size="xl"
          class="shrink-0"
          :disabled="!scoreIsFinal"
          :loading="isSubmitting"
        >
          Valider le score
        </UButton>
        <UButton
          v-if="matchHasScore"
          type="button"
          variant="ghost"
          color="error"
          block
          class="shrink-0"
          :loading="isErasing"
          @click="eraseScore"
        >
          Effacer le score
        </UButton>
      </form>
    </template>
  </UModal>
</template>
