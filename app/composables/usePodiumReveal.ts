import { schedulePodiumReveal } from "../utils/podium-reveal";

// Joue le dévoilement du podium dès qu'il devient visible : à l'ouverture de la
// page, ou quand le tournoi se termine sous les yeux de celui qui attend.
// Hors dévoilement, aucune animation n'est posée : le podium est affiché tel quel.
export function usePodiumReveal(
  podiumIsVisible: () => boolean,
  podiumTeamCount: () => number,
) {
  const isRevealing = ref(false);
  const reveal = computed(() => schedulePodiumReveal(podiumTeamCount()));
  const confettiStartDelay = computed(() => reveal.value.delayByRank[1] ?? 0);
  let endOfRevealTimer: ReturnType<typeof setTimeout> | undefined;

  const userPrefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  function showWholePodium() {
    clearTimeout(endOfRevealTimer);
    isRevealing.value = false;
  }

  function playReveal() {
    if (userPrefersReducedMotion) return;
    clearTimeout(endOfRevealTimer);
    isRevealing.value = true;
    endOfRevealTimer = setTimeout(
      showWholePodium,
      reveal.value.totalDuration,
    );
  }

  function replayReveal() {
    window.scrollTo({ top: 0 });
    playReveal();
  }

  // À poser sur l'élément qui apparaît avec l'équipe de ce rang.
  function revealWithRank(rank: number, animationClass: string) {
    if (!isRevealing.value) return {};
    return {
      class: animationClass,
      style: { animationDelay: `${reveal.value.delayByRank[rank] ?? 0}ms` },
    };
  }

  watch(
    podiumIsVisible,
    (isVisible) => {
      if (isVisible) playReveal();
      else showWholePodium();
    },
    { immediate: true },
  );

  onUnmounted(showWholePodium);

  return {
    isRevealing,
    canReplayReveal: !userPrefersReducedMotion,
    confettiStartDelay,
    showWholePodium,
    replayReveal,
    revealWithRank,
  };
}
