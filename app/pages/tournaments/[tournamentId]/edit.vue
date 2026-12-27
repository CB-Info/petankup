<script setup lang="ts">
// Modifier les infos d'un tournoi : nom, date, lieu, description, et le format
// tant que c'est un brouillon. La visibilité se change depuis le menu.
import type { TournamentFormValues } from "../../../components/TournamentForm.vue";
import type { DisplayedTournament } from "../../../types";

const route = useRoute();
const tournamentStore = useTournamentStore();
const { currentTournament, isOwnerOfCurrentTournament } =
  storeToRefs(tournamentStore);
const { showError } = useErrorToast();
const { announceWriteRefusal } = useWriteRefusedFeedback();
const toast = useToast();

const tournamentId = computed(() => route.params.tournamentId as string);
const tournamentPath = computed(() => `/tournaments/${tournamentId.value}`);

const { set: setHeader } = useAppHeader();
watchEffect(() => {
  setHeader({
    mode: "interne",
    title: "Modifier les infos",
    back: { label: "Tournoi", to: tournamentPath.value },
  });
});

const isLoadingTournament = ref(true);

// Toujours relu : le formulaire renvoie les quatre infos ensemble, et partir
// d'un écran ancien remettrait d'anciennes valeurs.
async function loadTournament() {
  isLoadingTournament.value = true;
  try {
    if (isUuid(tournamentId.value)) {
      await tournamentStore.loadTournament(tournamentId.value);
    }
  } catch (error) {
    showError(error);
  } finally {
    isLoadingTournament.value = false;
  }
}

watch(tournamentId, loadTournament, { immediate: true });

const editableTournament = computed(() =>
  isOwnerOfCurrentTournament.value &&
  currentTournament.value?.id === tournamentId.value
    ? currentTournament.value
    : null,
);

const isSubmitting = ref(false);

async function saveDetails(
  tournament: DisplayedTournament,
  values: TournamentFormValues,
) {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  const formatHasChanged = values.format !== tournament.format;
  try {
    await tournamentStore.updateTournamentDetails({
      name: values.name,
      date: values.date,
      location: values.location,
      description: values.description,
      format: formatHasChanged ? values.format : undefined,
    });
    toast.add({
      title: "Infos du tournoi modifiées",
      color: "success",
      icon: "i-lucide-check",
    });
    await navigateTo(tournamentPath.value);
  } catch (error) {
    if (announceWriteRefusal(error)) await loadTournament();
    else showError(error);
  } finally {
    isSubmitting.value = false;
  }
}

useHead({ title: "Modifier le tournoi — Pétankup" });
</script>

<template>
  <p
    v-if="isLoadingTournament"
    class="py-12 text-center font-sans text-sm text-(--pk-subtle)"
  >
    Chargement du tournoi…
  </p>

  <div v-else-if="editableTournament" class="space-y-4">
    <p
      v-if="editableTournament.status !== 'draft'"
      class="font-sans text-sm text-(--pk-subtle)"
    >
      Le format ne peut plus changer : le tournoi est déjà lancé.
    </p>
    <TournamentForm
      :initial-values="editableTournament"
      submit-label="Enregistrer"
      submit-icon="i-lucide-check"
      :is-submitting="isSubmitting"
      :shows-visibility="false"
      :shows-format="editableTournament.status === 'draft'"
      @submit="(values) => saveDetails(editableTournament!, values)"
    />
  </div>

  <p v-else class="py-12 text-center font-sans text-sm text-(--pk-subtle)">
    Seul l'organisateur peut modifier ce tournoi.
  </p>
</template>
