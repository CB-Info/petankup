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
    class="space-y-3 rounded-(--pk-r-card) border border-(--pk-line) bg-(--pk-card) p-4 shadow-(--pk-shadow-card)"
  >
    <h2 class="font-disp text-[16.5px] font-extrabold text-(--pk-ink)">
      Phase finale
    </h2>

    <p
      v-if="remainingMatchCount > 0"
      class="font-sans text-sm text-(--pk-subtle)"
    >
      {{ remainingMatchesMessage }}
    </p>

    <template v-else>
      <p class="font-sans text-sm text-(--pk-subtle)">
        Les poules sont terminées. Voici les {{ firstRoundName }} :
      </p>
      <ul class="space-y-2.75">
        <li v-for="pairing in firstRoundPairings" :key="pairing.position">
          <p
            class="font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)"
          >
            {{ pairing.name }}
          </p>
          <p
            v-for="side in pairing.sides"
            :key="side.teamId"
            class="font-sans text-sm text-(--pk-ink)"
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
          class="h-13.5 rounded-[14px] font-disp text-[14.5px] font-extrabold tracking-[0.03em] uppercase text-(--pk-cream) shadow-(--pk-shadow-clay-lg)"
          @click="emit('launch')"
        >
          Lancer les {{ firstRoundName }}
        </UButton>
        <p class="text-center font-sans text-xs text-(--pk-muted)">
          Vérifiez les scores : ceux des poules ne seront plus modifiables.
        </p>
      </template>
      <p v-else class="font-sans text-sm text-(--pk-subtle)">
        L'organisateur va bientôt lancer la phase finale.
      </p>
    </template>
  </section>
</template>
