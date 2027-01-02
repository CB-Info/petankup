<script setup lang="ts">
import type { RankedTeam } from "./TableauClassement.vue";
import type { Team } from "../types";
import type { PoolSheet } from "../utils/pool-phase";

// Classement d'une poule. Avant son premier score, tout le monde est à
// égalité : on montre la composition, sans désigner de première place.
const props = defineProps<{
  sheet: PoolSheet;
  teams: Team[];
  qualifiedTeamIds: string[];
}>();

const hasAnyCompletedMatch = computed(() =>
  props.sheet.matches.some((match) => match.status === "completed"),
);

const teamNameById = computed(
  () => new Map(props.teams.map((team) => [team.id, team.name])),
);

function teamName(teamId: string): string {
  return teamNameById.value.get(teamId) ?? "—";
}

const composition = computed(() =>
  props.sheet.standings.map((standing) => teamName(standing.teamId)).join(" · "),
);

const rankedTeams = computed<RankedTeam[]>(() =>
  props.sheet.standings.map((standing) => ({
    teamId: standing.teamId,
    teamName: teamName(standing.teamId),
    rank: standing.poolRank,
    wins: standing.wins,
    pointDifference: standing.pointDifference,
    isQualified: props.qualifiedTeamIds.includes(standing.teamId),
  })),
);
</script>

<template>
  <TableauClassement
    v-if="hasAnyCompletedMatch"
    :title="formatPoolName(sheet.poolNumber)"
    :teams="rankedTeams"
  />
  <section v-else class="rounded-(--pk-r-panel) bg-(--pk-card) p-5">
    <h2 class="text-[23px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)">
      {{ formatPoolName(sheet.poolNumber) }}
    </h2>
    <p class="mt-2 text-base text-(--pk-ink) wrap-anywhere">{{ composition }}</p>
    <p class="mt-1 text-[15px] text-(--pk-subtle)">
      Aucun match joué pour l'instant.
    </p>
  </section>
</template>
