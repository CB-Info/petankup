import type { DisplayedTournament } from "../types";

const PODIUM_TOAST_ID = "podium-is-ready";

// Prévient ceux qui suivent un tournoi en direct qu'il vient de se terminer.
// L'annonce reste jusqu'à ce qu'on y réponde : l'écran ne change pas tout seul.
export function usePodiumAnnouncement(
  tournament: () => DisplayedTournament | null,
  currentUserIsCompletingIt: () => boolean,
) {
  const toast = useToast();
  let isAnnounced = false;

  function announcePodium(tournamentId: string) {
    isAnnounced = true;
    toast.add({
      id: PODIUM_TOAST_ID,
      title: "Le podium est là",
      description: "Le tournoi vient de se terminer.",
      color: "secondary",
      icon: "i-lucide-trophy",
      duration: Infinity,
      progress: false,
      actions: [
        {
          label: "Voir le podium",
          color: "primary",
          size: "lg",
          block: true,
          to: `/tournaments/${tournamentId}/results`,
        },
      ],
    });
  }

  // `toast.remove` agit aussi 200 ms plus tard : sans annonce affichée, il
  // effacerait celle qui arriverait entre-temps.
  function withdrawAnnouncement() {
    if (!isAnnounced) return;
    isAnnounced = false;
    toast.remove(PODIUM_TOAST_ID);
  }

  // Un chargement vide d'abord le tournoi affiché : ouvrir un tournoi déjà
  // terminé n'est donc pas une fin de tournoi. `sync` : l'organisateur qui
  // termine est reconnu au moment même du changement.
  watch(
    () => ({ id: tournament()?.id, status: tournament()?.status }),
    (current, previous) => {
      const isSameTournament =
        current.id !== undefined && current.id === previous.id;
      const hasJustEnded =
        isSameTournament &&
        previous.status === "in_progress" &&
        current.status === "completed";
      if (hasJustEnded && !currentUserIsCompletingIt()) {
        announcePodium(current.id!);
      } else if (current.status !== "completed") {
        withdrawAnnouncement();
      }
    },
    { flush: "sync" },
  );

  onUnmounted(withdrawAnnouncement);
}
