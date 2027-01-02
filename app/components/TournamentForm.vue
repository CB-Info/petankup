<script lang="ts">
import type { TournamentFormat } from "../types";

// Valeurs saisies. Un champ facultatif laissé vide vaut undefined.
export interface TournamentFormValues {
  name: string;
  date: string;
  location?: string;
  description?: string;
  format: TournamentFormat;
}
</script>

<script setup lang="ts">
// Formulaire de modification d'un tournoi : toutes ses infos d'un coup. La
// création, elle, pose une question à la fois (pages/tournaments/new.vue).
// `initialValues` est lu une seule fois, au montage : la page n'affiche le
// formulaire qu'une fois ses valeurs connues.
const props = withDefaults(
  defineProps<{
    initialValues: TournamentFormValues;
    submitLabel: string;
    isSubmitting?: boolean;
    showsFormat?: boolean;
  }>(),
  { isSubmitting: false, showsFormat: true },
);

const emit = defineEmits<{ submit: [values: TournamentFormValues] }>();

const state = reactive({
  name: props.initialValues.name,
  date: props.initialValues.date,
  location: props.initialValues.location ?? "",
  description: props.initialValues.description ?? "",
  format: props.initialValues.format,
});

const formatOptions = useTournamentFormatOptions();

const ADVICE_BY_FORMAT: Record<TournamentFormat, string> = {
  round_robin:
    "Bien pour un petit groupe : à 6 équipes, chacune joue 5 matchs.",
  pools: `Bien pour finir dans la journée quand les équipes sont nombreuses. Il en faut au moins ${MIN_TEAMS_FOR_POOLS}.`,
};

function onSubmit() {
  emit("submit", {
    name: state.name.trim(),
    date: state.date,
    location: trimmedOrUndefined(state.location),
    description: trimmedOrUndefined(state.description),
    format: state.format,
  });
}
</script>

<template>
  <UForm
    :schema="tournamentSchema"
    :state="state"
    class="space-y-4.5"
    @submit="onSubmit"
  >
    <UFormField label="Son nom" name="name">
      <UInput
        v-model="state.name"
        size="xl"
        placeholder="Tournoi des Platanes"
        :maxlength="100"
        class="w-full"
      />
    </UFormField>

    <UFormField label="Le jour" name="date">
      <ChampJour v-model="state.date" />
    </UFormField>

    <div v-if="showsFormat">
      <UFormField label="Comment on joue" name="format">
        <CarteSelection
          v-model="state.format"
          :options="formatOptions"
          :columns="1"
          name="format"
        />
      </UFormField>
      <p class="mt-3.5 px-1.5 text-[15px] leading-snug text-(--pk-subtle)">
        {{ ADVICE_BY_FORMAT[state.format] }}
      </p>
    </div>

    <UFormField label="Le lieu (facultatif)" name="location">
      <UInput
        v-model="state.location"
        size="xl"
        placeholder="Parc Bordelais"
        :maxlength="100"
        class="w-full"
      />
    </UFormField>

    <UFormField label="Des notes (facultatif)" name="description">
      <UTextarea
        v-model="state.description"
        placeholder="Règles, horaires, buvette…"
        :maxlength="500"
        :rows="3"
        class="w-full"
      />
    </UFormField>

    <UButton
      type="submit"
      color="primary"
      block
      :loading="isSubmitting"
      size="xl"
    >
      {{ submitLabel }}
    </UButton>
  </UForm>
</template>
