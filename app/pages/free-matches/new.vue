<script setup lang="ts">
// Noter un match libre en trois questions : le format, les joueurs, le score.
// Chaque réponse se replie en une ligne modifiable. Le jour (aujourd'hui) et la
// visibilité (les joueurs) sont remplis d'avance : leurs lignes se touchent pour
// les changer. Objectif produit : noter un match en moins de 30 secondes.
//
// Pattern d'erreurs : les actions du store throw. FreeMatchError typée →
// message sous le champ concerné (score, date) ou alerte de formulaire ;
// autre erreur → toast via useErrorToast. Jamais le texte brut d'une erreur.
//
// Chargement gaté sur l'identité (store identity) : le pseudo du créateur
// (store profil, loadCurrentProfile) est nécessaire — la base exige un nom
// pour chaque joueur, lié ou non — d'où « Chargement… » avant, et la branche
// d'erreur + Réessayer si le profil ou l'identité manquent.
//
// Header (mode interne) déclaré via useAppHeader, rendu une fois par le layout.
import type { Form } from "@nuxt/ui";
import type FreeMatchPlayerInput from "../../components/FreeMatchPlayerInput.vue";
import type {
  CreateFreeMatchInput,
  CreateFreeMatchPlayerInput,
  FreeMatchErrorCode,
  FreeMatchFormat,
  FreeMatchSide,
  FreeMatchVisibility,
} from "../../types";
import { FreeMatchError } from "../../types";
import {
  FREE_MATCH_FORMATS,
  FREE_MATCH_FORMAT_LABELS,
  emptySlot,
  playersPerSide,
  resizeSide,
} from "../../utils/free-match";
import type { FreeMatchSlot } from "../../utils/free-match";
import {
  freeMatchErrorField,
  freeMatchErrorMessage,
} from "../../utils/free-match-errors";
import { buildFreeMatchSchema } from "../../utils/freeMatchSchema";
import type {
  FreeMatchFormValues,
  FreeMatchSchema,
} from "../../utils/freeMatchSchema";
import { formatChosenDay, toLocalIsoDate } from "../../utils/format";

const identityStore = useIdentityStore();
const { currentUserId, identityUnavailable, lastResolveError } =
  storeToRefs(identityStore);
const profileStore = useProfileStore();
const { currentProfile, lastLoadCurrentProfileError } =
  storeToRefs(profileStore);
const freeMatchStore = useFreeMatchStore();
const { showError } = useErrorToast();

// Config header : statique, posée une fois au montage.
const { set: setHeader } = useAppHeader();
setHeader({
  mode: "interne",
  title: "Match libre",
  back: { label: "Accueil", to: "/" },
});

// Pseudo du créateur : demandé dès que l'identité est connue (idempotent,
// dédupliqué en vol — venir de l'accueil ne coûte aucune requête).
watch(
  currentUserId,
  (userId) => {
    if (userId !== null) void profileStore.loadCurrentProfile();
  },
  { immediate: true },
);

// Le créateur, prêt à être placé : identité ET pseudo live — toujours lié à
// un compte, d'où un userId non nullable (contrairement à un FreeMatchSlot).
// null tant que l'un des deux manque (le formulaire n'est pas rendu avant).
type CreatorSlot = { userId: string; displayName: string };

const creator = computed<CreatorSlot | null>(() => {
  const userId = currentUserId.value;
  const profile = currentProfile.value;
  if (userId === null || profile === null || profile.id !== userId) return null;
  return { userId, displayName: profile.displayName };
});

// Erreur bloquante avant le formulaire : profil courant en échec, ou
// identité indisponible (résolution en échec sans identité connue).
const setupError = computed(
  () =>
    lastLoadCurrentProfileError.value ??
    (identityUnavailable.value ? lastResolveError.value : null),
);

const isRetrying = ref(false);

async function retrySetup() {
  if (isRetrying.value) return;
  isRetrying.value = true;
  try {
    // Identité indisponible : relancer seulement la résolution — si elle
    // aboutit, le watcher charge le profil. Sinon c'est le profil qui a
    // échoué : le recharger. Jamais les deux.
    if (currentUserId.value === null) {
      await identityStore.resolveForCurrentSession();
      return;
    }
    await profileStore.loadCurrentProfile();
  } finally {
    isRetrying.value = false;
  }
}

// --- État du formulaire ---

// Celui qui note le match joue toujours dans le camp A, « Mon équipe ».
const CREATOR_SIDE: FreeMatchSide = "A";
const SIDES: readonly FreeMatchSide[] = ["A", "B"];
const TEAM_NAME_BY_SIDE: Record<FreeMatchSide, string> = {
  A: "Mon équipe",
  B: "Équipe adverse",
};
// Date du jour locale, figée au montage (la page vit quelques secondes).
const todayLocalIso = toLocalIsoDate(new Date());

// sideA / sideB = slots HORS créateur : le camp
// du créateur en a un de moins, sa ligne verrouillée complète l'effectif.
// Scores en string : vide toléré pendant la frappe, converti à la
// validation (précédent ScoreInputModal).
const state = reactive<{
  // null tant que la première question n'a pas de réponse.
  format: FreeMatchFormat | null;
  sideA: FreeMatchSlot[];
  sideB: FreeMatchSlot[];
  scoreA: string;
  scoreB: string;
  playedOn: string;
  visibility: FreeMatchVisibility;
}>({
  format: null,
  sideA: [],
  sideB: [],
  scoreA: "",
  scoreB: "",
  playedOn: todayLocalIso,
  visibility: "private",
});

const formatOptions: Array<{
  value: FreeMatchFormat;
  label: string;
  description: string;
}> = FREE_MATCH_FORMATS.map((format) => ({
  value: format,
  label: FREE_MATCH_FORMAT_LABELS[format],
  description: `${playersPerSide(format)} contre ${playersPerSide(format)}`,
}));

const visibilityOptions: Array<{
  value: FreeMatchVisibility;
  label: string;
  description: string;
}> = [
  {
    value: "private",
    label: "Les joueurs",
    description: "Match privé, visible des joueurs qui ont accepté",
  },
  {
    value: "public",
    label: "Tout le monde",
    description: "Match public, visible par tous",
  },
];

function slotsOf(side: FreeMatchSide): FreeMatchSlot[] {
  return side === "A" ? state.sideA : state.sideB;
}

// Taille cible d'un camp hors créateur, pour le format courant.
function targetSlotCount(side: FreeMatchSide, format: FreeMatchFormat): number {
  const perSide = playersPerSide(format);
  return side === CREATOR_SIDE ? perSide - 1 : perSide;
}

// Changement de format : chaque camp garde ses joueurs renseignés dans
// l'ordre (cf. resizeSide) ; un rétrécissement qui écarte des joueurs
// renseignés est signalé sous le format.
const droppedPlayersNotice = ref<string | null>(null);

function describeDroppedPlayers(
  droppedCount: number,
  format: FreeMatchFormat,
): string {
  const removedPlayers =
    droppedCount > 1
      ? `${droppedCount} joueurs retirés`
      : `${droppedCount} joueur retiré`;
  const playerCount = playersPerSide(format);
  const teamSize = playerCount > 1 ? `${playerCount} joueurs` : "1 joueur";
  return `${removedPlayers} : en ${FREE_MATCH_FORMAT_LABELS[format].toLowerCase()}, chaque équipe compte ${teamSize}.`;
}

function chooseFormat(format: FreeMatchFormat) {
  const resizedA = resizeSide(state.sideA, targetSlotCount("A", format));
  const resizedB = resizeSide(state.sideB, targetSlotCount("B", format));
  state.format = format;
  state.sideA = resizedA.slots;
  state.sideB = resizedB.slots;
  const droppedCount =
    resizedA.droppedFilledCount + resizedB.droppedFilledCount;
  droppedPlayersNotice.value =
    droppedCount > 0 ? describeDroppedPlayers(droppedCount, format) : null;
  markAnswered("format");
}

// Numéro affiché d'un slot : le créateur occupe la place 1 de son camp.
function slotPlaceholder(side: FreeMatchSide, slotIndex: number): string {
  const offset = side === CREATOR_SIDE ? 2 : 1;
  return `Joueur ${slotIndex + offset}`;
}

// Comptes déjà présents dans le match, hors le slot considéré : le
// créateur, plus tous les slots liés des deux camps.
function takenUserIdsExcluding(side: FreeMatchSide, slotIndex: number): string[] {
  const takenUserIds: string[] = [];
  if (creator.value !== null) takenUserIds.push(creator.value.userId);
  for (const otherSide of SIDES) {
    slotsOf(otherSide).forEach((slot, otherIndex) => {
      const isTheSameSlot = otherSide === side && otherIndex === slotIndex;
      if (!isTheSameSlot && slot.userId !== null) takenUserIds.push(slot.userId);
    });
  }
  return takenUserIds;
}

// --- Score ---

function parseScore(rawScore: string): number {
  return rawScore === "" ? 0 : Number(rawScore);
}

const scoreForDisplayA = computed(() =>
  state.scoreA === "" ? null : Number(state.scoreA),
);
const scoreForDisplayB = computed(() =>
  state.scoreB === "" ? null : Number(state.scoreB),
);

function setScore(side: FreeMatchSide, value: string) {
  if (side === "A") state.scoreA = value;
  else state.scoreB = value;
}

// --- Validation & soumission ---

function trimSlot(slot: FreeMatchSlot): FreeMatchSlot {
  return { userId: slot.userId, displayName: slot.displayName.trim() };
}

// Valeurs validées par le schéma : camps COMPLETS (créateur inclus, en tête
// de son camp), noms trimmés, scores numériques.
const formValues = computed<FreeMatchFormValues>(() => {
  const creatorSlot = creator.value ?? emptySlot();
  const trimmedSideA = state.sideA.map(trimSlot);
  const trimmedSideB = state.sideB.map(trimSlot);
  return {
    sideA: [creatorSlot, ...trimmedSideA],
    sideB: trimmedSideB,
    scoreA: parseScore(state.scoreA),
    scoreB: parseScore(state.scoreB),
    playedOn: state.playedOn,
    visibility: state.visibility,
  };
});

const schema = computed(() =>
  buildFreeMatchSchema({
    creatorUserId: currentUserId.value ?? "",
    today: todayLocalIso,
  }),
);

const form = useTemplateRef<Form<FreeMatchSchema>>("form");

// --- Une question à la fois ---

type FreeMatchStep = "format" | "players" | "playedOn" | "visibility" | "score";

// Les joueurs sont à redemander quand un nom manque : effacé, ou ajouté par un
// passage à un format plus grand.
function playersAreValid(): boolean {
  const validation = schema.value.safeParse(formValues.value);
  const issues = validation.error?.issues ?? [];
  return !issues.some(
    (issue) => issue.path[0] === "sideA" || issue.path[0] === "sideB",
  );
}

const { displayOf, markAnswered, edit } = useStepByStep<FreeMatchStep>({
  steps: ["format", "players", "playedOn", "visibility", "score"],
  prefilledSteps: ["playedOn", "visibility"],
  answerIsStillValid: (step) => step !== "players" || playersAreValid(),
});

const chosenFormatLabel = computed(() =>
  state.format === null ? "" : FREE_MATCH_FORMAT_LABELS[state.format],
);
const playerNames = computed(() =>
  [
    "Vous",
    ...[...state.sideA, ...state.sideB].map((slot) => slot.displayName.trim()),
  ].join(", "),
);
const chosenDayLabel = computed(() =>
  state.playedOn === todayLocalIso
    ? "Aujourd’hui"
    : formatChosenDay(state.playedOn, todayLocalIso),
);
const chosenVisibilityLabel = computed(
  () =>
    visibilityOptions.find((option) => option.value === state.visibility)
      ?.label ?? "",
);

const playerInputs =
  useTemplateRef<Array<InstanceType<typeof FreeMatchPlayerInput>>>(
    "playerInputs",
  );
const playersFooter = useTemplateRef<HTMLElement>("playersFooter");
const isCheckingPlayers = ref(false);
const invitationReminder = ref<string | null>(null);
const remindedUserIds = new Set<string>();

// Un nom qui correspond à un compte peut être invité. La proposition apparaît
// quand on quitte le champ, donc parfois en touchant « Continuer » : on reste
// alors une fois sur la question, pour qu'elle soit vue.
async function remindAccountsToInvite(): Promise<boolean> {
  const accounts = await Promise.all(
    (playerInputs.value ?? []).map((input) => input.findAccountToInvite()),
  );
  const newAccounts = accounts
    .filter((account) => account !== null)
    .filter((account) => !remindedUserIds.has(account.userId));
  if (newAccounts.length === 0) return false;
  newAccounts.forEach((account) => remindedUserIds.add(account.userId));
  invitationReminder.value =
    "Un joueur a un compte. Invitez-le pour que le match compte aussi pour lui, ou continuez sans l’inviter.";
  await nextTick();
  playersFooter.value?.scrollIntoView({ block: "nearest" });
  return true;
}

async function confirmPlayers() {
  if (isCheckingPlayers.value) return;
  isCheckingPlayers.value = true;
  invitationReminder.value = null;
  try {
    const validPlayers = await form.value?.validate({
      name: ["sideA", "sideB"],
      silent: true,
    });
    if (!validPlayers || (await remindAccountsToInvite())) return;
    droppedPlayersNotice.value = null;
    markAnswered("players");
  } finally {
    isCheckingPlayers.value = false;
  }
}

function choosePlayedOn(isoDate: string) {
  state.playedOn = isoDate;
  markAnswered("playedOn");
}

function chooseVisibility(visibility: FreeMatchVisibility) {
  state.visibility = visibility;
  markAnswered("visibility");
}

// Une correction efface les messages : ils sont recalculés à l'enregistrement.
watch(formValues, () => form.value?.clear());

// Bouton simple, pas un submit : la touche Entrée dans un champ de joueur ne doit
// pas enregistrer le match.
function submitForm() {
  void form.value?.submit();
}

// L'erreur de score est rendue sous les blocs de score plutôt que par un
// UFormField, dont le message tomberait trop bas.
const scoreErrorMessage = computed(
  () => form.value?.getErrors("score")[0]?.message ?? null,
);

const formError = ref<string | null>(null);
const isSubmitting = ref(false);

function playersOfSide(
  side: FreeMatchSide,
  slots: FreeMatchSlot[],
): CreateFreeMatchPlayerInput[] {
  return slots.map((slot) => ({
    side,
    userId: slot.userId,
    displayName: slot.displayName,
  }));
}

function buildCreateInput(): CreateFreeMatchInput {
  const values = formValues.value;
  return {
    // Aujourd'hui : la base pose elle-même la date, à l'heure de Paris, plutôt
    // que de recevoir celle du téléphone.
    playedOn: state.playedOn === todayLocalIso ? null : state.playedOn,
    visibility: values.visibility,
    scoreA: values.scoreA,
    scoreB: values.scoreB,
    players: [
      ...playersOfSide("A", values.sideA),
      ...playersOfSide("B", values.sideB),
    ],
  };
}

// Erreur métier refusée par la base : sous le champ concerné si elle en a
// un (la question du jour est rouverte pour la date), sinon en alerte.
function showServerError(code: FreeMatchErrorCode) {
  const message = freeMatchErrorMessage(code);
  const field = freeMatchErrorField(code);
  if (field === null) {
    formError.value = message;
    return;
  }
  if (field === "playedOn") edit("playedOn");
  form.value?.setErrors([{ name: field, message }]);
}

async function onSubmit() {
  if (isSubmitting.value) return;
  isSubmitting.value = true;
  formError.value = null;
  try {
    const createdMatchId = await freeMatchStore.createFreeMatch(buildCreateInput());
    await navigateTo(`/free-matches/${createdMatchId}`);
  } catch (error) {
    if (error instanceof FreeMatchError) {
      showServerError(error.code);
      return;
    }
    showError(error);
  } finally {
    isSubmitting.value = false;
  }
}

useHead({ title: "Match libre — Pétankup" });
</script>

<template>
  <div>
    <div
      v-if="setupError"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Impossible de préparer le match
      </h2>
      <p class="text-sm text-(--pk-subtle)">
        Vérifiez votre connexion et réessayez.
      </p>
      <UButton
        color="primary"
        block
        :loading="isRetrying"
        size="xl"
        class="mt-2"
        @click="retrySetup"
      >
        Réessayer
      </UButton>
    </div>

    <p
      v-else-if="creator === null"
      class="py-16 text-center text-sm text-(--pk-subtle)"
    >
      Chargement…
    </p>

    <UForm
      v-else
      ref="form"
      :schema="schema"
      :state="formValues"
      :validate-on="[]"
      class="space-y-2.5"
      @submit="onSubmit"
    >
      <EtapeParcours
        :display="displayOf('format')"
        question="Vous étiez combien&nbsp;?"
        label="Format"
        :answer="chosenFormatLabel"
        @edit="edit('format')"
      >
        <ReponsesAuChoix
          :answers="formatOptions"
          :chosen-value="state.format"
          @choose="chooseFormat"
        />
      </EtapeParcours>

      <p
        v-if="droppedPlayersNotice"
        role="status"
        class="px-1.5 py-1 text-[15px] text-(--pk-subtle)"
      >
        {{ droppedPlayersNotice }}
      </p>

      <EtapeParcours
        :display="displayOf('players')"
        question="Qui jouait&nbsp;?"
        label="Joueurs"
        :answer="playerNames"
        @edit="edit('players')"
      >
        <div class="space-y-2.5">
          <section
            v-for="side in SIDES"
            :key="side"
            class="rounded-(--pk-r-card) bg-(--pk-card) p-4.5"
          >
            <h3
              class="text-[20px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)"
            >
              {{ TEAM_NAME_BY_SIDE[side] }}
            </h3>
            <UFormField :name="`side${side}`" class="mt-3">
              <div class="space-y-2">
                <FreeMatchPlayerInput
                  v-if="side === CREATOR_SIDE"
                  locked
                  :user-id="creator.userId"
                  :display-name="creator.displayName"
                  placeholder=""
                  :taken-user-ids="[]"
                />
                <FreeMatchPlayerInput
                  v-for="(slot, slotIndex) in slotsOf(side)"
                  :key="`${side}-${slotIndex}`"
                  ref="playerInputs"
                  v-model:user-id="slot.userId"
                  v-model:display-name="slot.displayName"
                  :placeholder="slotPlaceholder(side, slotIndex)"
                  :taken-user-ids="takenUserIdsExcluding(side, slotIndex)"
                />
              </div>
            </UFormField>
          </section>
        </div>
        <div ref="playersFooter" class="scroll-my-4">
          <p
            v-if="invitationReminder"
            role="status"
            class="mt-3 px-1.5 text-[15px] leading-snug text-(--pk-subtle)"
          >
            {{ invitationReminder }}
          </p>
          <UButton
            color="primary"
            size="xl"
            block
            class="mt-4.5"
            :loading="isCheckingPlayers"
            @click="confirmPlayers"
          >
            Continuer
          </UButton>
        </div>
      </EtapeParcours>

      <EtapeParcours
        :display="displayOf('playedOn')"
        question="C’était quel jour&nbsp;?"
        label="Jour"
        :answer="chosenDayLabel"
        @edit="edit('playedOn')"
      >
        <UFormField name="playedOn">
          <ChoixJour
            :chosen-day="state.playedOn"
            period="past"
            @choose="choosePlayedOn"
          />
        </UFormField>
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
          :chosen-value="state.visibility"
          @choose="chooseVisibility"
        />
      </EtapeParcours>

      <EtapeParcours
        :display="displayOf('score')"
        question="Quel score&nbsp;?"
        label="Score"
        answer=""
        @edit="edit('score')"
      >
        <SaisieScore
          is-compact
          :team-a-name="TEAM_NAME_BY_SIDE.A"
          :team-b-name="TEAM_NAME_BY_SIDE.B"
          :score-a="scoreForDisplayA"
          :score-b="scoreForDisplayB"
          @set-score="setScore"
        />
        <p
          v-if="scoreErrorMessage"
          role="alert"
          class="mb-3 text-center text-[15px] text-error"
        >
          {{ scoreErrorMessage }}
        </p>
        <UAlert
          v-if="formError"
          color="error"
          variant="soft"
          :description="formError"
          class="mt-3"
        />
        <UButton
          color="primary"
          block
          size="xl"
          class="mt-4"
          :loading="isSubmitting"
          @click="submitForm"
        >
          Enregistrer le match
        </UButton>
      </EtapeParcours>
    </UForm>
  </div>
</template>
