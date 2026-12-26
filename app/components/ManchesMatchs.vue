<script setup lang="ts">
import type { Team, TournamentMatch } from "../types";

// Liste de matchs rangés par manche : tout un championnat, ou une poule.
// Purement présentationnel ; la page garde la saisie du score.
const props = withDefaults(
  defineProps<{
    matches: TournamentMatch[];
    teams: Team[];
    canScore: boolean;
    /** h3 quand la liste est placée sous le titre d'une poule. */
    headingTag?: "h2" | "h3";
  }>(),
  { headingTag: "h2" },
);

const emit = defineEmits<{ score: [match: TournamentMatch] }>();

const roundGroups = computed(() => groupMatchesByRound(props.matches));

const teamNameById = computed(
  () => new Map(props.teams.map((team) => [team.id, team.name])),
);

function teamName(teamId: string): string {
  return teamNameById.value.get(teamId) ?? "—";
}

// Côté gagnant pour ScoreboardEquipe : simple traduction du winnerId stocké
// vers 'A'/'B', aucun calcul.
function winnerSide(match: TournamentMatch): "A" | "B" | null {
  if (match.winnerId === null) return null;
  return match.winnerId === match.teamAId ? "A" : "B";
}
</script>

<template>
  <div class="space-y-6">
    <section
      v-for="roundGroup in roundGroups"
      :key="roundGroup.roundNumber"
      class="space-y-2.75"
    >
      <component
        :is="headingTag"
        class="font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)"
      >
        Manche {{ roundGroup.roundNumber }}
      </component>
      <ul class="space-y-2.75">
        <li v-for="match in roundGroup.matches" :key="match.id">
          <ScoreboardEquipe
            mode="liste"
            :team-a-name="teamName(match.teamAId)"
            :team-b-name="teamName(match.teamBId)"
            :score-a="match.scoreA"
            :score-b="match.scoreB"
            :winner-side="winnerSide(match)"
            :can-score="canScore"
            @score="emit('score', match)"
          />
        </li>
      </ul>
    </section>
  </div>
</template>
