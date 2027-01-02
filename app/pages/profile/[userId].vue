<script setup lang="ts">
// Page profil joueur (Phase K). Consomme le bundle chargé par le store
// (loadUserProfile, Phase J) sous l'une de ses trois formes (kind) : complet
// (profil + stats + journal), restreint (profil privé vu par un non-ami : le
// pseudo seul, A2/A4) ou inexistant.
//
// Chargement calqué sur tournaments/[tournamentId]/index.vue : flag local
// isLoadingProfile + token de course. On NE dérive PAS l'état "chargement"
// des seuls refs store car loadUserProfile vide currentProfileBundle au
// départ tout en laissant hasFetchedProfileBundle à true entre deux profils
// — sans flag local, une navigation profil→profil rendrait un bundle null.
//
// Header déclaré via useAppHeader, rendu une fois par le layout.

import type { BackOrigin } from "~/composables/useBackOrigin";
import type { ButtonProps } from "@nuxt/ui";
import matchImage from "~/assets/illustrations/partie.webp";
import type { HeaderAction, HeaderMenuItem } from "../../composables/useAppHeader";
import type {
  ProfileViewpoint,
  Teammate,
  UserTournamentResult,
} from "../../types";
import { buildUnifiedJournal, filterJournal } from "../../utils/journal";
import type { JournalFilter } from "../../utils/journal";

const route = useRoute();
const profileStore = useProfileStore();
const { currentProfileBundle, lastLoadProfileBundleError, profileById } =
  storeToRefs(profileStore);
const identityStore = useIdentityStore();
const { currentUserId, identityUnavailable } = storeToRefs(identityStore);

const userId = computed(() => route.params.userId as string);

const profileIdIsValid = computed(() => isUuid(userId.value));

// Identité du viewer = identité canonique du store identity (user.sub, ou
// getClaims en repli dans la fenêtre post-magic-link) : une seule
// transition null → id, connue avant tout chargement de profil — sans elle,
// son propre journal s'afficherait d'abord sans liens puis basculerait
// sous le doigt.
const myUserId = currentUserId;
const isSelfProfile = computed(() => userId.value === myUserId.value);

// Aperçu extérieur (A4, C6) : sur SON profil, `?preview=stranger` demande à
// la base la composition qu'un tiers recevrait — c'est elle qui décide
// (privé → pseudo seul, public → tout, entrées ouvrables si l'objet est
// public), l'écran rend la forme reçue. Le paramètre est ignoré sur le
// profil d'autrui (la base le refuserait de toute façon : not_owner).
const viewpoint = computed<ProfileViewpoint>(() =>
  isSelfProfile.value && route.query.preview === "stranger"
    ? "stranger"
    : "viewer",
);
const isPreviewingAsStranger = computed(() => viewpoint.value === "stranger");

const isLoadingProfile = ref(true);

// Token local : seul le dernier load déclenché a le droit de remettre
// isLoadingProfile à false (anti-flip tardif sur navigation rapide).
let loadProfileRequestId = 0;

async function loadProfile(id: string): Promise<void> {
  const requestId = ++loadProfileRequestId;
  isLoadingProfile.value = true;
  try {
    // Le point de vue est lu ICI, source unique : le watcher, « Réessayer »
    // et tout rechargement passent par loadProfile — un « Réessayer » en
    // aperçu ne peut pas retomber sur la vue propriétaire.
    await profileStore.loadUserProfile(id, viewpoint.value);
  } finally {
    if (requestId === loadProfileRequestId) {
      isLoadingProfile.value = false;
    }
  }
}

// Rafraîchit le bundle EN PLACE après un geste qui change le droit de voir
// le contenu (accepter un ami, le retirer) : la page ne se vide pas — le
// store garde le bundle courant jusqu'à l'arrivée du nouveau, et
// isLoadingProfile n'est pas touché. Le badge d'amitié, lui, a déjà changé
// (mutation locale du store amitié). Un échec laisse le bundle affiché et
// le dit discrètement : le geste, lui, a réussi.
async function refreshProfile(): Promise<void> {
  const refreshed = await profileStore.refreshUserProfile(
    userId.value,
    viewpoint.value,
  );
  if (!refreshed) {
    toast.add({
      title: "Le profil n'a pas pu être actualisé. Rechargez la page.",
      color: "warning",
      icon: "i-lucide-info",
    });
  }
}

// --- Statut d'amitié (A3) : dérivé du bundle du store friendship, chargé
// LAZY (gratuit si l'écran des amis ou le compte l'ont déjà chargé). Le
// bloc n'est rendu que bundle en place : statut inconnu → silence, pas
// d'écran d'erreur pour un bloc secondaire. Réservé au profil d'autrui,
// garanti par le `!isSelfProfile` explicite de sa branche : le v-if du hero
// (« Modifier ») ne suffit plus depuis l'aperçu extérieur, qui le
// désactive sur son propre profil.
const friendshipStore = useFriendshipStore();
const { friendshipBundle } = storeToRefs(friendshipStore);
const { isActionPending } = friendshipStore;
const {
  decodeFriendshipErrorCode,
  showFriendshipError,
  showFriendshipEstablished,
  showRequestOutcome,
  showPlayerBlocked,
  showQuietConfirmation,
} = useFriendshipFeedback();
const toast = useToast();

watch(
  currentUserId,
  (viewerId) => {
    if (viewerId !== null) void friendshipStore.loadFriendships();
  },
  { immediate: true },
);

const friendshipStatus = computed(() =>
  friendshipStore.friendshipStatusOf(userId.value),
);

// Demande depuis le profil : la RPC ne connaît que le PSEUDO (manque A1
// consigné) — si la personne s'est renommée depuis le chargement du
// bundle, display_name_not_found reçoit une copie dédiée à cet écran (le
// message générique « Aucun compte ne porte ce pseudo » serait absurde sur
// la page de la personne).
const isSubmittingFriendRequest = ref(false);

async function requestFromProfile(displayName: string) {
  if (isSubmittingFriendRequest.value) return;
  isSubmittingFriendRequest.value = true;
  try {
    const outcome = await friendshipStore.requestFriendship(displayName);
    showRequestOutcome(outcome);
  } catch (error) {
    const code = decodeFriendshipErrorCode(error);
    if (code === "display_name_not_found") {
      toast.add({
        title: "Ce joueur n'est plus joignable sous ce pseudo. Rechargez la page.",
        color: "warning",
        icon: "i-lucide-info",
      });
      return;
    }
    showFriendshipError(error, "request");
  } finally {
    isSubmittingFriendRequest.value = false;
  }
}

// Accepter ouvre le contenu d'un profil privé (règle A2 : ami accepté) :
// le bundle est rafraîchi en place pour que stats et journal apparaissent.
async function acceptFromProfile() {
  try {
    await friendshipStore.acceptFriendship(userId.value);
    showFriendshipEstablished();
    void refreshProfile();
  } catch (error) {
    showFriendshipError(error, "accept");
  }
}

async function refuseFromProfile() {
  try {
    await friendshipStore.refuseFriendship(userId.value);
    showQuietConfirmation();
  } catch (error) {
    showFriendshipError(error, "refuse");
  }
}

async function cancelFromProfile() {
  try {
    await friendshipStore.cancelFriendshipRequest(userId.value);
    showQuietConfirmation();
  } catch (error) {
    showFriendshipError(error, "cancel");
  }
}

const isRemovalModalOpen = ref(false);

// Retirer peut refermer le contenu (profil privé) : même rafraîchissement
// en place, la modale fermée d'abord.
async function confirmRemovalFromProfile() {
  try {
    await friendshipStore.removeFriendship(userId.value);
    isRemovalModalOpen.value = false;
    showQuietConfirmation();
    void refreshProfile();
  } catch (error) {
    showFriendshipError(error, "remove");
  }
}

const isBlockModalOpen = ref(false);

const { report } = useReport();

function reportProfile(displayName: string) {
  report({
    label: `Joueur « ${displayName} »`,
    url: new URL(`/profile/${userId.value}`, window.location.origin).href,
  });
}

// Bloquer retire l'amitié, donc l'accès à un profil privé : la page se relit.
async function confirmBlockFromProfile(displayName: string) {
  try {
    await friendshipStore.blockPlayer({ userId: userId.value, displayName });
    isBlockModalOpen.value = false;
    showPlayerBlocked();
    void refreshProfile();
  } catch (error) {
    showFriendshipError(error, "block");
  }
}

async function unblockFromProfile() {
  try {
    await friendshipStore.unblockPlayer(userId.value);
    showQuietConfirmation();
  } catch (error) {
    showFriendshipError(error, "unblock");
  }
}

// Chargement gated par l'identité du viewer (shouldReloadProfile) : à froid
// (F5, lien direct), l'identité n'est pas encore résolue au montage —
// appeler le store trop tôt sortirait silencieusement (sa garde) et la page
// afficherait « Profil introuvable » pour un simple état d'attente. On ne
// charge que sur transition réelle : premier passage identifié, résolution
// de l'identité, changement de profil, de compte ou de point de vue (entrée
// ou sortie de l'aperçu) — jamais deux fois pour le même triplet.
// isLoadingProfile (init true) reste affiché tant qu'aucun
// chargement réel n'a tranché ; sans session, la redirection /login du
// module fournit l'état terminal ; avec session mais identité indisponible
// (résolution en échec), c'est la branche d'erreur qui tranche (watcher plus
// bas). immediate : couvre le mount ET la réutilisation du composant sur
// changement de param de route.
watch(
  [userId, myUserId, viewpoint],
  (current, previous) => {
    // Garde amont, distincte du prédicat de timing : un id qui n'a pas la
    // forme d'un UUID ne peut désigner personne — introuvable immédiat,
    // sans requête (cf. profileIsNotFound côté template).
    if (!profileIdIsValid.value) {
      isLoadingProfile.value = false;
      return;
    }
    if (shouldReloadProfile(current, previous)) {
      void loadProfile(current[0]);
    }
  },
  { immediate: true },
);

// Convergence sans identité : quand la résolution échoue sans identité
// connue, le chargement n'aura pas lieu — on sort de l'état de chargement
// pour laisser la branche d'erreur (Réessayer) s'afficher.
watch(identityUnavailable, (unavailable) => {
  if (unavailable) isLoadingProfile.value = false;
});

// Réessayer : identité indisponible → relancer seulement la résolution (si
// elle aboutit, le watcher ci-dessus charge via shouldReloadProfile) ;
// sinon c'est le bundle qui a échoué → le recharger. Jamais les deux.
async function retryLoadProfile(): Promise<void> {
  if (currentUserId.value === null) {
    isLoadingProfile.value = true;
    await identityStore.resolveForCurrentSession();
    if (currentUserId.value === null) isLoadingProfile.value = false;
    return;
  }
  await loadProfile(userId.value);
}

// Accès dérivés non-null-safe : permettent à vue-tsc de narrower dans le
// template (v-if="profile") sans assertions, et fournissent stats/results à
// leur état par défaut quand le bundle est absent ou restreint. Les trois
// formes du bundle (kind) sont lues ici, une fois : `profile` existe dès
// que la base a trouvé une ligne (forme complète ou restreinte), le
// contenu n'existe que dans la forme complète.
const profile = computed(() => {
  const bundle = currentProfileBundle.value;
  return bundle !== null && bundle.kind !== "not_found" ? bundle.profile : null;
});
const fullBundle = computed(() =>
  currentProfileBundle.value?.kind === "full" ? currentProfileBundle.value : null,
);
const contentIsRestricted = computed(
  () => currentProfileBundle.value?.kind === "restricted",
);
const stats = computed(() => fullBundle.value?.stats ?? null);
const results = computed(() => fullBundle.value?.results ?? []);
const freeMatches = computed(() => fullBundle.value?.freeMatches ?? []);
const freeMatchStats = computed(() => fullBundle.value?.freeMatchStats ?? null);

// Journal unifié (S5) : tournois et matchs libres mêlés, triés par jour de
// jeu (fusion à l'affichage, cf. utils/journal.ts), plus un filtre par
// type toujours visible.
const journalFilter = ref<JournalFilter>("all");

const JOURNAL_FILTER_OPTIONS: Array<{ value: JournalFilter; label: string }> = [
  { value: "all", label: "Tout" },
  { value: "tournaments", label: "Tournois" },
  { value: "free_matches", label: "Matchs libres" },
];

const journalEntries = computed(() =>
  buildUnifiedJournal(results.value, freeMatches.value),
);

const visibleEntries = computed(() =>
  filterJournal(journalEntries.value, journalFilter.value),
);

// Un filtre sans résultat le dit, plutôt qu'une liste vide.
const emptyFilterMessage = computed(() =>
  journalFilter.value === "tournaments"
    ? "Aucun tournoi dans le journal."
    : "Aucun match libre dans le journal.",
);

// Rien à montrer : une seule phrase remplace les chiffres et le journal.
const hasPlayedNothing = computed(
  () =>
    stats.value === null &&
    freeMatchStats.value === null &&
    journalEntries.value.length === 0,
);

// « Introuvable » recouvre deux causes, distinctes de l'état d'erreur :
// un id malformé (tranché sans appel), ou un chargement effectif revenu
// sans profil. Jamais pendant un chargement en cours, jamais sur une vraie
// panne — bundle en erreur ou identité indisponible — qui garde son écran
// d'erreur et son bouton Réessayer.
const profileIsNotFound = computed(
  () =>
    !profileIdIsValid.value ||
    (!isLoadingProfile.value &&
      lastLoadProfileBundleError.value === null &&
      !identityUnavailable.value &&
      profile.value === null),
);

// Noms affichés des coéquipiers d'une entrée (présentation pure) : pseudo
// live si le profil est résolu (pré-hydraté par loadUserProfile), sinon
// snapshot — même pattern que teamPlayersNames sur la page tournoi.
function teammateNamesFor(result: UserTournamentResult): string[] {
  return playerNamesFor(result.teammates);
}

// Même résolution pour les joueurs d'un match libre (teammates/opponents
// partagent la forme Teammate).
function playerNamesFor(players: Teammate[]): string[] {
  return players.map((player) =>
    getTeammateDisplayName(player, profileById.value),
  );
}

// Mémorise l'origine AVANT la navigation vers un tournoi ou un match
// libre, pour que sa flèche retour ramène ici (et survive à un F5, cf.
// useBackOrigin) — ICI y compris l'aperçu extérieur s'il est actif : on
// revient dans l'aperçu, on n'en sort pas par accident. Un seul handler,
// sans domaine : la branche du journal passe le chemin de base du contexte
// de destination. Ignoré si le clic ouvre un nouvel onglet (modificateur ou
// bouton non principal) : sessionStorage n'y est pas partagé, écrire ne
// ferait que polluer l'onglet courant d'une origine jamais consommée.
const { rememberOrigin, readOrigin, clearOrigin } = useBackOrigin();

const thisPagePath = computed(() =>
  isPreviewingAsStranger.value
    ? `/profile/${userId.value}?preview=stranger`
    : `/profile/${userId.value}`,
);

function rememberJournalOrigin(event: MouseEvent, contextBasePath: string): void {
  const opensOutsideThisTab =
    event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0;
  if (opensOutsideThisTab) return;
  rememberOrigin(contextBasePath, thisPagePath.value);
}

// Flèche retour contextuelle (A3) : arriver depuis l'écran des amis fait
// ramener la flèche vers « Amis », sinon Accueil. Motif canonique des
// pages tournoi et match libre : lecture au watch d'id (clear du contexte
// précédent sur changement de param), consommation à la SORTIE du contexte
// — la flèche ne ment jamais, quitte à retomber sur Accueil après un
// détour profil → tournoi → retour.
const DEFAULT_BACK_LINK = { label: "Accueil", to: "/" };
const originBackLink = ref<BackOrigin | null>(null);

// Son propre profil est un onglet : pas de retour, sauf si on l'a ouvert depuis
// un autre écran.
const headerBackLink = computed(() => {
  if (isPreviewingAsStranger.value) return PREVIEW_BACK_LINK;
  if (originBackLink.value !== null) return originBackLink.value;
  return isSelfProfile.value ? undefined : DEFAULT_BACK_LINK;
});

watch(
  userId,
  (id, previousId) => {
    if (previousId !== undefined) clearOrigin(`/profile/${previousId}`);
    originBackLink.value = readOrigin(`/profile/${id}`);
  },
  { immediate: true },
);

onBeforeRouteLeave((to) => {
  const profileBasePath = `/profile/${userId.value}`;
  if (!pathBelongsToContext(to.path, profileBasePath)) {
    clearOrigin(profileBasePath);
  }
});

const RELATION_LINE_CLASS =
  "flex min-h-16 items-center gap-3 rounded-(--pk-r-card) bg-(--pk-card) ps-5 pe-2 text-base text-(--pk-ink)";

// En aperçu, le header dit qu'on est en aperçu et ramène au compte (d'où
// l'on est venu) ; le bandeau de la page offre la même sortie.
const PREVIEW_BACK_LINK = { label: "Compte", to: "/account" };
const PREVIEW_EXIT_ACTIONS: ButtonProps[] = [
  {
    label: "Quitter l'aperçu",
    to: "/account",
    color: "neutral",
    variant: "solid",
    size: "md",
  },
];

// En-tête : le pseudo, et les gestes rares rangés dans le menu « ⋯ ».
const { set: setHeader } = useAppHeader();

function buildHeaderActions(): HeaderAction[] {
  if (!isSelfProfile.value || isPreviewingAsStranger.value) return [];
  return [
    {
      id: "account",
      icon: "i-lucide-settings",
      label: "Mon compte",
      ariaLabel: "Mon compte",
      onClick: () => void navigateTo("/account"),
    },
  ];
}

function buildMenuItems(displayName: string): HeaderMenuItem[] {
  if (isSelfProfile.value) return [];
  const menuItems: HeaderMenuItem[] = [
    {
      label: "Signaler",
      icon: "i-lucide-flag",
      onSelect: () => reportProfile(displayName),
    },
  ];
  // Sans la liste des relations, on ne sait pas ce qui peut être défait.
  if (friendshipBundle.value === null) return menuItems;
  if (friendshipStatus.value === "friends") {
    menuItems.push({
      label: "Retirer de mes amis",
      icon: "i-lucide-user-minus",
      isDestructive: true,
      onSelect: () => (isRemovalModalOpen.value = true),
    });
  }
  if (friendshipStatus.value !== "blocked") {
    menuItems.push({
      label: "Bloquer",
      icon: "i-lucide-ban",
      isDestructive: true,
      onSelect: () => (isBlockModalOpen.value = true),
    });
  }
  return menuItems;
}

watchEffect(() => {
  const displayName = profile.value?.displayName;
  const isMyFriend =
    !isSelfProfile.value && friendshipStatus.value === "friends";
  setHeader({
    title: displayName ?? "Profil",
    subtitle: isMyFriend ? "Vous êtes amis" : undefined,
    back: headerBackLink.value,
    actions: displayName === undefined ? [] : buildHeaderActions(),
    menuItems: displayName === undefined ? [] : buildMenuItems(displayName),
  });
});

useHead({
  title: computed(() =>
    profile.value
      ? `${profile.value.displayName} — Pétankup`
      : "Profil — Pétankup",
  ),
});
</script>

<template>
  <div>
    <!-- Introuvable en tête de chaîne : couvre l'id malformé (tranché sans
         requête, même avec un bundle ou une erreur périmés d'une visite
         précédente) ET le profil réellement absent après chargement.
         profileIsNotFound est false pendant un chargement en cours — pas
         d'« introuvable » fugace pendant la résolution d'identité. -->
    <div
      v-if="profileIsNotFound"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Profil introuvable
      </h2>
      <UButton
        to="/"
        variant="ghost"
        color="neutral"
        icon="i-lucide-arrow-left"
      >
        Retour à l'accueil
      </UButton>
    </div>

    <p
      v-else-if="isLoadingProfile"
      class="py-16 text-center text-sm text-(--pk-subtle)"
    >
      Chargement du profil…
    </p>

    <div
      v-else-if="lastLoadProfileBundleError || identityUnavailable"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Impossible de charger le profil
      </h2>
      <p class="text-sm text-(--pk-subtle)">
        Vérifiez votre connexion et réessayez.
      </p>
      <UButton
        color="primary"
        block
        size="xl"
        class="mt-2"
        @click="retryLoadProfile"
      >
        Réessayer
      </UButton>
    </div>

    <div v-else-if="profile" class="space-y-3">
      <!-- Aperçu extérieur (C6) : ce bundle a été composé par la base comme
           pour un tiers. Le bandeau dit qu'on est en aperçu et permet d'en
           sortir. -->
      <UAlert
        v-if="isPreviewingAsStranger"
        icon="i-lucide-eye"
        color="neutral"
        variant="soft"
        title="Aperçu extérieur"
        description="Ce que voit un joueur qui n'est pas votre ami."
        :actions="PREVIEW_EXIT_ACTIONS"
        :ui="{
          root: 'rounded-(--pk-r-panel) bg-(--pk-card) p-5',
          icon: 'size-6 text-(--pk-ink)',
          title: 'text-lg leading-tight font-semibold text-(--pk-ink)',
          description: 'text-base text-(--pk-subtle) opacity-100',
        }"
      />

      <!-- Relation avec ce joueur : rien tant qu'elle n'est pas connue, rien
           non plus entre amis (c'est dit sous le pseudo). -->
      <template v-if="!isSelfProfile && friendshipBundle !== null">
        <UButton
          v-if="friendshipStatus === 'none'"
          color="primary"
          block
          size="xl"
          :loading="isSubmittingFriendRequest"
          @click="requestFromProfile(profile.displayName)"
        >
          Demander en ami
        </UButton>

        <section
          v-else-if="friendshipStatus === 'request_received'"
          class="rounded-(--pk-r-panel) bg-(--pk-card) p-5"
        >
          <p class="text-lg leading-tight font-semibold text-(--pk-ink)">
            Ce joueur vous demande en ami
          </p>
          <div class="mt-3.5 grid grid-cols-2 gap-2.5">
            <UButton
              color="neutral"
              variant="outline"
              block
              size="lg"
              :loading="isActionPending(userId, 'refuse')"
              :disabled="isActionPending(userId)"
              class="bg-(--pk-page)"
              @click="refuseFromProfile"
            >
              Refuser
            </UButton>
            <UButton
              color="primary"
              block
              size="lg"
              :loading="isActionPending(userId, 'accept')"
              :disabled="isActionPending(userId)"
              @click="acceptFromProfile"
            >
              Accepter
            </UButton>
          </div>
        </section>

        <div
          v-else-if="friendshipStatus === 'request_sent'"
          :class="RELATION_LINE_CLASS"
        >
          <p class="flex-1 font-semibold">Demande envoyée</p>
          <UButton
            variant="ghost"
            color="neutral"
            :loading="isActionPending(userId, 'cancel')"
            @click="cancelFromProfile"
          >
            Annuler
          </UButton>
        </div>

        <div
          v-else-if="friendshipStatus === 'blocked'"
          :class="RELATION_LINE_CLASS"
        >
          <p class="flex-1 font-semibold">Vous avez bloqué ce joueur</p>
          <UButton
            variant="ghost"
            color="neutral"
            :loading="isActionPending(userId, 'unblock')"
            @click="unblockFromProfile"
          >
            Débloquer
          </UButton>
        </div>
      </template>

      <!-- Profil masqué (A2/C4) : la base n'a renvoyé que le pseudo. Une
           explication remplace stats et journal — page lisible, distincte
           de « Profil introuvable » (branche séparée : ce profil existe). Le
           mot « privé » est ici voulu par la spec ; la règle des entrées du
           journal (ne pas signaler un objet privé) concerne les objets, pas
           l'agrégat. -->
      <UAlert
        v-if="contentIsRestricted"
        icon="i-lucide-lock"
        color="neutral"
        variant="soft"
        title="Profil privé"
        description="Seuls ses amis voient ses statistiques et son journal."
        :ui="{
          root: 'rounded-(--pk-r-panel) bg-(--pk-card) p-5',
          icon: 'size-6 text-(--pk-ink)',
          title: 'text-lg leading-tight font-semibold text-(--pk-ink)',
          description: 'text-base text-(--pk-subtle) opacity-100',
        }"
      />

      <section
        v-else-if="hasPlayedNothing"
        class="flex items-center gap-2 rounded-(--pk-r-panel) bg-(--pk-card) py-3 ps-2 pe-5"
      >
        <img
          :src="matchImage"
          alt=""
          width="840"
          height="720"
          class="w-28 shrink-0"
        >
        <p class="text-base leading-snug text-(--pk-subtle)">
          Aucune partie pour l'instant. Les tournois terminés et les matchs
          libres s'afficheront ici.
        </p>
      </section>

      <template v-else>
        <ProfileStatsCards :stats="stats" :free-match-stats="freeMatchStats" />

        <section class="space-y-3 pt-4">
          <h2
            class="px-1.5 text-[23px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)"
          >
            Journal de bord
          </h2>
          <FiltrePilules
            v-model="journalFilter"
            :options="JOURNAL_FILTER_OPTIONS"
          />
          <!-- Une entrée est un lien SSI la base dit que le visiteur courant
               peut ouvrir ce tournoi ou ce match (viewerCanOpen, dérivé par
               le RPC via les helpers de visibilité — la base décide,
               l'interface obéit). Entrée non ouvrable : carte statique, sans
               aucun indicateur (signaler « privé » confirmerait l'existence
               d'un contenu inaccessible). Sur son propre profil, tout est
               ouvrable — aucune régression. -->
          <ul v-if="visibleEntries.length > 0" class="space-y-2.5">
            <li v-for="entry in visibleEntries" :key="entry.key">
              <!-- Pas d'aria-label : le nom accessible dérive du contenu de la
                   carte (rang, tournoi, date, bilan), comme les cartes-liens
                   de l'accueil. -->
              <template v-if="entry.kind === 'tournament'">
                <NuxtLink
                  v-if="entry.result.viewerCanOpen"
                  :to="`/tournaments/${entry.result.tournamentId}`"
                  class="block rounded-(--pk-r-card) transition-opacity hover:opacity-90 active:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  @click="
                  rememberJournalOrigin(
                    $event,
                    `/tournaments/${entry.result.tournamentId}`,
                  )
                "
                >
                  <ProfileJournalEntry
                    :result="entry.result"
                    :teammate-names="teammateNamesFor(entry.result)"
                    interactive
                  />
                </NuxtLink>
                <ProfileJournalEntry
                  v-else
                  :result="entry.result"
                  :teammate-names="teammateNamesFor(entry.result)"
                />
              </template>
              <template v-else>
                <NuxtLink
                  v-if="entry.freeMatch.viewerCanOpen"
                  :to="`/free-matches/${entry.freeMatch.matchId}`"
                  class="block rounded-(--pk-r-card) transition-opacity hover:opacity-90 active:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  @click="
                    rememberJournalOrigin(
                      $event,
                      `/free-matches/${entry.freeMatch.matchId}`,
                    )
                  "
                >
                  <ProfileFreeMatchEntry
                    :free-match="entry.freeMatch"
                    :teammate-names="playerNamesFor(entry.freeMatch.teammates)"
                    :opponent-names="playerNamesFor(entry.freeMatch.opponents)"
                    interactive
                  />
                </NuxtLink>
                <ProfileFreeMatchEntry
                  v-else
                  :free-match="entry.freeMatch"
                  :teammate-names="playerNamesFor(entry.freeMatch.teammates)"
                  :opponent-names="playerNamesFor(entry.freeMatch.opponents)"
                />
              </template>
            </li>
          </ul>
          <p v-else class="px-1.5 py-3 text-base text-(--pk-subtle)">
            {{ emptyFilterMessage }}
          </p>
        </section>
      </template>

      <FriendRemoveConfirmModal
        v-model:open="isRemovalModalOpen"
        :friend-display-name="profile.displayName"
        :is-submitting="isActionPending(userId, 'remove')"
        @confirmed="confirmRemovalFromProfile"
      />

      <PlayerBlockConfirmModal
        v-model:open="isBlockModalOpen"
        :player-display-name="profile.displayName"
        :is-submitting="isActionPending(userId, 'block')"
        @confirmed="confirmBlockFromProfile(profile.displayName)"
      />
    </div>
  </div>
</template>
