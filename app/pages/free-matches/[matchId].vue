<script setup lang="ts">
// Page d'une simple partie (match libre) : un bloc par équipe, avec ses joueurs
// et son score, celui des vainqueurs en orange — pseudo live si le profil est
// visible, sinon snapshot ; joueurs à compte en lien vers leur profil —,
// date et visibilité dans le header ; suppression par le créateur seul.
//
// Chargement calqué sur profile/[userId].vue : gaté sur l'identité du
// viewer via shouldReloadProfile (même problème de timing : ne charger que
// sur une transition réelle de la paire (id, viewer), jamais avant que
// l'identité soit connue), flag local isLoadingDetail + token de course,
// convergence sans identité via identityUnavailable.
//
// Header (mode interne) déclaré via useAppHeader, rendu une fois par le layout.
import matchImage from "~/assets/illustrations/partie.webp";
import type { HeaderAction } from "../../composables/useAppHeader";
import type { FreeMatch, FreeMatchSide, FreeMatchVisibility } from "../../types";
import {
  FREE_MATCH_FORMAT_LABELS,
  freeMatchFormatOf,
  playersOnSide,
  winnerSideOf,
} from "../../utils/free-match";
import { describeFreeMatchLeave } from "../../utils/leave-description";
import { shouldReloadProfile } from "../../utils/profile-load";

const route = useRoute();
const freeMatchStore = useFreeMatchStore();
const { currentFreeMatch, lastLoadFreeMatchError, isCreatorOfCurrentFreeMatch } =
  storeToRefs(freeMatchStore);
const profileStore = useProfileStore();
const { profileById } = storeToRefs(profileStore);
const identityStore = useIdentityStore();
const { currentUserId, identityUnavailable, lastResolveError } =
  storeToRefs(identityStore);
const { showError } = useErrorToast();
const { announceWriteRefusal } = useWriteRefusedFeedback();
const { announceInvitationRefusal } = useInvitationFeedback();
const toast = useToast();
const NuxtLink = resolveComponent("NuxtLink");

const matchId = computed(() => route.params.matchId as string);

const matchIdIsValid = computed(() => isUuid(matchId.value));

// Flèche retour contextuelle : « Profil » si on est arrivé depuis une
// entrée du journal (origine mémorisée par la page profil, cf.
// useBackOrigin), sinon « Accueil » — y compris depuis l'écran de
// création (il n'écrit pas d'origine, décision documentée). Miroir de la
// page tournoi : lecture dans un watch d'id dédié (l'origine n'attend pas
// la résolution d'identité du watcher de chargement), clear du contexte
// précédent sur changement de param, consommation à la sortie du contexte.
const DEFAULT_BACK_LINK = { label: "Accueil", to: "/" };
const { readOrigin, clearOrigin } = useBackOrigin();
const headerBackLink = ref(DEFAULT_BACK_LINK);

watch(
  matchId,
  (id, previousId) => {
    if (previousId !== undefined) clearOrigin(`/free-matches/${previousId}`);
    headerBackLink.value = readOrigin(`/free-matches/${id}`) ?? DEFAULT_BACK_LINK;
  },
  { immediate: true },
);

onBeforeRouteLeave((to) => {
  // Base reconstruite à l'invocation (cf. page tournoi).
  const matchBasePath = `/free-matches/${matchId.value}`;
  if (!pathBelongsToContext(to.path, matchBasePath)) {
    clearOrigin(matchBasePath);
  }
});

const isLoadingDetail = ref(true);

// Token local : seul le dernier chargement déclenché a le droit de remettre
// isLoadingDetail à false (anti-flip tardif sur navigation rapide).
let loadDetailRequestId = 0;

async function loadDetail(id: string): Promise<void> {
  const requestId = ++loadDetailRequestId;
  isLoadingDetail.value = true;
  try {
    await freeMatchStore.loadFreeMatch(id);
  } finally {
    if (requestId === loadDetailRequestId) {
      isLoadingDetail.value = false;
    }
  }
}

// Id malformé : « Match introuvable » immédiat, sans requête (le cast uuid
// échouerait côté base — erreur technique présentée à tort comme une
// panne). immediate : couvre le mount ET la réutilisation du composant sur
// changement de param de route.
watch(
  [matchId, currentUserId],
  (current, previous) => {
    if (!matchIdIsValid.value) {
      isLoadingDetail.value = false;
      return;
    }
    if (shouldReloadProfile(current, previous)) {
      void loadDetail(current[0]);
    }
  },
  { immediate: true },
);

// Convergence sans identité : la résolution a échoué sans identité connue,
// le chargement n'aura pas lieu — on sort de l'état de chargement pour
// laisser la branche d'erreur (Réessayer) s'afficher.
watch(identityUnavailable, (unavailable) => {
  if (unavailable) isLoadingDetail.value = false;
});

async function retryLoadDetail(): Promise<void> {
  if (currentUserId.value === null) {
    isLoadingDetail.value = true;
    await identityStore.resolveForCurrentSession();
    if (currentUserId.value === null) isLoadingDetail.value = false;
    return;
  }
  await loadDetail(matchId.value);
}

// Match affiché : celui du store, s'il correspond bien à la route.
const freeMatch = computed<FreeMatch | null>(() => {
  const loaded = currentFreeMatch.value;
  return loaded !== null && loaded.id === matchId.value ? loaded : null;
});

// Erreur affichée : échec du chargement, ou identité indisponible.
const detailError = computed(
  () =>
    lastLoadFreeMatchError.value ??
    (identityUnavailable.value ? lastResolveError.value : null),
);

// « Introuvable » : id malformé (tranché sans appel), ou chargement revenu
// sans match (inexistant, ou invisible via RLS). Jamais pendant un
// chargement, jamais sur une vraie panne.
const matchIsNotFound = computed(
  () =>
    !matchIdIsValid.value ||
    (!isLoadingDetail.value &&
      detailError.value === null &&
      freeMatch.value === null),
);

// --- Présentation ---

const VISIBILITY_LABELS: Record<FreeMatchVisibility, string> = {
  private: "Privé",
  public: "Public",
};

const formatLabel = computed(() => {
  const format = freeMatch.value ? freeMatchFormatOf(freeMatch.value.players) : null;
  return format === null ? "Simple partie" : FREE_MATCH_FORMAT_LABELS[format];
});

const details = computed(() =>
  freeMatch.value === null
    ? []
    : [
        { label: "Jour", value: formatDate(freeMatch.value.playedOn) },
        { label: "Format", value: formatLabel.value },
        {
          label: "Visibilité",
          value: VISIBILITY_LABELS[freeMatch.value.visibility],
        },
      ],
);

type TeamPlayerLine = {
  id: string;
  displayName: string;
  userId: string | null;
  isPending: boolean;
};

type TeamBlock = {
  side: FreeMatchSide;
  score: number;
  isWinner: boolean;
  players: TeamPlayerLine[];
};

// Nom affiché : pseudo actuel si le profil est chargé, sinon nom enregistré.
function playerLinesOf(match: FreeMatch, side: FreeMatchSide): TeamPlayerLine[] {
  return playersOnSide(match.players, side).map((player) => ({
    id: player.id,
    displayName: getPlayerDisplayName(player, profileById.value),
    userId: player.userId,
    isPending: player.pendingUserId !== undefined,
  }));
}

const teamBlocks = computed<TeamBlock[]>(() => {
  const match = freeMatch.value;
  if (match === null) return [];
  const winnerSide = winnerSideOf(match.scoreA, match.scoreB);
  return [
    { side: "A" as const, score: match.scoreA },
    { side: "B" as const, score: match.scoreB },
  ].map(({ side, score }) => ({
    side,
    score,
    isWinner: side === winnerSide,
    players: playerLinesOf(match, side),
  }));
});

// Hydratation best-effort des pseudos live des joueurs à compte.
// loadProfilesByIds dédupe, filtre le cache et ne throw jamais. Sur un match
// privé, les co-participants sans tournoi commun restent invisibles (RLS
// profils) : leur snapshot s'affiche — signalé, hors périmètre ici.
watch(
  freeMatch,
  (match) => {
    if (match === null) return;
    const linkedUserIds = match.players
      .map((player) => player.userId)
      .filter((userId): userId is string => userId !== null);
    if (linkedUserIds.length > 0) void profileStore.loadProfilesByIds(linkedUserIds);
  },
  { immediate: true },
);

// --- Suppression (créateur seul) ---

const deleteModalOpen = ref(false);
const isDeleting = ref(false);

// Garde d'opener = droit d'agir (créateur), en plus du masquage de l'action
// dans le header.
function askDeleteConfirmation() {
  if (!isCreatorOfCurrentFreeMatch.value) return;
  deleteModalOpen.value = true;
}

// Si le droit disparaît modale ouverte (changement de compte), on la ferme.
watch(isCreatorOfCurrentFreeMatch, (canDelete) => {
  if (!canDelete) deleteModalOpen.value = false;
});

async function confirmDelete() {
  if (isDeleting.value) return;
  isDeleting.value = true;
  try {
    await freeMatchStore.deleteFreeMatch(matchId.value);
    deleteModalOpen.value = false;
    toast.add({
      title: "Match supprimé",
      color: "success",
      icon: "i-lucide-check",
    });
    await navigateTo("/");
  } catch (error) {
    if (announceWriteRefusal(error)) {
      // Rien n'a été supprimé : on reste sur la page et on la recharge —
      // le match est toujours là (refus), ou introuvable (déjà parti).
      deleteModalOpen.value = false;
      await loadDetail(matchId.value);
    } else {
      showError(error);
    }
  } finally {
    isDeleting.value = false;
  }
}

// --- Retrait (tout joueur relié au match) ---

const isLinkedToMatch = computed(
  () =>
    freeMatch.value?.players.some(
      (player) => player.userId !== null && player.userId === currentUserId.value,
    ) ?? false,
);

const leaveModalOpen = ref(false);
const isLeaving = ref(false);

const leaveDescription = computed(() =>
  describeFreeMatchLeave(freeMatch.value?.players ?? []),
);

function askLeaveConfirmation() {
  if (!isLinkedToMatch.value) return;
  leaveModalOpen.value = true;
}

watch(isLinkedToMatch, (canLeave) => {
  if (!canLeave) leaveModalOpen.value = false;
});

async function confirmLeave() {
  if (isLeaving.value) return;
  isLeaving.value = true;
  try {
    await freeMatchStore.leaveFreeMatch(matchId.value);
    leaveModalOpen.value = false;
    toast.add({
      title: "Votre compte n'est plus relié à ce match",
      color: "success",
      icon: "i-lucide-check",
    });
    await navigateTo("/");
  } catch (error) {
    if (!announceInvitationRefusal(error)) showError(error);
  } finally {
    isLeaving.value = false;
  }
}

function buildHeaderActions(): HeaderAction[] {
  const headerActions: HeaderAction[] = [];
  if (isLinkedToMatch.value) {
    headerActions.push({
      id: "leave",
      icon: "i-lucide-log-out",
      label: "Me retirer",
      ariaLabel: "Me retirer du match",
      onClick: askLeaveConfirmation,
    });
  }
  if (isCreatorOfCurrentFreeMatch.value) {
    headerActions.push({
      id: "delete",
      icon: "i-lucide-trash-2",
      ariaLabel: "Supprimer le match",
      onClick: askDeleteConfirmation,
    });
  }
  return headerActions;
}

// Config header. Pas de header sur les états chargement / introuvable /
// erreur (comme la page tournoi) : on mirror la branche valide du template.
const { set: setHeader, clear: clearHeader } = useAppHeader();
watchEffect(() => {
  const match = freeMatch.value;
  if (isLoadingDetail.value || match === null) {
    clearHeader();
    return;
  }
  setHeader({
    mode: "interne",
    back: headerBackLink.value,
    title: "Simple partie",
    illustration: matchImage,
    actions: buildHeaderActions(),
  });
});

useHead(() => ({
  title: freeMatch.value
    ? `${formatLabel.value} — Pétankup`
    : "Simple partie — Pétankup",
}));
</script>

<template>
  <div>
    <div
      v-if="matchIsNotFound"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Match introuvable
      </h2>
      <p class="text-sm text-(--pk-subtle)">
        Ce match n'existe pas ou ne vous est pas visible.
      </p>
      <UButton
        to="/"
        color="primary"
        block
        size="xl"
        class="mt-2"
      >
        Retour à l'accueil
      </UButton>
    </div>

    <p
      v-else-if="isLoadingDetail"
      class="py-16 text-center text-sm text-(--pk-subtle)"
    >
      Chargement…
    </p>

    <div
      v-else-if="detailError"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Impossible de charger le match
      </h2>
      <p class="text-sm text-(--pk-subtle)">
        Vérifiez votre connexion et réessayez.
      </p>
      <UButton
        color="primary"
        block
        size="xl"
        class="mt-2"
        @click="retryLoadDetail"
      >
        Réessayer
      </UButton>
      <UButton
        to="/"
        variant="ghost"
        color="neutral"
        block
      >
        Retour à l'accueil
      </UButton>
    </div>

    <div v-else-if="freeMatch" class="space-y-2.5">
      <section
        v-for="team in teamBlocks"
        :key="team.side"
        :aria-label="team.isWinner ? 'Équipe gagnante' : 'Équipe perdante'"
        class="flex min-h-33 items-center gap-4 rounded-(--pk-r-panel) p-5 text-(--pk-ink)"
        :class="team.isWinner ? 'bg-primary-500' : 'bg-(--pk-card)'"
      >
        <ul class="min-w-0 flex-1">
          <li v-for="player in team.players" :key="player.id">
            <component
              :is="player.userId === null ? 'span' : NuxtLink"
              v-bind="
                player.userId === null
                  ? {}
                  : { to: `/profile/${player.userId}` }
              "
              class="flex min-h-11 flex-col justify-center text-[25px] leading-[1.1] font-bold tracking-[-0.03em] wrap-anywhere"
            >
              {{ player.displayName }}
              <span
                v-if="player.isPending"
                class="text-[15px] font-normal tracking-normal"
              >
                N'a pas encore répondu
              </span>
            </component>
          </li>
        </ul>
        <p
          class="shrink-0 text-[72px] leading-none font-bold tracking-[-0.04em] tabular-nums"
        >
          {{ team.score }}
        </p>
      </section>

      <dl
        class="divide-y divide-(--pk-page) rounded-(--pk-r-panel) bg-(--pk-card) px-5 py-2 text-base"
      >
        <div
          v-for="{ label, value } in details"
          :key="label"
          class="flex min-h-13 items-center justify-between gap-4"
        >
          <dt class="text-(--pk-subtle)">{{ label }}</dt>
          <dd class="text-right font-semibold text-(--pk-ink)">{{ value }}</dd>
        </div>
      </dl>

      <FreeMatchDeleteConfirmModal
        v-model:open="deleteModalOpen"
        :is-submitting="isDeleting"
        @confirmed="confirmDelete"
      />

      <LeaveConfirmModal
        v-model:open="leaveModalOpen"
        title="Me retirer du match"
        :description="leaveDescription"
        :is-submitting="isLeaving"
        @confirmed="confirmLeave"
      />
    </div>
  </div>
</template>
