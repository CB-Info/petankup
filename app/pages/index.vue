<script setup lang="ts">
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
//
// L'identité est résolue au boot par le store identity (plugin). La page
// tire ce qu'elle affiche — liste des tournois et profil courant — dès que
// l'identité est connue (watcher ci-dessous), puis observe
// hasFetchedTournaments / l'erreur affichée et fournit un retry manuel.
//
// Header (mode accueil) déclaré via useAppHeader et rendu une fois par le
// layout. La déconnexion reste accessible via /account (pastille profil).
import matchImage from "~/assets/illustrations/partie.webp";
import podiumImage from "~/assets/illustrations/podium.webp";
import type { Tournament, TournamentStatus } from "../types";
import { formatShortDate } from "../utils/format";

const tournamentStore = useTournamentStore();
const {
  myTournaments,
  sharedTournaments,
  publicTournaments,
  tournamentInProgress,
  matchProgress,
  hasFetchedTournaments,
  lastLoadTournamentsError,
} = storeToRefs(tournamentStore);
const profileStore = useProfileStore();
const { profileById, currentProfile } = storeToRefs(profileStore);
const identityStore = useIdentityStore();
const { currentUserId, identityUnavailable, lastResolveError } =
  storeToRefs(identityStore);
const { hasInvitations } = storeToRefs(useInvitationStore());
const { showError } = useErrorToast();

// Chargement gaté sur l'identité : liste des tournois + profil courant
// (pastille du header). Les deux actions sont idempotentes et dédupliquent
// leurs requêtes en vol ; `void` : fire-and-forget, elles ne throw pas.
// immediate : couvre le boot (identité déjà connue ou non) et le changement
// de compte.
watch(
  currentUserId,
  (userId) => {
    if (userId === null) return;
    void tournamentStore.loadTournamentsForCurrentSession();
    void profileStore.loadCurrentProfile();
  },
  { immediate: true },
);

// Erreur affichée par la branche d'erreur : échec du chargement des
// tournois, ou identité indisponible (résolution en échec sans identité
// connue — jamais une erreur d'identité par-dessus des données valides).
const homeError = computed(
  () =>
    lastLoadTournamentsError.value ??
    (identityUnavailable.value ? lastResolveError.value : null),
);

// Initiale de la pastille profil du header. Pastille vide (valeur neutre)
// le temps du chargement du profil courant.
const profileInitial = computed(() =>
  (currentProfile.value?.displayName ?? "").charAt(0).toUpperCase(),
);

// Pastille profil → MON profil public (sens de navigation inversé : le
// compte s'atteint depuis le profil). Identité canonique du store identity ;
// dernier recours : /account.
function goToMyProfile() {
  const myUserId = currentUserId.value;
  void navigateTo(myUserId ? `/profile/${myUserId}` : "/account");
}

// Sans aucun tournoi à lui ni partie en cours, un joueur voit d'abord comment
// créer le premier, même si des tournois publics existent.
const showsFirstTournamentGuide = computed(
  () =>
    hasFetchedTournaments.value &&
    myTournaments.value.length === 0 &&
    tournamentInProgress.value === null,
);

// Titre vide le temps de tout connaître : il ne change pas sous les yeux.
const greeting = computed(() => {
  const displayName = currentProfile.value?.displayName;
  if (homeError.value) return "Pétankup";
  if (!displayName || !hasFetchedTournaments.value) return "";
  return showsFirstTournamentGuide.value
    ? `Bienvenue ${displayName}`
    : `Salut ${displayName}`;
});

// L'avancement est relu à chaque ouverture de l'accueil : des matchs ont pu être
// joués depuis.
watch(
  () => tournamentInProgress.value?.id,
  () => void tournamentStore.loadProgressOfTournamentInProgress(),
  { immediate: true },
);

const isOrganizerOfTournamentInProgress = computed(
  () => tournamentInProgress.value?.ownerId === currentUserId.value,
);

// Config header (mode accueil). watchEffect pour que le titre et l'initiale se
// mettent à jour quand le profil s'hydrate.
const { set: setHeader } = useAppHeader();
watchEffect(() => {
  setHeader({
    mode: "accueil",
    title: greeting.value,
    profileInitial: profileInitial.value,
    onProfile: goToMyProfile,
  });
});
// Un tournoi accepté rejoint la liste. En échec, homeError prend le relais.
async function reloadTournamentsAfterAcceptance() {
  try {
    await tournamentStore.loadTournaments();
  } catch (error) {
    showError(error);
  }
}

const isRetrying = ref(false);

async function retryLoadTournaments() {
  if (isRetrying.value) return;
  isRetrying.value = true;
  try {
    // Identité indisponible (getClaims en échec) : on relance seulement la
    // résolution — si elle aboutit, le watcher ci-dessus charge. Sinon
    // l'identité est connue et c'est le chargement lui-même qui a échoué :
    // on le relance. Jamais les deux, pour ne pas doubler les requêtes.
    if (currentUserId.value === null) {
      await identityStore.resolveForCurrentSession();
      return;
    }
    await tournamentStore.loadTournamentsForCurrentSession();
  } catch (error) {
    showError(error);
  } finally {
    isRetrying.value = false;
  }
}

// Ordre d'affichage : en cours d'abord (ce qui se passe maintenant),
// puis brouillons (à finir de préparer), puis terminés (archivés).
const STATUS_DISPLAY_ORDER: Record<TournamentStatus, number> = {
  in_progress: 0,
  draft: 1,
  completed: 2,
};

// Le tournoi en cours a déjà sa grande carte : il n'est pas répété dessous.
function withoutTournamentInProgress(tournaments: Tournament[]): Tournament[] {
  return tournaments.filter(
    (tournament) => tournament.id !== tournamentInProgress.value?.id,
  );
}

const sortedMyTournaments = computed(() => {
  return withoutTournamentInProgress(myTournaments.value).sort((firstTournament, secondTournament) => {
    const statusDiff =
      STATUS_DISPLAY_ORDER[firstTournament.status] -
      STATUS_DISPLAY_ORDER[secondTournament.status];
    if (statusDiff !== 0) return statusDiff;
    // Date desc : la plus récente en premier (les ISO se comparent comme du texte).
    return secondTournament.date.localeCompare(firstTournament.date);
  });
});

// Tournois partagés (je suis invité, pas owner) : pas de tri par status
// (le membre est spectateur, pas admin — la notion de progression
// d'organisateur n'a pas de sens ici), juste date desc.
const sortedSharedTournaments = computed(() => {
  return withoutTournamentInProgress(sharedTournaments.value).sort(
    (firstTournament, secondTournament) =>
      secondTournament.date.localeCompare(firstTournament.date),
  );
});

// Tournois publics d'autres owners : pas de tri par status (lecture
// pure, pas de notion de progression d'admin), juste date desc.
const sortedPublicTournaments = computed(() => {
  return [...publicTournaments.value].sort(
    (firstTournament, secondTournament) =>
      secondTournament.date.localeCompare(firstTournament.date),
  );
});

// Owners des tournois où je ne suis pas l'organisateur (partagés +
// publics). Mes propres tournois sont exclus : j'en suis l'owner, on
// n'affiche pas "Organisé par moi".
const ownerIdsToHydrate = computed(() => {
  const ownerIds = new Set<string>();
  for (const { ownerId } of [
    ...sortedSharedTournaments.value,
    ...sortedPublicTournaments.value,
  ]) {
    if (ownerId !== null) ownerIds.add(ownerId);
  }
  return [...ownerIds];
});

// Hydratation best-effort du cache des profils. loadProfilesByIds est
// idempotent (dédupe + exclut le cache) et ne throw jamais ; le `void`
// est fire-and-forget pour ne pas bloquer le rendu de la home.
watch(
  ownerIdsToHydrate,
  (ownerIds) => {
    if (ownerIds.length > 0) void profileStore.loadProfilesByIds(ownerIds);
  },
  { immediate: true },
);

// Nom de l'organisateur si son profil est déjà résolu, sinon null (la
// ligne "Organisé par" est alors omise — pas de placeholder). Pas de nom non
// plus quand l'organisateur a supprimé son compte.
function organizerName(ownerId: string | null): string | null {
  if (ownerId === null) return null;
  return profileById.value[ownerId]?.displayName ?? null;
}

type TournamentSection = {
  title: string;
  tournaments: Tournament[];
  showsOrganizer: boolean;
};

const tournamentSections = computed<TournamentSection[]>(() =>
  [
    {
      title: "Mes tournois",
      tournaments: sortedMyTournaments.value,
      showsOrganizer: false,
    },
    {
      title: "Partagés avec moi",
      tournaments: sortedSharedTournaments.value,
      showsOrganizer: true,
    },
    {
      title: "Tournois publics",
      tournaments: sortedPublicTournaments.value,
      showsOrganizer: true,
    },
  ].filter((section) => section.tournaments.length > 0),
);

const todayIsoDate = toLocalIsoDate(new Date());

// Sous-info d'une ligne : la date, puis le type de tournoi, ou l'organisateur
// pour un tournoi dont je ne suis pas l'organisateur.
function tournamentSubInfo(
  tournament: Tournament,
  showsOrganizer: boolean,
): string {
  const parts = [formatShortDate(tournament.date, todayIsoDate)];
  const organizer = showsOrganizer ? organizerName(tournament.ownerId) : null;
  if (organizer) parts.push(`par\u00A0${organizer}`);
  else if (tournament.format === "pools") parts.push("en poules");
  return parts.join(" · ");
}

useHead({ title: "Pétankup — Gestion de tournois" });
</script>

<template>
  <div>
    <InvitationsRecues
      v-if="!homeError"
      class="mb-6"
      @tournament-accepted="reloadTournamentsAfterAcceptance"
    />

    <div
      v-if="homeError"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Impossible de charger les tournois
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
        @click="retryLoadTournaments"
      >
        Réessayer
      </UButton>
    </div>

    <p
      v-else-if="!hasFetchedTournaments"
      class="py-16 text-center text-sm text-(--pk-subtle)"
    >
      Chargement…
    </p>

    <div v-else class="space-y-3">
      <template v-if="showsFirstTournamentGuide">
        <CartePremierTournoi />

        <NuxtLink
          to="/free-matches/new"
          class="flex min-h-24 items-center gap-2 overflow-hidden rounded-(--pk-r-card) bg-(--pk-card) ps-1.5 pe-4.5 text-(--pk-ink)"
        >
          <img
            :src="matchImage"
            alt=""
            width="840"
            height="720"
            class="w-26 shrink-0"
          >
          <span class="min-w-0 flex-1">
            <span class="block text-lg leading-tight font-bold">
              Noter une simple partie
            </span>
            <span class="mt-0.5 block text-[15px] text-(--pk-subtle)">
              Deux équipes, un score
            </span>
          </span>
          <UIcon
            name="i-lucide-chevron-right"
            class="size-6 shrink-0 text-primary"
          />
        </NuxtLink>

        <p
          v-if="!hasInvitations"
          class="px-3 pt-1 text-center text-[15px] leading-snug text-balance text-(--pk-subtle)"
        >
          Quelqu’un vous invite à un tournoi&nbsp;? L’invitation s’affichera ici.
        </p>
      </template>

      <template v-else>
        <CarteTournoiEnCours
          v-if="tournamentInProgress"
          :tournament="tournamentInProgress"
          :progress="matchProgress"
          :is-organizer="isOrganizerOfTournamentInProgress"
        />

        <div class="grid grid-cols-2 gap-3">
          <TuileCreation
            label="Nouveau tournoi"
            to="/tournaments/new"
            :image="podiumImage"
          />
          <TuileCreation
            label="Simple partie"
            to="/free-matches/new"
            :image="matchImage"
          />
        </div>
      </template>

      <section
        v-for="section in tournamentSections"
        :key="section.title"
        class="pt-3"
      >
        <h2 class="mb-2.5 px-1.5 text-[17px] font-semibold text-(--pk-ink)">
          {{ section.title }}
        </h2>
        <ul class="space-y-2.5">
          <li v-for="tournament in section.tournaments" :key="tournament.id">
            <NuxtLink :to="`/tournaments/${tournament.id}`" class="block">
              <CarteTournoi
                :tournament="tournament"
                :sub-info="tournamentSubInfo(tournament, section.showsOrganizer)"
              />
            </NuxtLink>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
