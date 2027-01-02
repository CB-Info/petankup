<script setup lang="ts">
import type { Team, TournamentMatch } from "../types";
import type { MatchesToPlayGroup } from "../utils/matches-to-play";

// Ce qui se joue maintenant. Un seul match prend toute la carte ; plusieurs
// matchs joués en même temps tiennent chacun sur une ligne.
const props = defineProps<{
  group: MatchesToPlayGroup;
  teams: Team[];
  canScore: boolean;
}>();

const emit = defineEmits<{ score: [match: TournamentMatch] }>();

const onlyMatch = computed(() =>
  props.group.matches.length === 1 ? (props.group.matches[0] ?? null) : null,
);

// Seul match de la phase finale : sa place dit plus que « Phase finale ».
const title = computed(() => onlyMatch.value?.place ?? props.group.title);

const teamNameById = computed(
  () => new Map(props.teams.map((team) => [team.id, team.name])),
);

function teamNames(match: TournamentMatch): string[] {
  return [match.teamAId, match.teamBId].map(
    (teamId) => teamNameById.value.get(teamId) ?? "—",
  );
}
</script>

<template>
  <section class="rounded-(--pk-r-panel) bg-(--pk-card) p-5">
    <h2 class="text-[15px] text-(--pk-subtle)">
      {{ title }} · à jouer maintenant
    </h2>

    <template v-if="onlyMatch">
      <p
        class="mt-2.5 space-y-1 text-[29px] leading-[1.1] font-bold tracking-[-0.03em] text-(--pk-ink)"
      >
        <span
          v-for="(name, teamIndex) in teamNames(onlyMatch.match)"
          :key="teamIndex"
          class="block wrap-anywhere"
        >
          {{ name }}
        </span>
      </p>
      <UButton
        v-if="canScore"
        color="primary"
        block
        size="xl"
        class="mt-4.5"
        @click="emit('score', onlyMatch.match)"
      >
        Saisir le score
      </UButton>
    </template>

    <ul v-else class="mt-1 divide-y divide-(--pk-page)">
      <li
        v-for="{ match, place } in group.matches"
        :key="match.id"
        class="flex items-center gap-3 py-3.5 last:pb-0"
      >
        <div class="min-w-0 flex-1">
          <p v-if="place" class="mb-1 text-sm text-(--pk-subtle)">{{ place }}</p>
          <p
            class="space-y-0.5 text-[21px] leading-[1.15] font-bold tracking-[-0.03em] text-(--pk-ink)"
          >
            <span
              v-for="(name, teamIndex) in teamNames(match)"
              :key="teamIndex"
              class="block wrap-anywhere"
            >
              {{ name }}
            </span>
          </p>
        </div>
        <UButton
          v-if="canScore"
          color="primary"
          size="lg"
          class="shrink-0"
          :aria-label="`Saisir le score : ${teamNames(match).join(' contre ')}`"
          @click="emit('score', match)"
        >
          Score
        </UButton>
      </li>
    </ul>
  </section>
</template>
