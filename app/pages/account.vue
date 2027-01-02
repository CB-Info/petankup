<script setup lang="ts">
// Écran "Mon compte" : affichage et édition du pseudo (display_name).
//
// Pattern d'erreurs : updateMyProfile (store) throw ; on attrape ici et
// on affiche un toast via useErrorToast. En succès, un toast de
// confirmation (couleur success, cohérente avec le badge "Terminé").
//
// Chargement du profil : demandé par la page, gaté sur l'identité (store
// identity, résolu au boot par le plugin). Appeler loadCurrentProfile()
// avant que l'identité soit connue serait un no-op silencieux (sa garde) et
// la page resterait sur "Chargement…" : le watcher ci-dessous ne l'appelle
// qu'une fois l'identité résolue. L'action est idempotente et déduplique en
// vol : venir de l'accueil (profil déjà chargé) ne coûte aucune requête.
// « Chargement… » tant que ni le profil ni l'échec d'identité n'ont tranché ;
// identité indisponible → même branche « Profil indisponible » + Réessayer.
//
// Conflit d'unicité du pseudo : updateMyProfile peut throw une
// ProfileError('display_name_taken') (mappée depuis le 23505 Postgres par
// le repo). On l'affiche inline sous le champ, pas en toast, pour laisser
// l'utilisateur corriger sans recharger. Même pattern que les codes
// d'erreur typés des invitations (InviteMemberError).
//
// Header (mode interne) déclaré via useAppHeader, rendu une fois par le
// layout. La déconnexion vit ici (bouton « Se déconnecter ») : le layout n'a
// plus de header legacy ni d'icône logout, donc /account en est l'unique point.
import { ProfileError, type ProfileVisibility } from "../types";

const profileStore = useProfileStore();
const { currentProfile, currentProfileVisibility, hasFetchedCurrentProfile } =
  storeToRefs(profileStore);
const identityStore = useIdentityStore();
const { currentUserId, identityUnavailable } = storeToRefs(identityStore);
const { showError } = useErrorToast();
const { announceWriteRefusal } = useWriteRefusedFeedback();
const toast = useToast();
const client = useSupabaseClient();

const friendshipStore = useFriendshipStore();
const { receivedRequestCount } = storeToRefs(friendshipStore);

// Chargement gaté sur l'identité (cf. commentaire d'en-tête). Les listes
// d'amis sont RAFRAÎCHIES (pas le lazy) pour que le compteur de demandes
// reçues reflète la session en cours ; leur échec reste silencieux — un
// compteur absent ne bloque pas la page de compte.
watch(
  currentUserId,
  (userId) => {
    if (userId !== null) {
      void profileStore.loadCurrentProfile();
      void friendshipStore.refreshFriendships();
    }
  },
  { immediate: true },
);

// Retour vers MON profil public (sens de navigation inversé : on arrive
// ici depuis le profil). Fallback accueil si l'identité n'est pas résolue.
const profileBackTo = computed(() =>
  currentUserId.value ? `/profile/${currentUserId.value}` : "/",
);

// Config header. watchEffect pour suivre profileBackTo (résolu après hydratation).
const { set: setHeader } = useAppHeader();
watchEffect(() => {
  setHeader({
    mode: "interne",
    title: "Mon compte",
    back: { label: "Profil", to: profileBackTo.value },
  });
});

const state = reactive({ displayName: "" });

// Le profil peut arriver après le mount (chargement async piloté par le
// store). On (re)synchronise l'input dès qu'il est disponible ou mis à
// jour — couvre aussi la resynchro après un updateMyProfile réussi.
watch(
  currentProfile,
  (profile) => {
    if (profile) state.displayName = profile.displayName;
  },
  { immediate: true },
);

// UForm valide sur la valeur trimmée (cf. profileSchema.trim()), donc on
// lui passe un état trimmé tout en bindant l'input sur l'état brut.
const trimmedFormState = computed(() => ({
  displayName: state.displayName.trim(),
}));

const isSubmitting = ref(false);

// Erreur serveur affichée inline sous le champ (conflit d'unicité). Reset
// à chaque soumission pour ne pas garder une erreur déjà corrigée.
const displayNameError = ref<string | null>(null);

// Le bouton n'apparaît qu'une fois le pseudo modifié.
const displayNameIsModified = computed(
  () => state.displayName.trim() !== currentProfile.value?.displayName,
);

// Rien à enregistrer si le pseudo est vide après trim, ou identique au
// pseudo courant — on désactive le submit dans ces cas.
const canSubmit = computed(() => {
  const trimmed = state.displayName.trim();
  return trimmed.length > 0 && displayNameIsModified.value;
});

async function onSubmit() {
  if (isSubmitting.value || !canSubmit.value) return;
  isSubmitting.value = true;
  displayNameError.value = null;
  try {
    await profileStore.updateMyProfile(state.displayName.trim());
    toast.add({
      title: "Pseudo mis à jour",
      color: "success",
      icon: "i-lucide-check",
    });
  } catch (error) {
    if (error instanceof ProfileError) {
      displayNameError.value = profileErrorMessage(error.code);
      return;
    }
    showError(error);
  } finally {
    isSubmitting.value = false;
  }
}

// --- Confidentialité du profil (A4, C1/C5) ---
// Deux cartes (le sélecteur des tournois et matchs libres), une modale qui
// explique avant de confirmer, un toast qui nomme le nouvel état. Les
// cartes ne sont liées qu'à SENS UNIQUE (:model-value + @update, pas de
// v-model) : la carte active ne bouge qu'une fois la bascule persistée —
// Annuler ne produit aucun aller-retour visuel. Deux invariants tiennent
// cette garantie :
//  1. la section n'est rendue (v-if INLINE, jamais v-show, jamais de
//     `?? undefined`) que réglage connu : reka-ui fige son mode
//     contrôlé/passif au montage sur `modelValue === undefined` — monté
//     sans valeur, le groupe deviendrait autonome pour toute sa vie et la
//     carte bougerait sur Annuler ;
//  2. le sélecteur émet aussi au tap sur la carte DÉJÀ active : le handler
//     ignore ce cas (règle pure visibilityChangeToConfirm, testée) — sans
//     ce garde, retaper « Public » ouvrirait « Rendre mon profil privé ? »,
//     le seul geste de l'écran qui ne doit jamais partir par accident.

// La cible de la bascule en attente de confirmation — la carte tapée. Null
// tant qu'aucune carte n'a été tapée : la modale n'est pas montée avant.
const pendingVisibility = ref<ProfileVisibility | null>(null);
const isVisibilityModalOpen = ref(false);
const isSubmittingVisibility = ref(false);

// Payload `string | undefined` : le modèle de CarteSelection est un string
// non requis. La règle pure décide s'il y a une bascule à confirmer
// (recadrage du type + filtre de la carte déjà active — invariant 2).
function openVisibilityChangeConfirmation(tappedValue: string | undefined) {
  const targetVisibility = visibilityChangeToConfirm(
    tappedValue,
    currentProfileVisibility.value,
  );
  if (targetVisibility === null) return;
  pendingVisibility.value = targetVisibility;
  isVisibilityModalOpen.value = true;
}

async function confirmVisibilityChange() {
  const targetVisibility = pendingVisibility.value;
  if (targetVisibility === null || isSubmittingVisibility.value) return;
  isSubmittingVisibility.value = true;
  try {
    await profileStore.updateMyProfileVisibility(targetVisibility);
    isVisibilityModalOpen.value = false;
    // Une bascule de réglage NOMME le nouvel état dans les deux sens (choix
    // assumé) : la doctrine des actions d'amitié — ce qui disparaît
    // confirme, ce qui apparaît nomme — ne s'applique pas à un réglage, qui
    // n'est ni une création ni une suppression.
    toast.add({
      title:
        targetVisibility === "private"
          ? "Votre profil est maintenant privé."
          : "Votre profil est maintenant public.",
      color: "success",
      icon: "i-lucide-check",
    });
  } catch (error) {
    if (announceWriteRefusal(error)) {
      // Refus (identité changée, compte disparu) : la carte active n'a pas
      // bougé. Pas de rechargement en place possible pour son propre
      // profil (loadCurrentProfile ne recharge pas ce qu'il tient déjà) :
      // on ferme la modale et on s'en tient à l'annonce.
      isVisibilityModalOpen.value = false;
    } else {
      // La modale reste ouverte, la carte active n'a pas bougé : l'état à
      // l'écran est toujours celui de la base.
      showError(error);
    }
  } finally {
    isSubmittingVisibility.value = false;
  }
}

// Aperçu extérieur (C6) : son profil, composé par la base comme pour un
// tiers. Depuis le réglage, là où il prend son sens.
const previewAsStrangerTo = computed(() =>
  currentUserId.value
    ? `/profile/${currentUserId.value}?preview=stranger`
    : "/",
);

// Déconnexion : logique reprise telle quelle de l'ancien bandeau de
// layout (signOut → /login, erreur en toast).
async function onLogout() {
  try {
    const { error } = await client.auth.signOut();
    if (error) throw new Error(error.message);
    await navigateTo("/login");
  } catch (error) {
    showError(error);
  }
}

// --- Suppression du compte ---

const tournamentStore = useTournamentStore();
const isDeleteModalOpen = ref(false);
const isPreparingDeletion = ref(false);
const isDeletingAccount = ref(false);
const organizedTournaments = ref(NO_ORGANIZED_TOURNAMENTS);

// La fenêtre nomme les tournois qui vont disparaître : la liste est relue, et
// sans elle la fenêtre ne s'ouvre pas.
async function openAccountDeletion() {
  const userId = currentUserId.value;
  if (userId === null || isPreparingDeletion.value) return;
  isPreparingDeletion.value = true;
  try {
    await tournamentStore.loadTournaments();
    organizedTournaments.value = sortOrganizedTournaments(
      tournamentStore.tournaments,
      userId,
    );
    isDeleteModalOpen.value = true;
  } catch (error) {
    showError(error);
  } finally {
    isPreparingDeletion.value = false;
  }
}

async function confirmAccountDeletion() {
  if (isDeletingAccount.value) return;
  isDeletingAccount.value = true;
  try {
    await profileStore.deleteMyAccount();
  } catch (error) {
    showError(error);
    isDeletingAccount.value = false;
    return;
  }

  // Le compte n'existe plus, mais son jeton reste valide un moment. `local`
  // retire la session de cet appareil avant tout appel réseau ; l'erreur
  // éventuelle du serveur ne concerne qu'une session déjà effacée.
  await client.auth.signOut({ scope: "local" });
  isDeleteModalOpen.value = false;
  toast.add({
    title: "Votre compte est supprimé.",
    color: "success",
    icon: "i-lucide-check",
  });
  await navigateTo("/login");
}

const isRetrying = ref(false);

async function retryLoadProfile() {
  if (isRetrying.value) return;
  isRetrying.value = true;
  try {
    // Identité indisponible : relancer seulement la résolution — si elle
    // aboutit, le watcher charge. Sinon c'est le profil qui a échoué.
    if (currentUserId.value === null) {
      await identityStore.resolveForCurrentSession();
      return;
    }
    await profileStore.loadCurrentProfile();
  } finally {
    isRetrying.value = false;
  }
}

useHead({ title: "Mon compte — Pétankup" });

const PANEL_CLASS = "rounded-(--pk-r-panel) bg-(--pk-card) p-5";
const PANEL_TITLE_CLASS =
  "text-[23px] leading-tight font-bold tracking-[-0.03em] text-(--pk-ink)";
</script>

<template>
  <div>
    <p
      v-if="!hasFetchedCurrentProfile && !identityUnavailable"
      class="py-16 text-center text-sm text-(--pk-subtle)"
    >
      Chargement…
    </p>

    <div
      v-else-if="currentProfile === null"
      class="flex flex-col items-center gap-3 py-16 text-center"
    >
      <h2 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-ink)">
        Profil indisponible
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
        @click="retryLoadProfile"
      >
        Réessayer
      </UButton>
    </div>

    <div v-else class="space-y-3">
      <UForm
        :schema="profileSchema"
        :state="trimmedFormState"
        :class="PANEL_CLASS"
        @submit="onSubmit"
      >
        <h2 :class="PANEL_TITLE_CLASS">Mon pseudo</h2>
        <p class="mt-1 text-base text-(--pk-subtle)">
          C'est le nom que voient les autres joueurs.
        </p>
        <UFormField
          name="displayName"
          :error="displayNameError ?? undefined"
          class="mt-3.5"
        >
          <UInput
            v-model="state.displayName"
            variant="soft"
            placeholder="Votre pseudo"
            aria-label="Mon pseudo"
            autocomplete="off"
            class="w-full"
          />
        </UFormField>

        <UButton
          v-if="displayNameIsModified || isSubmitting"
          type="submit"
          color="primary"
          block
          :loading="isSubmitting"
          :disabled="!canSubmit"
          size="lg"
          class="mt-2.5"
        >
          Enregistrer
        </UButton>
      </UForm>

      <NuxtLink
        to="/friends"
        class="flex min-h-18 items-center gap-3 rounded-(--pk-r-card) bg-(--pk-card) ps-5 pe-4 text-(--pk-ink)"
      >
        <span class="min-w-0 flex-1 text-lg font-semibold">Mes amis</span>
        <!-- Demandes reçues sans réponse. -->
        <span
          v-if="receivedRequestCount > 0"
          class="rounded-full bg-primary-500 px-3 py-1 text-[15px] font-semibold text-primary-950"
        >
          {{ receivedRequestCount }}
          {{ receivedRequestCount > 1 ? "demandes" : "demande" }}
        </span>
        <UIcon
          name="i-lucide-chevron-right"
          class="size-5 shrink-0 text-(--pk-subtle)"
        />
      </NuxtLink>

      <!-- Hors du formulaire du pseudo : la bascule n'en dépend pas. v-if INLINE
           sur l'élément qui enveloppe CarteSelection (invariant 1, cf. script). -->
      <section v-if="currentProfileVisibility !== null" class="pt-4">
        <h2 class="px-1.5" :class="PANEL_TITLE_CLASS">Qui voit mon profil</h2>
        <CarteSelection
          :model-value="currentProfileVisibility"
          :options="PROFILE_VISIBILITY_OPTIONS"
          :columns="2"
          name="profileVisibility"
          class="mt-3"
          @update:model-value="openVisibilityChangeConfirmation"
        />
        <p class="mt-3 px-1.5 text-[15px] text-(--pk-subtle)">
          Votre pseudo reste toujours visible.
        </p>
        <UButton
          :to="previewAsStrangerTo"
          variant="ghost"
          color="neutral"
          trailing-icon="i-lucide-chevron-right"
          class="px-1.5"
        >
          Voir ce que voit un non-ami
        </UButton>
      </section>

      <ProfileVisibilityToggleModal
        v-if="pendingVisibility !== null"
        v-model:open="isVisibilityModalOpen"
        :target-visibility="pendingVisibility"
        :is-submitting="isSubmittingVisibility"
        @confirmed="confirmVisibilityChange"
      />

      <div class="space-y-1 pt-4">
        <UButton
          color="neutral"
          variant="outline"
          block
          size="xl"
          @click="onLogout"
        >
          Se déconnecter
        </UButton>

        <UButton
          color="error"
          variant="ghost"
          block
          size="lg"
          :loading="isPreparingDeletion"
          @click="openAccountDeletion"
        >
          Supprimer mon compte
        </UButton>

        <LiensLegaux />
      </div>

      <AccountDeleteModal
        v-model:open="isDeleteModalOpen"
        :display-name="currentProfile.displayName"
        :organized-tournaments="organizedTournaments"
        :is-submitting="isDeletingAccount"
        @confirmed="confirmAccountDeletion"
      />
    </div>
  </div>
</template>
