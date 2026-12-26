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
  kicker: "Étape 1 / 1",
  title: "Nouveau tournoi",
  subtitle: "Quelques infos et c'est parti",
  back: { label: "Accueil", to: "/" },
});

// `toLocaleDateString('en-CA')` renvoie le format ISO (YYYY-MM-DD) dans
// la timezone locale — évite le piège de `toISOString()`, qui passe en
// UTC et peut renvoyer la date du lendemain en fin de soirée locale.
function todayLocalIso(): string {
  return new Date().toLocaleDateString("en-CA");
}

const initialValues: TournamentFormValues = {
  name: "",
  date: todayLocalIso(),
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
    submit-label="Créer le tournoi"
    submit-icon="i-lucide-plus"
    :is-submitting="isSubmitting"
    @submit="createTournament"
  />
</template>
