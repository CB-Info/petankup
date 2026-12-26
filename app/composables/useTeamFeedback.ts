import { TeamError } from "../types";
import { teamErrorMessage } from "../utils/team-errors";

// Retour utilisateur d'un refus de création ou de modification d'équipe,
// pour le formulaire d'équipe.
//
// RÈGLE : une TeamError ne passe JAMAIS par showError — son message brut est
// un code (« not_owner »). Code connu → toast d'avertissement traduit ; code
// inconnu (réseau, panne) → toast d'erreur au message générique. Recharger
// ou non l'écran reste la décision de l'appelant (teamErrorMeansStaleScreen).
export function useTeamFeedback() {
  const toast = useToast();

  // true si l'erreur était un refus d'équipe — annoncé ici ; false sinon —
  // l'appelant passe par showError (erreur étrangère au domaine).
  function announceTeamRefusal(error: unknown): error is TeamError {
    if (!(error instanceof TeamError)) return false;
    const isUnexpectedFailure = error.code === "unknown";
    toast.add({
      title: teamErrorMessage(error.code),
      color: isUnexpectedFailure ? "error" : "warning",
      icon: isUnexpectedFailure ? "i-lucide-alert-triangle" : "i-lucide-info",
    });
    return true;
  }

  return { announceTeamRefusal };
}
