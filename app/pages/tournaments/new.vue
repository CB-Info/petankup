<script setup lang="ts">
// Créer un tournoi, une question par écran. Les équipes s'ajoutent ensuite, sur
// la page du tournoi.
//
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
import type { FormInputEvents } from "@nuxt/ui";
import type { TournamentFormat, TournamentVisibility } from "../../types";

const tournamentStore = useTournamentStore();
const { showError } = useErrorToast();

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

// Pas de contrôle en quittant le champ : le message d'erreur décalerait le bouton
// sous le doigt qui le touche, et le geste serait perdu.
const VALIDATE_ON: FormInputEvents[] = ["input"];

type TournamentStep =
  | "name"
  | "date"
  | "format"
  | "visibility"
  | "location"
  | "description";

function answerIsValid(step: TournamentStep): boolean {
  switch (step) {
    case "name":
      return nameSchema.safeParse(answers).success;
    case "date":
      return answers.date !== null;
    case "format":
      return answers.format !== null;
    case "visibility":
      return answers.visibility !== null;
    case "location":
    case "description":
      return true;
  }
}

const { currentStep, goToNext } = useStepByStep<TournamentStep>({
  title: "Nouveau tournoi",
  steps: ["name", "date", "format", "visibility", "location", "description"],
  firstStep: "name",
  answerIsValid,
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

function chooseDate(date: string) {
  answers.date = date;
  void goToNext();
}

function chooseFormat(format: TournamentFormat) {
  answers.format = format;
  void goToNext();
}

function chooseVisibility(visibility: TournamentVisibility) {
  answers.visibility = visibility;
  void goToNext();
}

function skipLocation() {
  answers.location = "";
  void goToNext();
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
  <div>
    <EtapeParcours
      :is-open="currentStep === 'name'"
      question="Comment s’appelle votre tournoi&nbsp;?"
      asks-for-text
    >
      <UForm
        :schema="nameSchema"
        :state="answers"
        :validate-on="VALIDATE_ON"
        class="space-y-4.5"
        @submit="goToNext"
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
      :is-open="currentStep === 'date'"
      question="C’est pour quel jour&nbsp;?"
    >
      <ChoixJour
        :chosen-day="answers.date"
        period="upcoming"
        @choose="chooseDate"
      />
    </EtapeParcours>

    <EtapeParcours
      :is-open="currentStep === 'format'"
      question="Comment voulez-&#8288;vous jouer&nbsp;?"
    >
      <ReponsesAuChoix
        :answers="formatOptions"
        :chosen-value="answers.format"
        @choose="chooseFormat"
      />
    </EtapeParcours>

    <EtapeParcours
      :is-open="currentStep === 'visibility'"
      question="Qui peut le voir&nbsp;?"
    >
      <ReponsesAuChoix
        :answers="visibilityOptions"
        :chosen-value="answers.visibility"
        @choose="chooseVisibility"
      />
    </EtapeParcours>

    <EtapeParcours
      :is-open="currentStep === 'location'"
      question="Où jouez-vous&nbsp;?"
      asks-for-text
    >
      <UForm
        :schema="locationSchema"
        :state="answers"
        :validate-on="VALIDATE_ON"
        @submit="goToNext"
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
      :is-open="currentStep === 'description'"
      question="Des choses à préciser&nbsp;?"
      asks-for-text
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
