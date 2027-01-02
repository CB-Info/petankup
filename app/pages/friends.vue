<script setup lang="ts">
// Écran des amis : la recherche par pseudo exact (le SEUL point d'entrée d'une
// relation), puis les demandes reçues, les amis, les demandes envoyées et les
// joueurs bloqués. Une liste vide ne s'affiche pas, sauf celle des amis.
// Retirer un ami ou bloquer quelqu'un se fait depuis son profil.
//
// La recherche est une action du store PROFIL (findAccountByDisplayName,
// précédent FreeMatchPlayerInput) : le store friendship ne porte que les
// relations. Un pseudo introuvable est un cas NOMINAL (résultat vide),
// jamais une erreur. L'état vis-à-vis du compte trouvé est dérivé du
// bundle VIVANT (friendshipSearchOutcome) : il s'affiche AVANT tout appui
// et propose l'action adaptée (Accepter pour une demande reçue, rien pour
// soi-même) — les codes de refus de la base ne sont que des filets de
// course.
//
// Erreurs : jamais un code brut à l'écran — tout passe par
// useFriendshipFeedback ; les codes imputables à la saisie du pseudo
// (friendshipErrorField) s'affichent inline sous le champ.
import matchImage from "~/assets/illustrations/partie.webp";
import type { AccountMatch, FriendshipEntry } from "../types";
import {
  friendshipErrorField,
  friendshipErrorMessage,
} from "../utils/friendship-errors";
import { friendshipSearchOutcome } from "../utils/friendship";
import type { FriendshipSearchOutcome } from "../utils/friendship";

const friendshipStore = useFriendshipStore();
const { friendshipBundle, lastLoadFriendshipsError } =
  storeToRefs(friendshipStore);
const { isActionPending } = friendshipStore;
const profileStore = useProfileStore();
const identityStore = useIdentityStore();
const { currentUserId } = storeToRefs(identityStore);
const {
  decodeFriendshipErrorCode,
  showFriendshipError,
  showFriendshipEstablished,
  showRequestOutcome,
  showQuietConfirmation,
} = useFriendshipFeedback();

// Rafraîchissement (pas le lazy) à chaque entrée : c'est l'écran qu'on
// ouvre POUR les demandes — il doit voir celles arrivées en cours de
// session. Gaté sur l'identité (pattern account.vue).
watch(
  currentUserId,
  (userId) => {
    if (userId !== null) void friendshipStore.refreshFriendships();
  },
  { immediate: true },
);

const { set: setHeader } = useAppHeader();
setHeader({
  mode: "interne",
  title: "Amis",
  back: { label: "Mon compte", to: "/account" },
});

useHead({ title: "Amis — Pétankup" });

// --- Recherche (état local de page : le store friendship n'en porte pas) ---

const searchInput = ref("");
const searchResult = ref<AccountMatch | null>(null);
const hasSearched = ref(false);
const isSearching = ref(false);
const searchInlineError = ref<string | null>(null);

const canSearch = computed(() => searchInput.value.trim().length > 0);

// Ce qu'on est déjà l'un pour l'autre, dit avant tout appui.
const MENTION_BY_OUTCOME: Partial<Record<FriendshipSearchOutcome, string>> = {
  self: "C'est vous",
  friends: "Vous êtes amis",
  request_sent: "Demande envoyée",
  request_received: "Vous a envoyé une demande",
  blocked: "Vous avez bloqué ce joueur",
};

const searchOutcome = computed(() =>
  friendshipSearchOutcome(
    hasSearched.value,
    searchResult.value,
    searchResult.value === null
      ? "none"
      : friendshipStore.friendshipStatusOf(searchResult.value.userId),
  ),
);

async function onSearchSubmit() {
  const displayName = searchInput.value.trim();
  if (isSearching.value || displayName.length === 0) return;
  isSearching.value = true;
  searchInlineError.value = null;
  try {
    const account = await profileStore.findAccountByDisplayName(displayName);
    searchResult.value = account;
    hasSearched.value = true;
  } catch (error) {
    // find_account peut lever not_authenticated en Error nue : même
    // décodage que les actions, jamais de message brut.
    showFriendshipError(error, "request");
  } finally {
    isSearching.value = false;
  }
}

function clearSearch() {
  searchInput.value = "";
  searchResult.value = null;
  hasSearched.value = false;
  searchInlineError.value = null;
}

// Demande depuis la carte de résultat. L'issue est dite honnêtement :
// des demandes croisées rendent amis immédiatement (A7).
const isSubmittingSearchRequest = ref(false);

async function requestFromSearch(account: AccountMatch) {
  if (isSubmittingSearchRequest.value) return;
  isSubmittingSearchRequest.value = true;
  searchInlineError.value = null;
  try {
    const outcome = await friendshipStore.requestFriendship(account.displayName);
    showRequestOutcome(outcome);
    clearSearch();
  } catch (error) {
    const code = decodeFriendshipErrorCode(error);
    if (friendshipErrorField(code) === "displayName") {
      searchInlineError.value = friendshipErrorMessage(code);
      return;
    }
    showFriendshipError(error, "request");
  } finally {
    isSubmittingSearchRequest.value = false;
  }
}

// --- Actions sur les listes (throw du store → feedback traduit) ---

async function acceptRequest(entry: FriendshipEntry) {
  try {
    await friendshipStore.acceptFriendship(entry.userId);
    showFriendshipEstablished();
  } catch (error) {
    showFriendshipError(error, "accept");
  }
}

async function refuseRequest(entry: FriendshipEntry) {
  try {
    await friendshipStore.refuseFriendship(entry.userId);
    showQuietConfirmation();
  } catch (error) {
    showFriendshipError(error, "refuse");
  }
}

async function cancelSentRequest(entry: FriendshipEntry) {
  try {
    await friendshipStore.cancelFriendshipRequest(entry.userId);
    showQuietConfirmation();
  } catch (error) {
    showFriendshipError(error, "cancel");
  }
}

async function unblock(player: FriendshipEntry) {
  try {
    await friendshipStore.unblockPlayer(player.userId);
    showQuietConfirmation();
  } catch (error) {
    showFriendshipError(error, "unblock");
  }
}

// --- Navigation vers un profil : la flèche du profil ramènera ici ---

const { rememberOrigin } = useBackOrigin();

function rememberFriendsOrigin(event: MouseEvent, targetUserId: string): void {
  const opensOutsideThisTab =
    event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0;
  if (opensOutsideThisTab) return;
  rememberOrigin(`/profile/${targetUserId}`, "/friends");
}

function rememberResultOrigin(event: MouseEvent): void {
  const account = searchResult.value;
  if (account !== null) rememberFriendsOrigin(event, account.userId);
}

// --- Réessayer (règle : identité d'abord, sinon les listes) ---

const isRetrying = ref(false);

async function retryLoadFriendships() {
  if (isRetrying.value) return;
  isRetrying.value = true;
  try {
    if (currentUserId.value === null) {
      await identityStore.resolveForCurrentSession();
      return;
    }
    await friendshipStore.refreshFriendships();
  } finally {
    isRetrying.value = false;
  }
}

const PANEL_CLASS = "rounded-(--pk-r-panel) bg-(--pk-card) px-5 py-4";
const PANEL_TITLE_CLASS =
  "text-[23px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)";
const LIST_CLASS = "mt-1 divide-y divide-(--pk-page)";
</script>

<template>
  <div class="space-y-3">
    <!-- Chargement / erreur : uniquement tant qu'aucun bundle n'est en
         place — des listes chargées restent affichées pendant les
         rafraîchissements et les actions (pas de clignotement). -->
    <p
      v-if="friendshipBundle === null && lastLoadFriendshipsError === null"
      class="py-16 text-center text-sm text-(--pk-subtle)"
    >
      Chargement…
    </p>

    <div
      v-else-if="friendshipBundle === null"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Amis indisponibles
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
        @click="retryLoadFriendships"
      >
        Réessayer
      </UButton>
    </div>

    <template v-else>
      <section v-if="friendshipBundle.received.length > 0" :class="PANEL_CLASS">
        <h2 :class="PANEL_TITLE_CLASS">
          {{
            friendshipBundle.received.length > 1
              ? "Ils veulent devenir vos amis"
              : "Une demande d'ami"
          }}
        </h2>
        <ul :class="LIST_CLASS">
          <li
            v-for="request in friendshipBundle.received"
            :key="request.userId"
            class="pb-3 last:pb-1"
          >
            <LigneJoueur
              :user-id="request.userId"
              :display-name="request.displayName"
              @visit="(event) => rememberFriendsOrigin(event, request.userId)"
            />
            <div class="grid grid-cols-2 gap-2.5">
              <UButton
                color="neutral"
                variant="outline"
                block
                size="lg"
                :loading="isActionPending(request.userId, 'refuse')"
                :disabled="isActionPending(request.userId)"
                :aria-label="`Refuser la demande de ${request.displayName}`"
                class="bg-(--pk-page)"
                @click="refuseRequest(request)"
              >
                Refuser
              </UButton>
              <UButton
                color="primary"
                block
                size="lg"
                :loading="isActionPending(request.userId, 'accept')"
                :disabled="isActionPending(request.userId)"
                :aria-label="`Accepter la demande de ${request.displayName}`"
                @click="acceptRequest(request)"
              >
                Accepter
              </UButton>
            </div>
          </li>
        </ul>
      </section>

      <section :class="PANEL_CLASS">
        <h2 :class="PANEL_TITLE_CLASS">Ajouter un ami</h2>
        <form class="mt-3 mb-1" @submit.prevent="onSearchSubmit">
          <UFormField
            name="displayName"
            :error="searchInlineError ?? undefined"
          >
            <div class="flex gap-2">
              <UInput
                v-model="searchInput"
                variant="soft"
                placeholder="Son pseudo exact"
                aria-label="Son pseudo exact"
                autocomplete="off"
                class="min-w-0 flex-1"
              />
              <UButton
                type="submit"
                color="neutral"
                icon="i-lucide-search"
                aria-label="Rechercher"
                :loading="isSearching"
                :disabled="!canSearch"
                size="xl"
                square
                class="w-14 shrink-0 justify-center"
              />
            </div>
          </UFormField>

          <!-- Introuvable est un résultat comme un autre, pas une erreur. -->
          <p
            v-if="searchOutcome === 'not_found'"
            class="mt-3 text-[15px] text-(--pk-subtle)"
          >
            Aucun compte ne porte ce pseudo.
          </p>

          <div
            v-else-if="searchOutcome !== 'idle' && searchResult !== null"
            class="mt-2"
          >
            <LigneJoueur
              :user-id="searchResult.userId"
              :display-name="searchResult.displayName"
              :mention="MENTION_BY_OUTCOME[searchOutcome]"
              @visit="(event) => rememberResultOrigin(event)"
            >
              <UButton
                v-if="searchOutcome === 'request_sent'"
                variant="ghost"
                color="neutral"
                :loading="isActionPending(searchResult.userId, 'cancel')"
                class="shrink-0"
                @click="cancelSentRequest(searchResult)"
              >
                Annuler
              </UButton>
              <UButton
                v-else-if="searchOutcome === 'blocked'"
                variant="ghost"
                color="neutral"
                :loading="isActionPending(searchResult.userId, 'unblock')"
                class="shrink-0"
                @click="unblock(searchResult)"
              >
                Débloquer
              </UButton>
            </LigneJoueur>
            <UButton
              v-if="searchOutcome === 'none'"
              type="button"
              color="primary"
              block
              size="lg"
              :loading="isSubmittingSearchRequest"
              class="mt-1"
              @click="requestFromSearch(searchResult)"
            >
              Envoyer une demande
            </UButton>
            <UButton
              v-else-if="searchOutcome === 'request_received'"
              type="button"
              color="primary"
              block
              size="lg"
              :loading="isActionPending(searchResult.userId, 'accept')"
              class="mt-1"
              @click="acceptRequest(searchResult)"
            >
              Accepter
            </UButton>
          </div>
        </form>
      </section>

      <section v-if="friendshipBundle.friends.length > 0" :class="PANEL_CLASS">
        <h2 :class="PANEL_TITLE_CLASS">
          {{ friendshipBundle.friends.length }}
          {{ friendshipBundle.friends.length > 1 ? "amis" : "ami" }}
        </h2>
        <ul :class="LIST_CLASS">
          <li v-for="friend in friendshipBundle.friends" :key="friend.userId">
            <LigneJoueur
              :user-id="friend.userId"
              :display-name="friend.displayName"
              @visit="(event) => rememberFriendsOrigin(event, friend.userId)"
            >
              <UIcon
                name="i-lucide-chevron-right"
                class="size-5 shrink-0 text-(--pk-subtle)"
              />
            </LigneJoueur>
          </li>
        </ul>
      </section>
      <section
        v-else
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
          Pas encore d'ami. Vos amis voient votre profil, même privé.
        </p>
      </section>

      <section v-if="friendshipBundle.sent.length > 0" :class="PANEL_CLASS">
        <h2 :class="PANEL_TITLE_CLASS">Demandes envoyées</h2>
        <ul :class="LIST_CLASS">
          <li v-for="request in friendshipBundle.sent" :key="request.userId">
            <LigneJoueur
              :user-id="request.userId"
              :display-name="request.displayName"
              @visit="(event) => rememberFriendsOrigin(event, request.userId)"
            >
              <UButton
                variant="ghost"
                color="neutral"
                :loading="isActionPending(request.userId, 'cancel')"
                :aria-label="`Annuler la demande à ${request.displayName}`"
                class="shrink-0"
                @click="cancelSentRequest(request)"
              >
                Annuler
              </UButton>
            </LigneJoueur>
          </li>
        </ul>
      </section>

      <section v-if="friendshipBundle.blocked.length > 0" :class="PANEL_CLASS">
        <h2 :class="PANEL_TITLE_CLASS">Joueurs bloqués</h2>
        <ul :class="LIST_CLASS">
          <li v-for="player in friendshipBundle.blocked" :key="player.userId">
            <LigneJoueur
              :user-id="player.userId"
              :display-name="player.displayName"
              @visit="(event) => rememberFriendsOrigin(event, player.userId)"
            >
              <UButton
                variant="ghost"
                color="neutral"
                :loading="isActionPending(player.userId, 'unblock')"
                :aria-label="`Débloquer ${player.displayName}`"
                class="shrink-0"
                @click="unblock(player)"
              >
                Débloquer
              </UButton>
            </LigneJoueur>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
