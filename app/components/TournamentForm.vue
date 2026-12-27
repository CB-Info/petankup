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
const FIELD_LABEL_CLASS =
  "font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)";
const FIELD_BASE_CLASS =
  "h-12.75 w-full rounded-(--pk-r-md) border-[1.5px] border-(--pk-line) bg-(--pk-card) px-3.5 font-sans text-[15.5px] text-(--pk-ink) placeholder:text-(--pk-muted)";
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
      :ui="{ label: FIELD_LABEL_CLASS }"
    >
      <UInput
        v-model="state.name"
        placeholder="Ex : Tournoi de l'été"
        variant="none"
        class="w-full"
        :ui="{ base: FIELD_BASE_CLASS }"
      />
    </UFormField>

    <div class="grid grid-cols-2 gap-2.75">
      <UFormField
        label="Date"
        name="date"
        required
        :ui="{ label: FIELD_LABEL_CLASS }"
      >
        <UInput
          v-model="state.date"
          type="date"
          icon="i-lucide-calendar"
          variant="none"
          class="w-full"
          :ui="{
            base: `${FIELD_BASE_CLASS} ps-10.5`,
            leadingIcon: 'size-4.5 text-(--pk-muted)',
          }"
        />
      </UFormField>

      <UFormField
        label="Lieu"
        name="location"
        :ui="{ label: FIELD_LABEL_CLASS }"
      >
        <UInput
          v-model="state.location"
          placeholder="Parc Bordelais"
          icon="i-lucide-map-pin"
          variant="none"
          class="w-full"
          :ui="{
            base: `${FIELD_BASE_CLASS} ps-10.5`,
            leadingIcon: 'size-4.5 text-(--pk-muted)',
          }"
        />
      </UFormField>
    </div>

    <UFormField
      label="Description"
      name="description"
      :ui="{ label: FIELD_LABEL_CLASS }"
    >
      <UTextarea
        v-model="state.description"
        placeholder="Notes, règles spéciales…"
        :maxlength="500"
        :rows="4"
        variant="none"
        class="w-full"
        :ui="{
          base: `${FIELD_BASE_CLASS} h-auto py-2.75`,
        }"
      />
    </UFormField>

    <UFormField
      v-if="showsVisibility"
      label="Visibilité"
      name="visibility"
      required
      :ui="{ label: FIELD_LABEL_CLASS }"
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
      :ui="{ label: FIELD_LABEL_CLASS }"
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
      class="h-13.5 gap-2.25 rounded-[14px] font-disp text-[14.5px] font-extrabold tracking-[0.03em] uppercase text-(--pk-cream) shadow-(--pk-shadow-clay-lg)"
      :ui="{ leadingIcon: 'size-4.5' }"
    >
      {{ submitLabel }}
    </UButton>
  </UForm>
</template>
