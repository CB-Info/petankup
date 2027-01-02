<script setup lang="ts">
// Pattern d'erreurs : les actions du store throw ; on attrape ici et on
// affiche un toast via useErrorToast (voir composables/useErrorToast).
//
// Écran « célébration » : fond de nuit plein écran (--pk-night), le seul
// écran noir de l'application. Layout désactivé ; pas d'AppHeader, fait pour le
// fond clair.
import nightPodiumImage from "~/assets/illustrations/podium-nuit.webp";

definePageMeta({ layout: false });

const route = useRoute();
const tournamentStore = useTournamentStore();
const { currentTournament, teams, ranking } =
  storeToRefs(tournamentStore);
const { showError } = useErrorToast();

const session = useSupabaseSession();
const isVisitorWithoutAccount = computed(() => session.value === null);
const { goToLoginThenComeBack } = usePathAfterLogin();

const tournamentId = computed(() => route.params.tournamentId as string);

const isLoadingDetail = ref(true);

// Token local pour invalider un flip tardif de isLoadingDetail si une
// nouvelle requête a démarré entre-temps. Cf. la page détail pour le
// pattern complet.
let loadDetailRequestId = 0;

watch(
  tournamentId,
  async (id) => {
    // Id malformé : « Tournoi introuvable » immédiat, sans requête ni toast
    // — même garde que la page détail (cf. utils/uuid).
    if (!isUuid(id)) {
      isLoadingDetail.value = false;
      return;
    }
    // Court-circuit : si on arrive depuis la page détail du même
    // tournoi, le store a déjà currentTournament + teams + matches
    // pour cet id. Pas de reload, pas de flash "Chargement…".
    // Si l'id change vraiment, le test est faux et on enchaîne sur
    // le chemin normal (clear-at-start côté store + token).
    if (currentTournament.value?.id === id) {
      isLoadingDetail.value = false;
      return;
    }
    const requestId = ++loadDetailRequestId;
    isLoadingDetail.value = true;
    try {
      await tournamentStore.loadTournament(id);
    } catch (error) {
      if (requestId === loadDetailRequestId) showError(error);
    } finally {
      if (requestId === loadDetailRequestId) {
        isLoadingDetail.value = false;
      }
    }
  },
  { immediate: true },
);

const tournamentIsCompleted = computed(
  () => currentTournament.value?.status === "completed",
);

const profileStore = useProfileStore();
const { profileById } = storeToRefs(profileStore);

// Écrit les pseudos actuels, pas ceux enregistrés à la création de l'équipe.
watch(
  teams,
  (currentTeams) => {
    const playerUserIds = currentTeams
      .flatMap((team) => team.players)
      .map((player) => player.userId)
      .filter((userId) => userId !== null);
    void profileStore.loadProfilesByIds(playerUserIds);
  },
  { immediate: true },
);

const podium = computed(() =>
  currentTournament.value === null
    ? null
    : buildPodiumContent({
        tournament: currentTournament.value,
        teams: teams.value,
        ranking: ranking.value,
        profileById: profileById.value,
      }),
);

// Le podium se dévoile quand il s'affiche, y compris quand le tournoi se termine
// en direct pendant qu'on attend sur cette page.
const podiumIsVisible = computed(
  () =>
    !isLoadingDetail.value &&
    currentTournament.value?.id === tournamentId.value &&
    tournamentIsCompleted.value &&
    podium.value !== null,
);

const {
  isRevealing,
  canReplayReveal,
  confettiStartDelay,
  showWholePodium,
  replayReveal,
  revealWithRank,
} = usePodiumReveal(
  () => podiumIsVisible.value,
  () => 1 + (podium.value?.runnersUp.length ?? 0),
);

// Un long nom se resserre pour tenir en deux ou trois lignes.
const championsNameIsLong = computed(
  () => (podium.value?.champions.teamName.length ?? 0) > 20,
);

const shareModalOpen = ref(false);

const publicLink = computed(() =>
  currentTournament.value?.visibility === "public"
    ? buildTournamentShareLink(window.location.origin, tournamentId.value)
    : null,
);

const ROUND_BUTTON_CLASS =
  "flex size-12 shrink-0 items-center justify-center rounded-full bg-white/12 text-(--pk-on-night)";

useHead(() => ({
  title: currentTournament.value
    ? `Résultats — ${currentTournament.value.name}`
    : "Résultats — Pétankup",
}));
</script>

<template>
  <div
    class="min-h-screen bg-(--pk-night) text-(--pk-on-night)"
  >
    <div class="mx-auto max-w-md px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <p
        v-if="isLoadingDetail"
        class="py-16 text-center text-sm text-(--pk-on-night-subtle)"
      >
        Chargement du tournoi…
      </p>

      <!-- Garde finale : on n'affiche le contenu que si le tournoi en
           mémoire correspond à l'id de route. La forme inline (vs un
           computed booléen) permet à volar de narrower currentTournament
           à non-null dans les v-else suivants. -->
      <div
        v-else-if="!currentTournament || currentTournament.id !== tournamentId"
        class="flex flex-col items-center gap-3 py-16 text-center"
      >
        <h1 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-on-night)">
          {{
            isVisitorWithoutAccount
              ? "Ce tournoi est privé ou n'existe pas"
              : "Tournoi introuvable"
          }}
        </h1>
        <template v-if="isVisitorWithoutAccount">
          <p class="text-sm text-(--pk-on-night-subtle)">
            Si vous y êtes invité, connectez-vous pour l'ouvrir.
          </p>
          <UButton
            color="light"
            block
            size="lg"
            @click="goToLoginThenComeBack"
          >
            Se connecter
          </UButton>
        </template>
        <NuxtLink
          v-else
          to="/"
          class="inline-flex items-center gap-1.75 text-sm font-bold text-(--pk-on-night-subtle)"
        >
          <UIcon name="i-lucide-arrow-left" class="size-4.5" />
          Retour à l'accueil
        </NuxtLink>
      </div>

      <div
        v-else-if="!tournamentIsCompleted"
        class="flex flex-col items-center gap-3 py-16 text-center"
      >
        <h1 class="text-[22px] tracking-[-0.03em] font-bold text-(--pk-on-night)">
          Ce tournoi n'est pas encore terminé
        </h1>
        <p class="text-sm text-(--pk-on-night-subtle)">
          Les résultats seront disponibles une fois le tournoi terminé.
        </p>
        <NuxtLink
          :to="`/tournaments/${tournamentId}`"
          class="inline-flex items-center gap-1.75 text-sm font-bold text-(--pk-on-night-subtle)"
        >
          <UIcon name="i-lucide-arrow-left" class="size-4.5" />
          Retour au tournoi
        </NuxtLink>
      </div>

      <div v-else>
        <div class="relative z-10 flex items-center justify-between gap-3">
          <NuxtLink
            :to="`/tournaments/${tournamentId}?tab=classement`"
            aria-label="Retour au tournoi"
            :class="ROUND_BUTTON_CLASS"
          >
            <UIcon name="i-lucide-chevron-left" class="size-6" />
          </NuxtLink>
          <p class="min-w-0 truncate text-base font-semibold">
            {{ currentTournament.name }}
          </p>
          <button
            v-if="canReplayReveal && podium"
            type="button"
            aria-label="Revoir l'animation"
            :class="ROUND_BUTTON_CLASS"
            @click="replayReveal"
          >
            <UIcon name="i-lucide-rotate-ccw" class="size-5.5" />
          </button>
          <span v-else aria-hidden="true" class="size-12 shrink-0" />
        </div>

        <template v-if="podium">
          <!-- L'image a le même noir que la page : ses bords se fondent dedans. -->
          <div class="relative -mx-4 -mt-5.5 overflow-hidden">
            <img
              v-bind="revealWithRank(1, 'animate-podium-light')"
              :src="nightPodiumImage"
              alt=""
              width="1170"
              height="1050"
              class="block w-full sm:mask-x-from-85%"
            >
            <div
              aria-hidden="true"
              class="absolute inset-x-0 bottom-0 h-[30%] bg-linear-to-b from-transparent to-(--pk-night)"
            />
          </div>

          <div
            v-bind="revealWithRank(1, 'animate-podium-rise')"
            class="relative -mt-3 text-center"
          >
            <h1
              class="leading-[0.95] font-bold tracking-[-0.03em] text-balance wrap-anywhere"
              :class="
                championsNameIsLong ? 'text-[36px]' : 'text-[48px]'
              "
            >
              {{ podium.champions.teamName }}
            </h1>
            <p
              class="mt-2 text-[17px] text-balance text-(--pk-on-night-subtle) wrap-anywhere"
            >
              {{ podium.champions.victorySentence }}
            </p>
          </div>

          <ol
            v-if="podium.runnersUp.length > 0"
            :start="2"
            class="mt-4.5 rounded-(--pk-r-panel) bg-(--pk-night-card) px-5 py-2"
          >
            <li
              v-for="team in podium.runnersUp"
              :key="team.rank"
              v-bind="revealWithRank(team.rank, 'animate-podium-rise')"
              class="flex min-h-15.5 items-center gap-3.5 py-1.5"
            >
              <span
                class="w-5.5 shrink-0 text-[22px] font-bold tracking-[-0.03em] tabular-nums"
              >
                {{ team.rank }}
              </span>
              <span class="min-w-0 flex-1 wrap-anywhere">
                <span class="block text-lg leading-tight font-semibold">
                  {{ team.teamName }}
                </span>
                <span class="block text-[14.5px] text-(--pk-on-night-subtle)">
                  {{ team.playerNames }}
                </span>
              </span>
              <span
                class="shrink-0 text-[15px] text-(--pk-on-night-subtle) tabular-nums"
              >
                {{ team.winCount }}
              </span>
            </li>
          </ol>

          <UButton
            color="primary"
            block
            icon="i-lucide-share"
            size="xl"
            class="mt-3"
            @click="shareModalOpen = true"
          >
            Partager le podium
          </UButton>
        </template>

        <NuxtLink
          :to="`/tournaments/${tournamentId}?tab=matchs`"
          class="flex min-h-13.5 items-center justify-center text-[16.5px] font-semibold"
        >
          Voir tous les matchs
        </NuxtLink>

        <PodiumShareModal
          v-if="podium"
          v-model:open="shareModalOpen"
          :content="podium"
          :public-link="publicLink"
        />

        <template v-if="isRevealing">
          <ConfettisPodium :start-delay="confettiStartDelay" />
          <!-- Couvre l'écran : un appui n'importe où passe l'animation, sans
               toucher par erreur un bouton placé dessous. -->
          <button
            type="button"
            class="fixed inset-0 z-50 flex items-end justify-center pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-sm text-(--pk-on-night)"
            @click="showWholePodium"
          >
            <span class="rounded-full bg-(--pk-night-card) px-4 py-2">
              Toucher pour passer
            </span>
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
