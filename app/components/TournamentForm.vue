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

const visibilityOptions = [
  {
    value: "private",
    label: "Privé",
    description: "Visible par vous et vos invités",
    icon: "i-lucide-lock",
  },
  {
    value: "public",
    label: "Public",
    description: "Visible par tous, même sans compte",
    icon: "i-lucide-globe",
  },
];

const { illustrationUrl } = useTournamentIllustration();

const formatOptions = [
  {
    value: "round_robin",
    label: "Championnat",
    description: "Chaque équipe rencontre toutes les autres.",
    image: illustrationUrl({ format: "round_robin", status: "draft" }),
  },
  {
    value: "pools",
    label: "Poules",
    description: "Des petits groupes, puis des matchs jusqu’à la finale.",
    image: illustrationUrl({ format: "pools", status: "draft" }),
  },
];

const ADVICE_BY_FORMAT: Record<TournamentFormat, string> = {
  round_robin:
    "Bien pour un petit groupe : à 6 équipes, chacune joue 5 matchs.",
  pools: `Bien pour finir dans la journée quand les équipes sont nombreuses. Il en faut au moins ${MIN_TEAMS_FOR_POOLS}.`,
};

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

    <!-- À la création, le reste est facultatif : replié, avec ses valeurs par
         défaut. À la modification, tout est montré. -->
    <UCollapsible
      :default-open="!showsVisibility"
      :ui="{ content: 'space-y-4.5 data-[state=open]:overflow-visible' }"
    >
      <UButton
        v-if="showsVisibility"
        type="button"
        variant="ghost"
        color="neutral"
        block
        trailing-icon="i-lucide-chevron-down"
        class="group mb-1 justify-between px-1.5"
        :ui="{
          trailingIcon:
            'transition-transform group-data-[state=open]:rotate-180',
        }"
      >
        Lieu, notes, visibilité
      </UButton>

      <template #content>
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

        <UFormField
          v-if="showsVisibility"
          label="Qui peut le voir"
          name="visibility"
        >
          <CarteSelection
            v-model="state.visibility"
            :options="visibilityOptions"
            :columns="2"
            name="visibility"
          />
        </UFormField>
      </template>
    </UCollapsible>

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
