<script setup lang="ts">
import type { Team, TournamentMatch } from "../types";
import type { BracketSide } from "../utils/final-phase-display";

// Les tours de la phase finale lancée, de haut en bas jusqu'à la finale. Un
// match à venir montre d'où viendront ses équipes.
const props = defineProps<{
  matches: TournamentMatch[];
  teams: Team[];
  bracketSize: number;
  canScore: boolean;
  isCancelling: boolean;
}>();

const emit = defineEmits<{ score: [match: TournamentMatch]; cancel: [] }>();

const rounds = computed(() =>
  buildBracketRounds(props.matches, props.bracketSize),
);

const canCancel = computed(
  () =>
    props.canScore &&
    !props.matches.some(
      (match) => match.stage === "final_phase" && match.status === "completed",
    ),
);

const teamNameById = computed(
  () => new Map(props.teams.map((team) => [team.id, team.name])),
);

function sideName(side: BracketSide): string {
  if (side.teamId === null) return side.origin;
  return teamNameById.value.get(side.teamId) ?? "—";
}

function winnerSide(match: TournamentMatch | null): "A" | "B" | null {
  if (match === null || match.winnerId === null) return null;
  return match.winnerId === match.teamAId ? "A" : "B";
}

function canScoreMatch(match: TournamentMatch | null): boolean {
  return (
    props.canScore && match !== null && !nextMatchHasScore(match, props.matches)
  );
}

function askScore(match: TournamentMatch | null) {
  if (match !== null) emit("score", match);
}
</script>

<template>
  <section class="space-y-4">
    <h2 class="font-disp text-[16.5px] font-extrabold text-(--pk-ink)">
      Phase finale
    </h2>

    <section v-for="round in rounds" :key="round.key" class="space-y-2.75">
      <h3
        class="font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)"
      >
        {{ round.title }}
      </h3>
      <ul class="space-y-2.75">
        <li v-for="slot in round.slots" :key="slot.name" class="space-y-1">
          <p
            v-if="round.slots.length > 1"
            class="font-sans text-xs text-(--pk-subtle)"
          >
            {{ slot.name }}
          </p>
          <ScoreboardEquipe
            mode="liste"
            :team-a-name="sideName(slot.sideA)"
            :team-b-name="sideName(slot.sideB)"
            :score-a="slot.match?.scoreA ?? null"
            :score-b="slot.match?.scoreB ?? null"
            :winner-side="winnerSide(slot.match)"
            :can-score="canScoreMatch(slot.match)"
            @score="askScore(slot.match)"
          />
        </li>
      </ul>
    </section>

    <template v-if="canScore">
      <template v-if="canCancel">
        <UButton
          color="neutral"
          variant="ghost"
          block
          :loading="isCancelling"
          class="h-12 rounded-[14px] font-disp text-[13px] font-extrabold tracking-[0.04em] uppercase text-(--pk-subtle)"
          @click="emit('cancel')"
        >
          Annuler la phase finale
        </UButton>
        <p class="text-center font-sans text-xs text-(--pk-muted)">
          Pour corriger un score de poule. Possible tant qu'aucun match de phase
          finale n'a de score.
        </p>
      </template>
      <p v-else class="text-center font-sans text-xs text-(--pk-muted)">
        Un score se corrige tant que le match suivant n'a pas de score. Pour
        revenir plus loin, effacez d'abord le score du match suivant.
      </p>
    </template>
  </section>
</template>
