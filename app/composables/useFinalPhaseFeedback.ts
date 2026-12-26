import { FinalPhaseError } from "../types";
import { finalPhaseErrorMessage } from "../utils/final-phase-errors";

// Retour utilisateur d'un refus de la base pendant la phase finale.
//
// RÈGLE : une FinalPhaseError ne passe JAMAIS par showError, son message brut
// est un code. Recharger ou non l'écran reste la décision de la page
// (finalPhaseErrorMeansStaleScreen).
export function useFinalPhaseFeedback() {
  const toast = useToast();

  // true si l'erreur était un refus de la phase finale, annoncé ici ; false
  // sinon, et l'appelant la traite autrement.
  function announceFinalPhaseRefusal(error: unknown): error is FinalPhaseError {
    if (!(error instanceof FinalPhaseError)) return false;
    const isUnexpectedFailure = error.code === "unknown";
    toast.add({
      title: finalPhaseErrorMessage(error.code),
      color: isUnexpectedFailure ? "error" : "warning",
      icon: isUnexpectedFailure ? "i-lucide-alert-triangle" : "i-lucide-info",
    });
    return true;
  }

  return { announceFinalPhaseRefusal };
}
