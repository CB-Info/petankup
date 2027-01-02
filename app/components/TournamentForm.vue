<script lang="ts">
import type { TournamentFormat, TournamentVisibility } from "../types";

// Valeurs saisies. Un champ facultatif laissé vide vaut undefined.
export interface TournamentFormValues {
  name: string;
  date: string;
  location?: string;
  description?: string;
  visibility: TournamentVisibility;
  format: TournamentFormat;
}
</script>

<script setup lang="ts">
// Formulaire d'un tournoi, partagé par la création et la modification.
// `initialValues` est lu une seule fois, au montage : la page n'affiche le
// formulaire qu'une fois ses valeurs connues.
const props = withDefaults(
  defineProps<{
    initialValues: TournamentFormValues;
    submitLabel: string;
    submitIcon: string;
    isSubmitting?: boolean;
    showsVisibility?: boolean;
    showsFormat?: boolean;
  }>(),
  { isSubmitting: false, showsVisibility: true, showsFormat: true },
);

const emit = defineEmits<{ submit: [values: TournamentFormValues] }>();

const state = reactive({
  name: props.initialValues.name,
  date: props.initialValues.date,
  location: props.initialValues.location ?? "",
  description: props.initialValues.description ?? "",
  visibility: props.initialValues.visibility,
  format: props.initialValues.format,
});

// TODO: les options de visibilité et de format seront à terme chargées
// depuis une table BDD — listes en dur temporaires.
const visibilityOptions = [
  {
    value: "private",
    label: "Privé",
    description: "Visible par vous",
    icon: "i-lucide-lock",
  },
  {
    value: "public",
    label: "Public",
    description: "Visible par tous, même sans compte",
    icon: "i-lucide-globe",
  },
];

const formatOptions = [
  {
    value: "round_robin",
    label: "Championnat",
    description: "Toutes les équipes se rencontrent",
    icon: "i-lucide-target",
  },
  {
    value: "pools",
    label: "Poules puis phase finale",
    description: `De petits groupes, puis des matchs à élimination jusqu'à la finale. À partir de ${MIN_TEAMS_FOR_POOLS} équipes`,
    icon: "i-lucide-trophy",
  },
];

function trimmedOrUndefined(text: string): string | undefined {
  const trimmedText = text.trim();
  return trimmedText === "" ? undefined : trimmedText;
}

function onSubmit() {
  emit("submit", {
    name: state.name.trim(),
    date: state.date,
    location: trimmedOrUndefined(state.location),
    description: trimmedOrUndefined(state.description),
    visibility: state.visibility,
    format: state.format,
  });
}

// Styles partagés des champs (valeurs maquette : h 51, fond card, bordure
// 1.5px line, radius 12, texte 15.5, placeholder muted).
</script>

<template>
  <UForm
    :schema="tournamentSchema"
    :state="state"
    class="space-y-4"
    @submit="onSubmit"
  >
    <UFormField
      label="Nom du tournoi"
      name="name"
      required
    >
      <UInput
        v-model="state.name"
        placeholder="Ex : Tournoi de l'été"
        class="w-full"
      />
    </UFormField>

    <div class="grid grid-cols-2 gap-2.75">
      <UFormField
        label="Date"
        name="date"
        required
      >
        <UInput
          v-model="state.date"
          type="date"
          icon="i-lucide-calendar"
          class="w-full"
        />
      </UFormField>

      <UFormField
        label="Lieu"
        name="location"
      >
        <UInput
          v-model="state.location"
          placeholder="Parc Bordelais"
          icon="i-lucide-map-pin"
          class="w-full"
        />
      </UFormField>
    </div>

    <UFormField
      label="Description"
      name="description"
    >
      <UTextarea
        v-model="state.description"
        placeholder="Notes, règles spéciales…"
        :maxlength="500"
        :rows="4"
        class="w-full"
      />
    </UFormField>

    <UFormField
      v-if="showsVisibility"
      label="Visibilité"
      name="visibility"
      required
    >
      <CarteSelection
        v-model="state.visibility"
        :options="visibilityOptions"
        :columns="2"
        name="visibility"
      />
    </UFormField>

    <UFormField
      v-if="showsFormat"
      label="Format"
      name="format"
    >
      <CarteSelection
        v-model="state.format"
        :options="formatOptions"
        :columns="1"
        name="format"
      />
    </UFormField>

    <UButton
      type="submit"
      color="primary"
      block
      :icon="submitIcon"
      :loading="isSubmitting"
      size="xl"
    >
      {{ submitLabel }}
    </UButton>
  </UForm>
</template>
