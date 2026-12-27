<script setup lang="ts">
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
//
// Header (mode interne, onglets + menu owner) déclaré via useAppHeader et
// rendu une fois par le layout. L'onglet actif reste piloté par la page :
// activeTab est un ref local, le header le met à jour via onTabChange.
import type {
  Team,
  TournamentMatch,
  TournamentStatus,
  TournamentVisibility,
} from "../../../types";
import type { HeaderAction, HeaderMenuItem } from "~/composables/useAppHeader";
import type { CarteEquipePlayer } from "~/components/CarteEquipe.vue";
import { describeTournamentLeave } from "../../../utils/leave-description";
import { startTournamentErrorMeansStaleScreen } from "../../../utils/start-tournament-errors";

const route = useRoute();
const tournamentStore = useTournamentStore();
const {
  currentTournament,
  teams,
  matches,
  ranking,
  pools,
  isOwnerOfCurrentTournament,
  currentUserIsInCurrentTournament,
} = storeToRefs(tournamentStore);
const profileStore = useProfileStore();
const { profileById } = storeToRefs(profileStore);
const { showError } = useErrorToast();
const { announceWriteRefusal } = useWriteRefusedFeedback();
const { announceInvitationRefusal } = useInvitationFeedback();
const toast = useToast();
const { announceStartRefusal } = useStartTournamentFeedback();

// Alias local lisible : tout l'ownership conditionne des actions admin
// dans le template, on ne le manipule jamais ailleurs.
const isOwner = isOwnerOfCurrentTournament;

// Un tournoi public se suit sans compte : mêmes onglets, sans aucune action.
const session = useSupabaseSession();
const isVisitorWithoutAccount = computed(() => session.value === null);
const { goToLoginThenComeBack } = usePathAfterLogin();

// Hydratation best-effort du profil de l'organisateur — pour la ligne
// "Organisé par" (non-owner) ET pour le pseudo live de l'owner sur ses
// propres cartes d'équipe (getPlayerDisplayName lit profileById ; le profil
// courant n'est plus chargé implicitement sur cette page). loadProfilesByIds
// dédupe via le cache ; le `void` est fire-and-forget, il ne throw jamais.
watch(
  currentTournament,
  (tournament) => {
    if (tournament?.ownerId) {
      void profileStore.loadProfilesByIds([tournament.ownerId]);
    }
  },
  { immediate: true },
);

// Nom de l'organisateur si son profil est résolu, sinon null (la ligne
// "Organisé par" est alors omise — pas de placeholder). Absent pour un visiteur
// sans compte, null si l'organisateur a supprimé son compte.
function organizerName(ownerId: string | null | undefined): string | null {
  if (!ownerId) return null;
  return profileById.value[ownerId]?.displayName ?? null;
}

const tournamentId = computed(() => route.params.tournamentId as string);

const tournamentIdIsValid = computed(() => isUuid(tournamentId.value));

const isLoadingDetail = ref(true);

// Token local pour invalider le flip de isLoadingDetail si une nouvelle
// requête a démarré entre-temps. Combiné avec le token store
// (loadTournament), on a une défense en profondeur : le store ignore
// l'écriture des données de A, la page ignore le flip de A.
let loadDetailRequestId = 0;

// Flèche retour contextuelle : « Profil » si on est arrivé depuis une
// entrée du journal (origine mémorisée par la page profil dans
// sessionStorage), sinon « Accueil ». Toute origine absente, invalide ou
// d'un autre tournoi retombe sur Accueil — jamais de flèche cassée.
const DEFAULT_BACK_LINK = { label: "Accueil", to: "/" };
const { readOrigin, clearOrigin } = useBackOrigin();
const headerBackLink = ref(DEFAULT_BACK_LINK);

// L'entrée est consommée quand on quitte le CONTEXTE du tournoi (accueil,
// profil…) — PAS quand on descend vers une sous-page du même tournoi (les
// résultats sont une route sœur : y aller démonte cette page, mais
// l'aller-retour podium doit préserver la flèche). D'où une garde sur la
// DESTINATION plutôt qu'onUnmounted. Un F5 ne déclenche aucune garde de
// navigation → le retour contextuel survit au rechargement.
onBeforeRouteLeave((to) => {
  // Base reconstruite à l'invocation : un changement de param A→B réutilise
  // le composant sans re-setup, une valeur figée testerait la base de A.
  const tournamentBasePath = `/tournaments/${tournamentId.value}`;
  if (!pathBelongsToContext(to.path, tournamentBasePath)) {
    clearOrigin(tournamentBasePath);
  }
});

// Chargement du détail (tournoi, puis membres en parallèle), protégé par le
// token de course de la page. Sert au chargement initial et au rechargement
// après un refus d'écriture.
async function loadDetail(id: string): Promise<void> {
  const requestId = ++loadDetailRequestId;
  isLoadingDetail.value = true;
  try {
    await tournamentStore.loadTournament(id);
    // Fire-and-forget : les membres alimentent le sélecteur de joueurs du
    // TeamFormModal (et la modal "Gérer les invités"). loadTournamentMembers
    // a son propre token de course, OK de l'appeler en parallèle sans await.
    if (!isVisitorWithoutAccount.value) {
      void tournamentStore.loadTournamentMembers(id);
    }
  } catch (error) {
    if (requestId === loadDetailRequestId) showError(error);
  } finally {
    if (requestId === loadDetailRequestId) {
      isLoadingDetail.value = false;
    }
  }
}

// Après un refus d'écriture (WriteRefusedError : le tournoi a été terminé,
// supprimé ou modifié ailleurs), ou un refus de démarrage qui dit l'écran
// périmé (StartTournamentError, cf. startTournamentErrorMeansStaleScreen :
// lancé ailleurs, matchs déjà là, équipes changées), ou un refus d'équipe de
// même nature (TeamError, cf. teamErrorMeansStaleScreen) : l'écran ne reflète
// plus la base. Le refus est annoncé par son composable ; ici on recharge
// l'objet en place, même chemin que le chargement initial, pour que l'écran
// retrouve la réalité.
async function reloadAfterRefusal(): Promise<void> {
  await loadDetail(tournamentId.value);
}

// watch(tournamentId, immediate: true) : couvre le mount initial ET
// la réutilisation de composant Nuxt sur changement de paramètre de
// route (sans cela, onMounted ne refire pas et l'état reste bloqué).
watch(
  tournamentId,
  async (id, previousId) => {
    if (previousId !== undefined) clearOrigin(`/tournaments/${previousId}`);
    // Id malformé : « Tournoi introuvable » immédiat, sans requête ni toast
    // (le cast uuid échouerait côté base — erreur technique présentée à
    // tort comme une panne, pour un id qui ne peut rien désigner). La
    // branche introuvable du template couvre déjà ce cas (id mismatch).
    if (!tournamentIdIsValid.value) {
      isLoadingDetail.value = false;
      return;
    }
    headerBackLink.value = readOrigin(`/tournaments/${id}`) ?? DEFAULT_BACK_LINK;
    await loadDetail(id);
  },
  { immediate: true },
);

// Ajouter ou supprimer une équipe changerait les matchs déjà générés : c'est
// possible en brouillon seulement.
const tournamentIsDraft = computed(
  () => currentTournament.value?.status === "draft",
);

const canAddOrDeleteTeams = computed(
  () => isOwner.value && tournamentIsDraft.value,
);

const STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: "Brouillon",
  in_progress: "En cours",
  completed: "Terminé",
};

const statusLabel = computed(() =>
  currentTournament.value ? STATUS_LABELS[currentTournament.value.status] : "",
);

// Sous-titre du header (présentation pure) : « lieu · date », complété de
// l'organisateur pour les non-owners quand son profil est résolu.
const headerSubtitle = computed(() => {
  const tournament = currentTournament.value;
  if (!tournament) return "";
  const parts: string[] = [];
  if (tournament.location) parts.push(tournament.location);
  parts.push(formatDate(tournament.date));
  if (!isOwner.value) {
    const organizer = organizerName(tournament.ownerId);
    if (organizer) parts.push(`Par ${organizer}`);
  }
  return parts.join(" · ");
});

const tabItems = [
  { label: "Équipes", slot: "teams" as const },
  { label: "Matchs", slot: "matches" as const },
  { label: "Classement", slot: "ranking" as const },
];

// Onglets du header navy : AppHeader attend { id, label } ; les ids
// reprennent les indices string de l'activeTab existant (manipulé par
// startTournament pour basculer vers Matchs au lancement).
const headerTabs = tabItems.map((tab, index) => ({
  id: String(index),
  label: tab.label,
}));

// Onglet initial : param de query optionnel `?tab=` (nom FR → slot
// existant), pour ouvrir directement un onglet depuis un lien (ex. le
// bouton « Revoir le classement » du podium). Lecture one-shot au setup
// (chaque navigation vers cette page remonte le composant) ; param
// absent ou invalide → onglet par défaut, comportement inchangé.
const TAB_QUERY_PARAM_TO_SLOT: Record<
  string,
  (typeof tabItems)[number]["slot"]
> = {
  equipes: "teams",
  matchs: "matches",
  classement: "ranking",
};

function initialTabIndex(): string {
  const tabQueryParam = route.query.tab;
  const requestedSlot =
    typeof tabQueryParam === "string"
      ? TAB_QUERY_PARAM_TO_SLOT[tabQueryParam]
      : undefined;
  const tabIndex = requestedSlot
    ? tabItems.findIndex((tab) => tab.slot === requestedSlot)
    : -1;
  return tabIndex >= 0 ? String(tabIndex) : "0";
}

const activeTab = ref(initialTabIndex());

const formModalOpen = ref(false);
const editingTeam = ref<Team | null>(null);
const deleteModalOpen = ref(false);
const teamPendingDeletion = ref<Team | null>(null);

function openCreateForm() {
  if (!canAddOrDeleteTeams.value) return;
  editingTeam.value = null;
  formModalOpen.value = true;
}

function openEditForm(team: Team) {
  if (!canEditTeams.value) return;
  editingTeam.value = team;
  formModalOpen.value = true;
}

function askDeleteConfirmation(team: Team) {
  if (!canAddOrDeleteTeams.value) return;
  teamPendingDeletion.value = team;
  deleteModalOpen.value = true;
}

async function confirmDelete() {
  if (teamPendingDeletion.value) {
    try {
      await tournamentStore.deleteTeam(teamPendingDeletion.value.id);
    } catch (error) {
      if (announceWriteRefusal(error)) {
        await reloadAfterRefusal();
      } else {
        showError(error);
      }
    }
  }
  teamPendingDeletion.value = null;
}

const teamsById = computed<Record<string, Team>>(() => {
  return Object.fromEntries(teams.value.map((team) => [team.id, team]));
});

function getTeamById(teamId: string): Team | null {
  return teamsById.value[teamId] ?? null;
}

// Joueurs d'une équipe pour la carte (présentation pure) : nom résolu
// (pseudo live si le profil est hydraté, sinon snapshot — via l'util
// partagée) + userId pour que la carte lie les joueurs à compte vers leur
// profil (les joueurs libres restent du texte).
function teamCardPlayers(team: Team): CarteEquipePlayer[] {
  return team.players.map((player) => ({
    displayName: getPlayerDisplayName(player, profileById.value),
    userId: player.userId,
    isPending: player.pendingUserId !== undefined,
  }));
}

const tournamentHasPools = computed(
  () => currentTournament.value?.format === "pools",
);

const poolSheets = computed(() =>
  buildPoolSheets(pools.value, teams.value, matches.value),
);

const qualifiedTeamIds = computed(() =>
  listQualifiedTeams(
    pools.value,
    teams.value,
    matches.value,
    currentTournament.value?.finalBracketSize ?? 0,
  ).map((standing) => standing.teamId),
);

const finalPhaseIsLaunched = computed(() =>
  matches.value.some((match) => match.stage === "final_phase"),
);

// Entre le lancement du tournoi et celui de la phase finale, les onglets
// Matchs et Classement annoncent la suite.
const announcesFinalPhase = computed(
  () =>
    tournamentHasPools.value &&
    tournamentStatus.value === "in_progress" &&
    !finalPhaseIsLaunched.value,
);

const {
  isLaunchingFinalPhase,
  isCancellingFinalPhase,
  launchFinalPhase,
  cancelFinalPhase,
  handleFinalPhaseRefusal,
} = useFinalPhaseActions(reloadAfterRefusal);

// Lancée depuis l'onglet Classement, la phase finale se joue dans Matchs.
async function launchFinalPhaseThenShowMatches() {
  await launchFinalPhase();
  if (finalPhaseIsLaunched.value) showMatchesTab();
}

function showMatchesTab() {
  activeTab.value = String(tabItems.findIndex((tab) => tab.slot === "matches"));
}

const tournamentStatus = computed(() => currentTournament.value?.status);

const tournamentIsCompleted = computed(
  () => tournamentStatus.value === "completed",
);

// Source de vérité unique du droit de saisir un score (même pattern que
// canManageMembers) : consommé par la garde d'ouverture de la modale ET
// par la prop can-score des scoreboards.
const canScore = computed(() => isOwner.value && !tournamentIsCompleted.value);

// Le nom et les joueurs d'une équipe se corrigent jusqu'à la fin du tournoi :
// ses matchs et ses scores n'en dépendent pas. Terminé, il faut le rouvrir.
const canEditTeams = computed(
  () => isOwner.value && !tournamentIsCompleted.value,
);

const lockedTeamsNotice = computed(() => {
  if (!isOwner.value || tournamentIsDraft.value) return null;
  return tournamentIsCompleted.value
    ? "Le tournoi est terminé. Pour corriger une équipe, rouvrez-le depuis le menu en haut."
    : "Le tournoi a démarré : le nom et les joueurs d'une équipe se corrigent encore, mais vous ne pouvez plus ajouter ni supprimer d'équipe.";
});

const minimumTeamCount = computed(() =>
  tournamentHasPools.value ? MIN_TEAMS_FOR_POOLS : 2,
);

const hasEnoughTeamsToStart = computed(
  () => teams.value.length >= minimumTeamCount.value,
);

// Tailles de tableau final possibles, la recommandée en premier. Le choix de
// l'organisateur ne tient que s'il convient encore au nombre d'équipes.
const bracketSizes = computed(() => listBracketSizes(teams.value.length));
const chosenBracketSize = ref<number | null>(null);
const finalBracketSize = computed({
  get: () => {
    const choice = chosenBracketSize.value;
    const choiceStillFits =
      choice !== null && bracketSizes.value.includes(choice);
    return choiceStillFits ? choice : (bracketSizes.value[0] ?? 0);
  },
  set: (bracketSize: number) => {
    chosenBracketSize.value = bracketSize;
  },
});

const isStartingTournament = ref(false);

// Démarrage : une seule écriture (une RPC par format, statut puis matchs
// dans une transaction). Un refus typé est annoncé traduit ; s'il dit
// l'écran périmé (lancé ailleurs, matchs déjà là, plus assez d'équipes), on
// recharge. showError ne reçoit plus que les erreurs étrangères au domaine.
async function startTournament() {
  const tournament = currentTournament.value;
  if (tournament === null || isStartingTournament.value) return;
  isStartingTournament.value = true;
  try {
    if (tournamentHasPools.value) {
      await tournamentStore.startPoolTournament(finalBracketSize.value);
    } else {
      await tournamentStore.startTournament();
    }
    showMatchesTab();
  } catch (error) {
    if (announceStartRefusal(error, tournament.format)) {
      if (startTournamentErrorMeansStaleScreen(error.code)) {
        await reloadAfterRefusal();
      }
    } else {
      showError(error);
    }
  } finally {
    isStartingTournament.value = false;
  }
}

const scoreModalOpen = ref(false);
const matchBeingScored = ref<TournamentMatch | null>(null);

function openScoreModal(match: TournamentMatch) {
  if (!canScore.value) return;
  matchBeingScored.value = match;
  scoreModalOpen.value = true;
}

const matchBeingScoredTeamA = computed(() =>
  matchBeingScored.value ? getTeamById(matchBeingScored.value.teamAId) : null,
);
const matchBeingScoredTeamB = computed(() =>
  matchBeingScored.value ? getTeamById(matchBeingScored.value.teamBId) : null,
);

// Le classement est calculé par le store via computeRanking et affiché
// par la page — pas de logique métier ici.

const pendingMatchCount = computed(
  () => matches.value.filter((match) => match.status === "pending").length,
);

const hasAnyCompletedMatch = computed(() =>
  matches.value.some((match) => match.status === "completed"),
);

// En poules, le classement s'affiche dès le tirage : il en montre d'abord la
// composition.
const showsRanking = computed(
  () => hasAnyCompletedMatch.value || pools.value.length > 0,
);

const allMatchesAreCompleted = computed(
  () => matches.value.length > 0 && pendingMatchCount.value === 0,
);

// Un tournoi en poules a aussi besoin de son classement final, qui n'existe
// qu'avec les scores de la finale et de la petite finale.
const canCompleteTournament = computed(
  () =>
    ranking.value.length > 0 &&
    tournamentStatus.value === "in_progress" && allMatchesAreCompleted.value,
);

const completeModalOpen = ref(false);
const isCompletingTournament = ref(false);

function askCompleteConfirmation() {
  if (!canCompleteTournament.value) return;
  completeModalOpen.value = true;
}

async function confirmCompleteTournament() {
  if (isCompletingTournament.value) return;
  isCompletingTournament.value = true;
  try {
    const hasCompleted = await tournamentStore.completeTournament();
    if (hasCompleted) {
      await navigateTo(`/tournaments/${tournamentId.value}/results`);
    }
  } catch (error) {
    if (announceWriteRefusal(error)) {
      await reloadAfterRefusal();
    } else if (!(await handleFinalPhaseRefusal(error))) {
      showError(error);
    }
  } finally {
    isCompletingTournament.value = false;
    completeModalOpen.value = false;
  }
}

// L'organisateur qui termine arrive sur le podium ; les autres sont prévenus.
usePodiumAnnouncement(
  () => currentTournament.value,
  () => isCompletingTournament.value,
);

const reopenModalOpen = ref(false);
const isReopeningTournament = ref(false);

function askReopenConfirmation() {
  if (!isOwner.value || !tournamentIsCompleted.value) return;
  reopenModalOpen.value = true;
}

async function confirmReopenTournament() {
  if (isReopeningTournament.value) return;
  isReopeningTournament.value = true;
  try {
    await tournamentStore.reopenTournament();
    showMatchesTab();
  } catch (error) {
    if (announceWriteRefusal(error)) await reloadAfterRefusal();
    else showError(error);
  } finally {
    isReopeningTournament.value = false;
    reopenModalOpen.value = false;
  }
}

// La suppression reste possible à tout moment : la modale annonce ce qui sera
// perdu. La base supprime en cascade équipes et matchs, et retire les
// statistiques d'un tournoi terminé.
const tournamentDeletionWarning = computed(() =>
  currentTournament.value === null
    ? ""
    : describeTournamentDeletion(
        currentTournament.value.status,
        teams.value.length,
        matches.value,
      ),
);

const tournamentDeleteModalOpen = ref(false);
const isDeletingTournament = ref(false);

function askTournamentDeleteConfirmation() {
  if (!isOwner.value) return;
  tournamentDeleteModalOpen.value = true;
}

async function confirmTournamentDelete() {
  if (isDeletingTournament.value) return;
  isDeletingTournament.value = true;
  try {
    await tournamentStore.deleteTournament(tournamentId.value);
    tournamentDeleteModalOpen.value = false;
    await navigateTo("/");
  } catch (error) {
    if (announceWriteRefusal(error)) {
      // Rien n'a été supprimé : on reste sur la page et on la recharge —
      // le tournoi est toujours là (refus), ou introuvable (déjà parti ;
      // la liste de l'accueil, chargée une fois par session, le garde
      // jusqu'au prochain chargement — comportement préexistant à toute
      // suppression faite ailleurs).
      tournamentDeleteModalOpen.value = false;
      await reloadAfterRefusal();
    } else {
      showError(error);
    }
  } finally {
    isDeletingTournament.value = false;
  }
}

const visibilityToggleModalOpen = ref(false);
const isTogglingVisibility = ref(false);

function askVisibilityToggle() {
  if (!isOwner.value) return;
  visibilityToggleModalOpen.value = true;
}

const membersModalOpen = ref(false);

// Source de vérité unique du droit de gestion des invités. Deux
// conditions combinées, consommées par : (1) le v-if du bouton dans
// la barre d'actions, (2) la garde de openMembersModal, (3) le
// watcher d'auto-fermeture ci-dessous. Centraliser ici évite tout
// drift entre sites de consommation. L'invitation est autorisée sur
// les tournois privés ET publics (Phase F.1) : l'invité bascule en
// "Partagés avec moi" via la partition home, sans badge dédié.
const canManageMembers = computed(() => {
  if (!isOwner.value) return false;
  if (tournamentIsCompleted.value) return false;
  return true;
});

function openMembersModal() {
  if (!canManageMembers.value) return;
  membersModalOpen.value = true;
}

// Auto-fermeture si la permission disparaît pendant que le modal est
// ouvert : passage en 'completed', bascule public, perte d'ownership.
// Sans ce watch, l'utilisateur pourrait continuer à inviter/désinviter
// sur un tournoi qui ne le permet plus, le temps qu'il ferme à la
// main. Couvre notamment le cas multi-onglets.
watch(canManageMembers, (canManage) => {
  if (!canManage) {
    membersModalOpen.value = false;
  }
});

async function confirmVisibilityToggle() {
  const isPublic = currentTournament.value?.visibility === "public";
  await changeVisibility(isPublic ? "private" : "public");
}

// Partager : à tous pour un tournoi public ; à l'organisateur seul pour un
// tournoi privé, qu'il doit d'abord rendre public.
const canShareTournament = computed(
  () => isOwner.value || currentTournament.value?.visibility === "public",
);

const shareIsRequested = ref(false);
const shareModalOpen = computed({
  get: () => shareIsRequested.value && canShareTournament.value,
  set: (isOpen: boolean) => {
    shareIsRequested.value = isOpen;
  },
});

async function changeVisibility(targetVisibility: TournamentVisibility) {
  if (currentTournament.value === null) return;
  if (isTogglingVisibility.value) return;
  isTogglingVisibility.value = true;
  try {
    await tournamentStore.setTournamentVisibility(
      currentTournament.value.id,
      targetVisibility,
    );
    visibilityToggleModalOpen.value = false;
  } catch (error) {
    if (announceWriteRefusal(error)) {
      visibilityToggleModalOpen.value = false;
      await reloadAfterRefusal();
    } else {
      showError(error);
    }
  } finally {
    isTogglingVisibility.value = false;
  }
}

// Se retirer reste possible à tout moment, même tournoi terminé : le nom reste
// écrit, seul son lien avec le compte disparaît.
const leaveModalOpen = ref(false);
const isLeavingTournament = ref(false);

const leaveDescription = computed(() =>
  currentTournament.value === null
    ? ""
    : describeTournamentLeave({
        visibility: currentTournament.value.visibility,
        isOrganizedByMe: isOwner.value,
      }),
);

function askLeaveConfirmation() {
  if (!currentUserIsInCurrentTournament.value) return;
  leaveModalOpen.value = true;
}

async function confirmLeaveTournament() {
  if (isLeavingTournament.value) return;
  isLeavingTournament.value = true;
  try {
    const tournamentStaysVisible =
      await tournamentStore.leaveCurrentTournament();
    leaveModalOpen.value = false;
    toast.add({
      title: "Votre compte n'est plus relié à ce tournoi",
      color: "success",
      icon: "i-lucide-check",
    });
    if (!tournamentStaysVisible) await navigateTo("/");
  } catch (error) {
    if (!announceInvitationRefusal(error)) showError(error);
  } finally {
    isLeavingTournament.value = false;
  }
}

const leaveMenuItem: HeaderMenuItem = {
  label: "Me retirer",
  icon: "i-lucide-log-out",
  onSelect: askLeaveConfirmation,
};

const { report } = useReport();

function reportTournament() {
  if (currentTournament.value === null) return;
  report({
    label: `Tournoi « ${currentTournament.value.name} »`,
    url: buildTournamentShareLink(window.location.origin, tournamentId.value),
  });
}

const reportMenuItem: HeaderMenuItem = {
  label: "Signaler",
  icon: "i-lucide-flag",
  onSelect: reportTournament,
};

// Menu « ⋯ » : les actions de l'organisateur, le retrait pour un joueur, et le
// signalement d'un tournoi public par toute autre personne, même sans compte.
// On ne pousse que les actions possibles.
function buildHeaderMenuItems(): HeaderMenuItem[] {
  const tournament = currentTournament.value;
  if (!tournament) return [];
  const leaveMenuItems = currentUserIsInCurrentTournament.value
    ? [leaveMenuItem]
    : [];
  const tournamentIsPublic = tournament.visibility === "public";
  if (!isOwner.value) {
    return tournamentIsPublic
      ? [...leaveMenuItems, reportMenuItem]
      : leaveMenuItems;
  }

  const menuItems: HeaderMenuItem[] = [
    {
      label: "Modifier les infos",
      icon: "i-lucide-pencil",
      onSelect: () => void navigateTo(`/tournaments/${tournament.id}/edit`),
    },
    {
      label: tournamentIsPublic ? "Rendre privé" : "Rendre public",
      icon: tournamentIsPublic ? "i-lucide-lock" : "i-lucide-globe",
      onSelect: askVisibilityToggle,
    },
  ];
  if (canManageMembers.value) {
    menuItems.push({
      label: "Gérer les invités",
      icon: "i-lucide-users",
      onSelect: openMembersModal,
    });
  }
  if (tournamentIsCompleted.value) {
    menuItems.push({
      label: "Rouvrir le tournoi",
      icon: "i-lucide-rotate-ccw",
      onSelect: askReopenConfirmation,
    });
  }
  menuItems.push(...leaveMenuItems, {
    label: "Supprimer le tournoi",
    icon: "i-lucide-trash-2",
    isDestructive: true,
    onSelect: askTournamentDeleteConfirmation,
  });
  return menuItems;
}

const shareHeaderAction: HeaderAction = {
  id: "share",
  icon: "i-lucide-share-2",
  label: "Partager",
  ariaLabel: "Partager le tournoi",
  onClick: () => {
    shareIsRequested.value = true;
  },
};

const loginHeaderAction: HeaderAction = {
  id: "login",
  icon: "i-lucide-log-in",
  label: "Se connecter",
  ariaLabel: "Se connecter",
  onClick: () => void goToLoginThenComeBack(),
};

// L'accueil demande un compte : le visiteur a « Se connecter » à la place.
function buildHeaderActions(): HeaderAction[] {
  const headerActions: HeaderAction[] = [];
  if (canShareTournament.value) headerActions.push(shareHeaderAction);
  if (isVisitorWithoutAccount.value) headerActions.push(loginHeaderAction);
  return headerActions;
}

// Config header. Pas de header sur les états chargement / introuvable (comme
// avant) : on mirror la condition de la branche valide du template. watchEffect
// pour suivre statut, sous-titre, onglet actif et menu owner.
const { set: setHeader, clear: clearHeader } = useAppHeader();
watchEffect(() => {
  const tournament = currentTournament.value;
  const showsValidContent =
    !isLoadingDetail.value &&
    !!tournament &&
    tournament.id === tournamentId.value;
  if (!showsValidContent) {
    clearHeader();
    return;
  }
  setHeader({
    mode: "interne",
    back: isVisitorWithoutAccount.value ? undefined : headerBackLink.value,
    actions: buildHeaderActions(),
    kicker: `● ${statusLabel.value}`,
    title: tournament.name,
    subtitle: headerSubtitle.value,
    tabs: headerTabs,
    activeTab: activeTab.value,
    onTabChange: (tabId) => {
      activeTab.value = tabId;
    },
    menuItems: buildHeaderMenuItems(),
  });
});

useHead(() => ({
  title: currentTournament.value
    ? `${currentTournament.value.name} — Pétankup`
    : "Tournoi — Pétankup",
}));
</script>

<template>
  <div>
    <div v-if="isLoadingDetail" class="py-12 text-center">
      <p class="font-sans text-sm text-(--pk-subtle)">Chargement du tournoi…</p>
    </div>

    <!-- Garde finale : on n'affiche le contenu que si le tournoi en
         mémoire correspond à l'id de route. La forme inline (vs un
         computed booléen) permet à volar de narrower currentTournament
         à non-null dans le v-else. -->
    <div
      v-else-if="!currentTournament || currentTournament.id !== tournamentId"
      class="space-y-4 py-12 text-center"
    >
      <h1 class="font-disp text-[19px] font-extrabold text-(--pk-ink)">
        {{
          isVisitorWithoutAccount
            ? "Ce tournoi est privé ou n'existe pas"
            : "Tournoi introuvable"
        }}
      </h1>
      <template v-if="isVisitorWithoutAccount">
        <p class="font-sans text-sm text-(--pk-subtle)">
          Si vous y êtes invité, connectez-vous pour l'ouvrir.
        </p>
        <UButton
          color="primary"
          block
          class="h-12 rounded-[14px] font-disp text-[13.5px] font-extrabold tracking-[0.04em] uppercase"
          @click="goToLoginThenComeBack"
        >
          Se connecter
        </UButton>
      </template>
      <UButton
        v-else
        to="/"
        variant="ghost"
        color="neutral"
        icon="i-lucide-arrow-left"
      >
        Retour à l'accueil
      </UButton>
    </div>

    <template v-else>
      <!-- ───── Onglet Équipes ───── -->
      <div v-if="activeTab === '0'" class="space-y-4">
        <div class="flex items-center justify-between">
          <h2
            class="font-disp text-[10px] font-extrabold tracking-widest uppercase text-(--pk-muted)"
          >
            {{ teams.length }} équipes inscrites
          </h2>
        </div>

        <div
          v-if="teams.length === 0"
          class="space-y-1 rounded-(--pk-r-card) border border-dashed border-(--pk-line) bg-(--pk-card) p-6 text-center"
        >
          <h3 class="font-disp text-[16.5px] font-extrabold text-(--pk-ink)">
            Aucune équipe pour l'instant
          </h3>
          <p class="font-sans text-sm text-(--pk-subtle)">
            Ajoutez les équipes participantes au tournoi
          </p>
        </div>

        <ul v-else class="space-y-2.75">
          <li v-for="team in teams" :key="team.id">
            <CarteEquipe
              :name="team.name"
              :players="teamCardPlayers(team)"
              :show-actions="canEditTeams"
              :delete-disabled="!canAddOrDeleteTeams"
              @edit="openEditForm(team)"
              @delete="askDeleteConfirmation(team)"
            />
          </li>
        </ul>

        <p
          v-if="lockedTeamsNotice !== null"
          class="font-sans text-sm text-(--pk-subtle)"
        >
          {{ lockedTeamsNotice }}
        </p>

        <UButton
          v-if="canEditTeams"
          color="primary"
          variant="dashed"
          icon="i-lucide-plus"
          block
          :disabled="!canAddOrDeleteTeams"
          class="h-13 gap-2 rounded-[14px] font-disp text-[13.5px] font-extrabold tracking-[0.04em] uppercase"
          :ui="{ leadingIcon: 'size-4' }"
          @click="openCreateForm"
        >
          Ajouter une équipe
        </UButton>

        <div
          v-if="
            tournamentStatus === 'draft' && isOwner && hasEnoughTeamsToStart
          "
          class="space-y-2.5 pt-2"
        >
          <ChoixPhaseFinale
            v-if="tournamentHasPools"
            v-model="finalBracketSize"
            :team-count="teams.length"
            :bracket-sizes="bracketSizes"
            class="pb-2"
          />
          <UButton
            color="primary"
            block
            :loading="isStartingTournament"
            class="h-13.5 rounded-[14px] font-disp text-[14.5px] font-extrabold tracking-[0.03em] uppercase text-(--pk-cream) shadow-(--pk-shadow-clay-lg)"
            @click="startTournament"
          >
            Lancer le tournoi
          </UButton>
          <p class="text-center font-sans text-xs text-(--pk-muted)">
            {{
              tournamentHasPools
                ? "Les poules sont tirées au sort au lancement. Vous ne pourrez plus ajouter ni supprimer d'équipe ensuite."
                : "Une fois lancé, vous ne pourrez plus ajouter ni supprimer d'équipe."
            }}
          </p>
        </div>

        <p
          v-else-if="
            tournamentStatus === 'draft' && isOwner && tournamentHasPools
          "
          class="text-center font-sans text-sm text-(--pk-subtle)"
        >
          Un tournoi en poules se lance à partir de
          {{ minimumTeamCount }} équipes.
        </p>
      </div>

      <!-- ───── Onglet Matchs ───── -->
      <div v-else-if="activeTab === '1'" class="space-y-4">
        <!-- En brouillon, le CTA « Lancer le tournoi » vit dans l'onglet
             Équipes — ici, uniquement les messages informatifs. -->
        <div
          v-if="
            tournamentStatus === 'draft' && isOwner && !hasEnoughTeamsToStart
          "
          class="rounded-(--pk-r-card) border border-dashed border-(--pk-line) bg-(--pk-card) p-6 text-center"
        >
          <p class="font-sans text-sm text-(--pk-subtle)">
            Ajoutez au moins {{ minimumTeamCount }} équipes pour lancer le tournoi.
          </p>
        </div>

        <div
          v-else-if="tournamentStatus === 'draft'"
          class="rounded-(--pk-r-card) border border-dashed border-(--pk-line) bg-(--pk-card) p-6 text-center"
        >
          <p class="font-sans text-sm text-(--pk-subtle)">
            Le tournoi n'a pas encore démarré.
          </p>
        </div>

        <div v-else-if="tournamentHasPools" class="space-y-8">
          <BoutonTerminerTournoi
            v-if="canCompleteTournament && isOwner"
            @complete="askCompleteConfirmation"
          />
          <AnnoncePhaseFinale
            v-if="announcesFinalPhase"
            :pools="pools"
            :teams="teams"
            :matches="matches"
            :bracket-size="currentTournament.finalBracketSize ?? 0"
            :is-owner="isOwner"
            :is-launching="isLaunchingFinalPhase"
            @launch="launchFinalPhaseThenShowMatches"
          />
          <PhaseFinale
            v-if="finalPhaseIsLaunched"
            :matches="matches"
            :teams="teams"
            :bracket-size="currentTournament.finalBracketSize ?? 0"
            :can-score="canScore"
            :is-cancelling="isCancellingFinalPhase"
            @score="openScoreModal"
            @cancel="cancelFinalPhase"
          />
          <p
            v-if="finalPhaseIsLaunched && canScore"
            class="font-sans text-sm text-(--pk-subtle)"
          >
            La phase finale est lancée : les scores de poule ne sont plus
            modifiables.
          </p>
          <section
            v-for="sheet in poolSheets"
            :key="sheet.poolNumber"
            class="space-y-3"
          >
            <h2 class="font-disp text-[16.5px] font-extrabold text-(--pk-ink)">
              {{ formatPoolName(sheet.poolNumber) }}
            </h2>
            <ManchesMatchs
              :matches="sheet.matches"
              :teams="teams"
              :can-score="canScore && !finalPhaseIsLaunched"
              heading-tag="h3"
              @score="openScoreModal"
            />
          </section>
        </div>

        <ManchesMatchs
          v-else
          :matches="matches"
          :teams="teams"
          :can-score="canScore"
          @score="openScoreModal"
        />
      </div>

      <!-- ───── Onglet Classement ───── -->
      <div v-else-if="activeTab === '2'" class="space-y-4">
        <div
          v-if="!showsRanking"
          class="rounded-(--pk-r-card) border border-dashed border-(--pk-line) bg-(--pk-card) p-6 text-center"
        >
          <p class="font-sans text-sm text-(--pk-subtle)">
            Le classement apparaîtra après le premier match.
          </p>
        </div>

        <div v-else class="space-y-4">
          <div v-if="tournamentHasPools" class="space-y-6">
            <AnnoncePhaseFinale
              v-if="announcesFinalPhase"
              :pools="pools"
              :teams="teams"
              :matches="matches"
              :bracket-size="currentTournament.finalBracketSize ?? 0"
              :is-owner="isOwner"
              :is-launching="isLaunchingFinalPhase"
              @launch="launchFinalPhaseThenShowMatches"
            />
            <section v-else-if="ranking.length > 0" class="space-y-2">
              <h2 class="font-disp text-[16.5px] font-extrabold text-(--pk-ink)">
                Classement final
              </h2>
              <LigneClassementEntete />
              <LigneClassement
                v-for="entry in ranking"
                :key="entry.teamId"
                :rank="entry.rank"
                :team-name="getTeamById(entry.teamId)?.name ?? '—'"
                :wins="entry.wins"
                :losses="entry.losses"
                :diff="entry.pointDifference"
              />
            </section>
            <p v-else class="font-sans text-sm text-(--pk-subtle)">
              La phase finale se joue dans l'onglet Matchs. Le classement final
              apparaîtra après la finale et la petite finale.
            </p>
            <ClassementPoule
              v-for="sheet in poolSheets"
              :key="sheet.poolNumber"
              :sheet="sheet"
              :teams="teams"
              :qualified-team-ids="qualifiedTeamIds"
            />
          </div>

          <div v-else class="space-y-2">
            <LigneClassementEntete />
            <LigneClassement
              v-for="entry in ranking"
              :key="entry.teamId"
              :rank="entry.rank"
              :team-name="getTeamById(entry.teamId)?.name ?? '—'"
              :wins="entry.wins"
              :losses="entry.losses"
              :diff="entry.pointDifference"
            />
          </div>

          <div v-if="tournamentStatus === 'in_progress'" class="space-y-2 pt-2">
            <BoutonTerminerTournoi
              v-if="canCompleteTournament && isOwner"
              @complete="askCompleteConfirmation"
            />
            <p
              v-else-if="pendingMatchCount > 0 && !tournamentHasPools"
              class="text-center font-sans text-xs text-(--pk-muted)"
            >
              {{ pendingMatchCount }}
              {{
                pendingMatchCount > 1
                  ? "matchs restants à jouer"
                  : "match restant à jouer"
              }}
            </p>
          </div>

          <div
            v-else-if="tournamentIsCompleted"
            class="space-y-3 rounded-(--pk-r-card) border border-(--pk-line) bg-(--pk-card) p-4 text-center"
          >
            <p class="font-sans text-sm text-(--pk-subtle)">
              Tournoi terminé le
              {{ formatDate(currentTournament.updatedAt) }}
            </p>
            <UButton
              :to="`/tournaments/${tournamentId}/results`"
              variant="soft"
              color="primary"
              icon="i-lucide-trophy"
              block
              class="h-12 rounded-(--pk-r-md) font-disp text-[13px] font-extrabold tracking-[0.04em] uppercase"
            >
              Voir les résultats
            </UButton>
          </div>
        </div>
      </div>

      <LiensLegaux v-if="isVisitorWithoutAccount" class="mt-8" />

      <TeamFormModal
        v-model:open="formModalOpen"
        :team="editingTeam"
        @refused="reloadAfterRefusal"
      />

      <TeamDeleteConfirmModal
        v-model:open="deleteModalOpen"
        :team="teamPendingDeletion"
        @confirmed="confirmDelete"
      />

      <ScoreInputModal
        v-model:open="scoreModalOpen"
        :match="matchBeingScored"
        :team-a="matchBeingScoredTeamA"
        :team-b="matchBeingScoredTeamB"
        @refused="reloadAfterRefusal"
      />

      <TournamentCompleteConfirmModal
        v-model:open="completeModalOpen"
        :tournament-name="currentTournament.name"
        :is-submitting="isCompletingTournament"
        @confirmed="confirmCompleteTournament"
      />

      <TournamentReopenConfirmModal
        v-model:open="reopenModalOpen"
        :tournament-name="currentTournament.name"
        :is-submitting="isReopeningTournament"
        @confirmed="confirmReopenTournament"
      />

      <TournamentDeleteConfirmModal
        v-model:open="tournamentDeleteModalOpen"
        :tournament-name="currentTournament.name"
        :warning="tournamentDeletionWarning"
        :is-submitting="isDeletingTournament"
        @confirmed="confirmTournamentDelete"
      />

      <LeaveConfirmModal
        v-model:open="leaveModalOpen"
        title="Me retirer du tournoi"
        :description="leaveDescription"
        :is-submitting="isLeavingTournament"
        @confirmed="confirmLeaveTournament"
      />

      <TournamentVisibilityToggleModal
        v-model:open="visibilityToggleModalOpen"
        :current-visibility="currentTournament.visibility"
        :tournament-name="currentTournament.name"
        :is-submitting="isTogglingVisibility"
        @confirmed="confirmVisibilityToggle"
      />

      <TournamentShareModal
        v-model:open="shareModalOpen"
        :tournament-id="tournamentId"
        :tournament-name="currentTournament.name"
        :visibility="currentTournament.visibility"
        :is-making-public="isTogglingVisibility"
        @make-public="changeVisibility('public')"
      />

      <TournamentMembersModal
        v-model:open="membersModalOpen"
        :tournament-id="tournamentId"
        :tournament-name="currentTournament.name"
      />
    </template>
  </div>
</template>
