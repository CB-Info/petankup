<script setup lang="ts">
import type { Pool, Team, TournamentMatch } from "../types";

// La suite du tournoi, tant que la phase finale n'est pas lancée : ce qui
// reste à jouer, puis les affiches du premier tour et le bouton de lancement.
const props = defineProps<{
  pools: Pool[];
  teams: Team[];
  matches: TournamentMatch[];
  bracketSize: number;
  isOwner: boolean;
  isLaunching: boolean;
}>();

const emit = defineEmits<{ launch: [] }>();

const remainingMatchCount = computed(
  () =>
    selectPoolMatches(props.matches).filter(
      (match) => match.status === "pending",
    ).length,
);

const firstRoundName = computed(() =>
  formatRoundName(props.bracketSize).toLowerCase(),
);

const remainingMatchesMessage = computed(() => {
  const matchLabel =
    remainingMatchCount.value > 1 ? "matchs de poule" : "match de poule";
  return `Encore ${remainingMatchCount.value} ${matchLabel} avant les ${firstRoundName.value}.`;
});

const teamNameById = computed(
  () => new Map(props.teams.map((team) => [team.id, team.name])),
);

const firstRoundPairings = computed(() => {
  const qualifiedTeams = listQualifiedTeams(
    props.pools,
    props.teams,
    props.matches,
    props.bracketSize,
  );
  if (qualifiedTeams.length === 0) return [];
  const standingByTeamId = new Map(
    qualifiedTeams.map((standing) => [standing.teamId, standing]),
  );
  return buildFirstRound(qualifiedTeams).map((pairing) => ({
    position: pairing.position,
    name: formatBracketPlace(pairing),
    sides: [pairing.teamAId, pairing.teamBId].map((teamId) => ({
      teamId,
      teamName: teamNameById.value.get(teamId) ?? "—",
      qualification: formatQualification(standingByTeamId.get(teamId)!),
    })),
  }));
});
</script>

<template>
  <section
    class="space-y-3 rounded-(--pk-r-panel) bg-(--pk-card) p-5"
  >
    <h2 class="text-[23px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)">
      Phase finale
    </h2>

    <p
      v-if="remainingMatchCount > 0"
      class="text-[15px] text-(--pk-subtle)"
    >
      {{ remainingMatchesMessage }}
    </p>

    <template v-else>
      <p class="text-[15px] text-(--pk-subtle)">
        Les poules sont terminées. Voici les {{ firstRoundName }} :
      </p>
      <ul class="space-y-2.75">
        <li v-for="pairing in firstRoundPairings" :key="pairing.position">
          <p
            class="text-[15px] font-semibold text-(--pk-subtle)"
          >
            {{ pairing.name }}
          </p>
          <p
            v-for="side in pairing.sides"
            :key="side.teamId"
            class="text-base text-(--pk-ink) wrap-anywhere"
          >
            <strong>{{ side.teamName }}</strong>
            <span class="text-(--pk-subtle)"> · {{ side.qualification }}</span>
          </p>
        </li>
      </ul>

      <template v-if="isOwner">
        <UButton
          color="primary"
          block
          :loading="isLaunching"
          size="xl"
          @click="emit('launch')"
        >
          Lancer les {{ firstRoundName }}
        </UButton>
        <p class="text-center text-[15px] text-(--pk-subtle)">
          Vérifiez les scores : ceux des poules ne seront plus modifiables.
        </p>
      </template>
      <p v-else class="text-[15px] text-(--pk-subtle)">
        L'organisateur va bientôt lancer la phase finale.
      </p>
    </template>
  </section>
</template>
