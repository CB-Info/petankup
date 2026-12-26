<script setup lang="ts">
// Avant de lancer un tournoi en poules : la taille du tableau final. Un choix
// quand plusieurs tailles conviennent, une simple annonce sinon.
const props = defineProps<{
  teamCount: number;
  bracketSizes: number[];
}>();

const bracketSize = defineModel<number>({ required: true });

const options = computed(() =>
  props.bracketSizes.map((size) => ({
    value: String(size),
    label: formatFirstFinalRound(size),
    description: describeFormula(size),
  })),
);

// CarteSelection ne manipule que des chaînes.
const selectedOption = computed({
  get: () => String(bracketSize.value),
  set: (value: string) => {
    bracketSize.value = Number(value);
  },
});

function describeFormula(size: number): string {
  const matchCount = countPoolTournamentMatches(props.teamCount, size);
  return `${size} équipes qualifiées, ${matchCount} matchs en tout`;
}
</script>

<template>
  <section class="space-y-2.75">
    <h2
      class="font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)"
    >
      Après les poules
    </h2>
    <CarteSelection
      v-if="options.length > 1"
      v-model="selectedOption"
      :options="options"
      :columns="1"
      name="final-bracket-size"
    />
    <p v-else class="font-sans text-sm text-(--pk-subtle)">
      {{ formatFirstFinalRound(bracketSize) }} : {{ describeFormula(bracketSize) }}.
    </p>
  </section>
</template>
