import { finalPhaseErrorMeansStaleScreen } from "../utils/final-phase-errors";

// Lancer et annuler la phase finale depuis la page du tournoi : indicateurs
// de chargement, annonce d'un refus, rechargement si l'écran est périmé.
export function useFinalPhaseActions(reloadTournament: () => Promise<void>) {
  const tournamentStore = useTournamentStore();
  const { showError } = useErrorToast();
  const { announceFinalPhaseRefusal } = useFinalPhaseFeedback();

  const isLaunchingFinalPhase = ref(false);
  const isCancellingFinalPhase = ref(false);

  // true si l'erreur était un refus de la phase finale, entièrement traité.
  async function handleFinalPhaseRefusal(error: unknown): Promise<boolean> {
    if (!announceFinalPhaseRefusal(error)) return false;
    if (finalPhaseErrorMeansStaleScreen(error.code)) await reloadTournament();
    return true;
  }

  async function runAction(
    isRunning: Ref<boolean>,
    action: () => Promise<void>,
  ): Promise<void> {
    if (isRunning.value) return;
    isRunning.value = true;
    try {
      await action();
    } catch (error) {
      if (!(await handleFinalPhaseRefusal(error))) showError(error);
    } finally {
      isRunning.value = false;
    }
  }

  async function launchFinalPhase(): Promise<void> {
    await runAction(isLaunchingFinalPhase, tournamentStore.startFinalPhase);
  }

  async function cancelFinalPhase(): Promise<void> {
    await runAction(isCancellingFinalPhase, tournamentStore.cancelFinalPhase);
  }

  return {
    isLaunchingFinalPhase,
    isCancellingFinalPhase,
    launchFinalPhase,
    cancelFinalPhase,
    handleFinalPhaseRefusal,
  };
}
