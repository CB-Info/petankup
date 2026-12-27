import type { FinalPhaseErrorCode } from "../types";

// Traduction des refus de la base pendant la phase finale : du message brut
// PostgREST vers un code typé, puis du code vers la phrase affichée et vers la
// décision de recharger l'écran. Même moule que start-tournament-errors.

const KNOWN_FINAL_PHASE_ERROR_CODES: readonly Exclude<
  FinalPhaseErrorCode,
  "unknown"
>[] = [
  "not_authenticated",
  "not_owner",
  "wrong_tournament_format",
  "tournament_not_in_progress",
  "pool_matches_not_completed",
  "final_phase_already_started",
  "invalid_matches",
  "wrong_qualified_teams",
  "same_pool_pairing",
  "final_phase_not_started",
  "final_phase_has_scores",
  "match_pairing_locked",
  "next_match_has_score",
  "tournament_completed",
  "final_phase_not_completed",
  "matches_not_completed",
];

// Égalité stricte (après trim), et tout ce qui n'est pas une chaîne est
// `unknown` : une passerelle en panne peut répondre sans message.
export function parseFinalPhaseErrorCode(
  rawMessage: unknown,
): FinalPhaseErrorCode {
  if (typeof rawMessage !== "string") return "unknown";
  const normalizedMessage = rawMessage.trim();
  const matchedCode = KNOWN_FINAL_PHASE_ERROR_CODES.find(
    (code) => code === normalizedMessage,
  );
  return matchedCode ?? "unknown";
}

export function finalPhaseErrorMessage(code: FinalPhaseErrorCode): string {
  switch (code) {
    case "not_authenticated":
      return "Vous devez être connecté.";
    case "not_owner":
      return "Seul l'organisateur peut gérer la phase finale.";
    case "wrong_tournament_format":
      return "Ce tournoi n'a pas de phase finale.";
    case "tournament_not_in_progress":
      return "Ce tournoi n'est plus en cours.";
    case "pool_matches_not_completed":
      return "Il reste des matchs de poule à jouer.";
    case "final_phase_already_started":
      return "La phase finale est déjà lancée. Les scores de poule ne sont plus modifiables.";
    case "invalid_matches":
      return "Les matchs n'ont pas pu être enregistrés. Rechargez la page et réessayez.";
    case "wrong_qualified_teams":
    case "same_pool_pairing":
      return "Un score de poule a changé entre-temps. Vérifiez les affiches, puis relancez la phase finale.";
    case "final_phase_not_started":
      return "La phase finale a déjà été annulée.";
    case "final_phase_has_scores":
      return "Un match de phase finale a déjà un score : elle ne peut plus être annulée.";
    case "match_pairing_locked":
      return "Les équipes de ce match ne peuvent pas changer.";
    case "next_match_has_score":
      return "Le match suivant a déjà un score : effacez-le d'abord.";
    case "tournament_completed":
      return "Ce tournoi est terminé : ses scores ne sont plus modifiables.";
    case "final_phase_not_completed":
      return "Il manque le score de la finale ou de la petite finale.";
    case "matches_not_completed":
      return "Il manque le score d'au moins un match.";
    case "unknown":
      return "Une erreur est survenue. Réessayez.";
  }
}

// Vrai pour les refus qui disent que le tournoi a avancé ailleurs : la page le
// recharge alors en place. Faux pour un droit refusé, une session perdue, un
// lot mal formé ou une panne, où recharger ne montrerait rien de nouveau.
export function finalPhaseErrorMeansStaleScreen(
  code: FinalPhaseErrorCode,
): boolean {
  switch (code) {
    case "wrong_tournament_format":
    case "tournament_not_in_progress":
    case "pool_matches_not_completed":
    case "final_phase_already_started":
    case "wrong_qualified_teams":
    case "same_pool_pairing":
    case "final_phase_not_started":
    case "final_phase_has_scores":
    case "match_pairing_locked":
    case "next_match_has_score":
    case "tournament_completed":
    case "final_phase_not_completed":
    case "matches_not_completed":
      return true;
    case "not_authenticated":
    case "not_owner":
    case "invalid_matches":
    case "unknown":
      return false;
  }
}
