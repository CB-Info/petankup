<script setup lang="ts">
// Créer un tournoi, une question à la fois : chaque réponse se replie en une
// ligne modifiable, et la question suivante apparaît dessous. Les équipes
// s'ajoutent ensuite, sur la page du tournoi.
//
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
//
// Header (mode interne) déclaré via useAppHeader, rendu une fois par le layout.
import type { FormInputEvents } from "@nuxt/ui";
import type { TournamentFormat, TournamentVisibility } from "../../types";

const tournamentStore = useTournamentStore();
const { showError } = useErrorToast();

// Config header : statique, posée une fois au montage (aucune donnée réactive).
const { set: setHeader } = useAppHeader();
setHeader({
  mode: "interne",
  title: "Nouveau tournoi",
  back: { label: "Accueil", to: "/" },
});

// Rien n'est coché d'avance : une réponse reste null tant qu'elle n'est pas
// donnée.
const answers = reactive<{
  name: string;
  date: string | null;
  format: TournamentFormat | null;
  visibility: TournamentVisibility | null;
  location: string;
  description: string;
}>({
  name: "",
  date: null,
  format: null,
  visibility: null,
  location: "",
  description: "",
});

const nameSchema = tournamentSchema.pick({ name: true });
const locationSchema = tournamentSchema.pick({ location: true });
const descriptionSchema = tournamentSchema.pick({ description: true });

// Pas de contrôle en quittant le champ : le message d'erreur décalerait l'écran
// sous le doigt qui touche une autre ligne, et le geste serait perdu.
const VALIDATE_ON: FormInputEvents[] = ["input"];

const { displayOf, markAnswered, edit } = useStepByStep({
  steps: ["name", "date", "format", "visibility", "location", "description"],
  answerIsStillValid: (step) =>
    step !== "name" || nameSchema.safeParse(answers).success,
});

const formatOptions = useTournamentFormatOptions();

const visibilityOptions: Array<{
  value: TournamentVisibility;
  label: string;
  description: string;
}> = [
  {
    value: "private",
    label: "Mes invités et moi",
    description: "Tournoi privé",
  },
  {
    value: "public",
    label: "Tout le monde",
    description: "Tournoi public, visible même sans compte",
  },
];

const SHORT_VISIBILITY_LABELS: Record<TournamentVisibility, string> = {
  private: "Mes invités",
  public: "Tout le monde",
};

const today = toLocalIsoDate(new Date());

const chosenDayLabel = computed(() =>
  answers.date === null ? "" : formatChosenDay(answers.date, today),
);
const chosenFormatLabel = computed(
  () =>
    formatOptions.find((option) => option.value === answers.format)?.label ??
    "",
);
const chosenVisibilityLabel = computed(() =>
  answers.visibility === null
    ? ""
    : SHORT_VISIBILITY_LABELS[answers.visibility],
);

function chooseDate(date: string) {
  answers.date = date;
  markAnswered("date");
}

function chooseFormat(format: TournamentFormat) {
  answers.format = format;
  markAnswered("format");
}

function chooseVisibility(visibility: TournamentVisibility) {
  answers.visibility = visibility;
  markAnswered("visibility");
}

function skipLocation() {
  answers.location = "";
  markAnswered("location");
}

const isSubmitting = ref(false);

async function createTournament() {
  const { date, format, visibility } = answers;
  const anAnswerIsMissing =
    date === null || format === null || visibility === null;
  if (anAnswerIsMissing || isSubmitting.value) return;
  isSubmitting.value = true;
  try {
    const createdTournament = await tournamentStore.createTournament({
      name: answers.name.trim(),
      date,
      format,
      visibility,
      location: trimmedOrUndefined(answers.location),
      description: trimmedOrUndefined(answers.description),
    });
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
  <div class="space-y-2.5">
    <EtapeParcours
      :display="displayOf('name')"
      question="Comment s’appelle votre tournoi&nbsp;?"
      label="Nom"
      :answer="answers.name"
      asks-for-text
      @edit="edit('name')"
    >
      <UForm
        :schema="nameSchema"
        :state="answers"
        :validate-on="VALIDATE_ON"
        class="space-y-4.5"
        @submit="markAnswered('name')"
      >
        <UFormField name="name">
          <UInput
            v-model="answers.name"
            size="xl"
            aria-label="Nom du tournoi"
            placeholder="Tournoi des Platanes"
            :maxlength="100"
            enterkeyhint="next"
            class="w-full"
          />
        </UFormField>
        <UButton type="submit" color="primary" size="xl" block>
          Continuer
        </UButton>
      </UForm>
    </EtapeParcours>

    <EtapeParcours
      :display="displayOf('date')"
      question="C’est pour quel jour&nbsp;?"
      label="Jour"
      :answer="chosenDayLabel"
      @edit="edit('date')"
    >
      <ChoixJour
        :chosen-day="answers.date"
        period="upcoming"
        @choose="chooseDate"
      />
    </EtapeParcours>

    <EtapeParcours
      :display="displayOf('format')"
      question="Comment voulez-vous jouer&nbsp;?"
      label="Format"
      :answer="chosenFormatLabel"
      @edit="edit('format')"
    >
      <ReponsesAuChoix
        :answers="formatOptions"
        :chosen-value="answers.format"
        @choose="chooseFormat"
      />
    </EtapeParcours>

    <EtapeParcours
      :display="displayOf('visibility')"
      question="Qui peut le voir&nbsp;?"
      label="Visible par"
      :answer="chosenVisibilityLabel"
      @edit="edit('visibility')"
    >
      <ReponsesAuChoix
        :answers="visibilityOptions"
        :chosen-value="answers.visibility"
        @choose="chooseVisibility"
      />
    </EtapeParcours>

    <EtapeParcours
      :display="displayOf('location')"
      question="Où jouez-vous&nbsp;?"
      label="Lieu"
      :answer="trimmedOrUndefined(answers.location) ?? 'Non précisé'"
      asks-for-text
      @edit="edit('location')"
    >
      <UForm
        :schema="locationSchema"
        :state="answers"
        :validate-on="VALIDATE_ON"
        @submit="markAnswered('location')"
      >
        <UFormField name="location">
          <UInput
            v-model="answers.location"
            size="xl"
            aria-label="Lieu du tournoi"
            placeholder="Parc Bordelais"
            :maxlength="100"
            enterkeyhint="next"
            class="w-full"
          />
        </UFormField>
        <UButton type="submit" color="primary" size="xl" block class="mt-4.5">
          Continuer
        </UButton>
        <UButton
          color="neutral"
          variant="ghost"
          block
          class="mt-1"
          @click="skipLocation"
        >
          Passer
        </UButton>
      </UForm>
    </EtapeParcours>

    <!-- Dernière question : créer sans rien écrire revient à passer, un second
         bouton ferait la même chose. -->
    <EtapeParcours
      :display="displayOf('description')"
      question="Des choses à préciser&nbsp;?"
      label="Notes"
      :answer="answers.description"
      asks-for-text
      @edit="edit('description')"
    >
      <UForm
        :schema="descriptionSchema"
        :state="answers"
        :validate-on="VALIDATE_ON"
        class="space-y-4.5"
        @submit="createTournament"
      >
        <UFormField
          name="description"
          help="Facultatif. Vous pourrez l’ajouter plus tard."
        >
          <UTextarea
            v-model="answers.description"
            aria-label="Notes sur le tournoi"
            placeholder="Règles, horaires, buvette…"
            :maxlength="500"
            :rows="3"
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          color="primary"
          size="xl"
          block
          :loading="isSubmitting"
        >
          Créer le tournoi
        </UButton>
      </UForm>
    </EtapeParcours>
  </div>
</template>
