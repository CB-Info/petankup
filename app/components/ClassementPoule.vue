<script setup lang="ts">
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
</script>

<template>
  <section class="space-y-2">
    <h2 class="font-disp text-[16.5px] font-extrabold text-(--pk-ink)">
      {{ formatPoolName(sheet.poolNumber) }}
    </h2>

    <template v-if="hasAnyCompletedMatch">
      <LigneClassementEntete />
      <LigneClassement
        v-for="standing in sheet.standings"
        :key="standing.teamId"
        :rank="standing.poolRank"
        :team-name="teamName(standing.teamId)"
        :wins="standing.wins"
        :losses="standing.losses"
        :diff="standing.pointDifference"
        :is-qualified="qualifiedTeamIds.includes(standing.teamId)"
      />
    </template>

    <div
      v-else
      class="space-y-1 rounded-(--pk-r-card) border border-dashed border-(--pk-line) bg-(--pk-card) p-4"
    >
      <p class="font-sans text-sm text-(--pk-ink)">{{ composition }}</p>
      <p class="font-sans text-sm text-(--pk-subtle)">
        Aucun match joué pour l'instant.
      </p>
    </div>
  </section>
</template>
