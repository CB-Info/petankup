<script setup lang="ts">
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
//
// Header (mode interne) déclaré via useAppHeader, rendu une fois par le layout.
import type { TournamentFormValues } from "../../components/TournamentForm.vue";

const tournamentStore = useTournamentStore();
const { showError } = useErrorToast();

// Config header : statique, posée une fois au montage (aucune donnée réactive).
const { set: setHeader } = useAppHeader();
setHeader({
  mode: "interne",
  title: "Nouveau tournoi",
  back: { label: "Accueil", to: "/" },
});

const initialValues: TournamentFormValues = {
  name: "",
  date: toLocalIsoDate(new Date()),
  visibility: "private",
  format: "round_robin",
};

const isSubmitting = ref(false);

async function createTournament(values: TournamentFormValues) {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    const createdTournament = await tournamentStore.createTournament(values);
    await navigateTo(`/tournaments/${createdTournament.id}`);
  } catch (error) {
    showError(error);
  } finally {
    isSubmitting.value = false;
  }
}

useHead({ title: "Nouveau tournoi — Pétankup" });
</script>

<template>
  <TournamentForm
    :initial-values="initialValues"
    submit-label="Ajouter les équipes"
    :is-submitting="isSubmitting"
    @submit="createTournament"
  />
</template>
