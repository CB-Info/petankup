<script lang="ts">
export type RankedTeam = {
  teamId: string;
  teamName: string;
  rank: number;
  wins: number;
  pointDifference: number;
  isQualified?: boolean;
};
</script>

<script setup lang="ts">
// Un classement dans son bloc blanc : tout un championnat, une poule, ou le
// classement final.
defineProps<{ title: string; teams: RankedTeam[] }>();
</script>

<template>
  <section class="rounded-(--pk-r-panel) bg-(--pk-card) px-2.5 pt-5 pb-3">
    <div class="flex items-baseline justify-between gap-3 ps-2.5 pe-4 pb-3">
      <h2 class="text-[23px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)">
        {{ title }}
      </h2>
      <span class="text-[15px] text-(--pk-subtle)">Écart</span>
    </div>
    <ol>
      <LigneClassement
        v-for="team in teams"
        :key="team.teamId"
        :rank="team.rank"
        :team-name="team.teamName"
        :wins="team.wins"
        :diff="team.pointDifference"
        :is-qualified="team.isQualified"
      />
    </ol>
  </section>
</template>
