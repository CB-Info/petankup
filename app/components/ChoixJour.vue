<script setup lang="ts">
// Choisir un jour dans un parcours : aujourd'hui, le jour voisin (demain pour
// une partie à venir, hier pour une partie jouée), ou une date du calendrier.
const props = defineProps<{
  chosenDay: string | null;
  period: "upcoming" | "past";
}>();

const emit = defineEmits<{ choose: [isoDate: string] }>();

const ANOTHER_DAY = "another-day";

const today = toLocalIsoDate(new Date());
const nextToToday = shiftIsoDate(today, props.period === "upcoming" ? 1 : -1);

const answers = [
  {
    value: today,
    label: "Aujourd’hui",
    description: formatChosenDay(today, today),
  },
  {
    value: nextToToday,
    label: props.period === "upcoming" ? "Demain" : "Hier",
    description: formatChosenDay(nextToToday, today),
  },
  { value: ANOTHER_DAY, label: "Un autre jour" },
];

const isPickingAnotherDay = ref(false);
const calendarDay = ref("");

function chooseAnswer(value: string) {
  isPickingAnotherDay.value = value === ANOTHER_DAY;
  if (!isPickingAnotherDay.value) emit("choose", value);
}

const highlightedAnswer = computed(() =>
  isPickingAnotherDay.value ? ANOTHER_DAY : props.chosenDay,
);
</script>

<template>
  <div>
    <ReponsesAuChoix
      :answers="answers"
      :chosen-value="highlightedAnswer"
      @choose="chooseAnswer"
    />
    <!-- Le calendrier d'un téléphone change de date à chaque geste : on attend
         « Continuer » avant de passer à la suite. -->
    <div v-if="isPickingAnotherDay" class="mt-2.75 space-y-4">
      <UFormField label="Le jour">
        <ChampJour
          v-model="calendarDay"
          :max="period === 'past' ? today : undefined"
        />
      </UFormField>
      <UButton
        color="primary"
        size="xl"
        block
        :disabled="calendarDay === ''"
        @click="emit('choose', calendarDay)"
      >
        Continuer
      </UButton>
    </div>
  </div>
</template>
