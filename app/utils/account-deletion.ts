import type { Tournament } from "../types";

export type OrganizedTournaments = {
  // Brouillons et tournois en cours : supprimés avec le compte.
  deletedNames: string[];
  // Terminés : gardés sans organisateur, si un autre joueur y a son compte.
  completedNames: string[];
};

export const NO_ORGANIZED_TOURNAMENTS: OrganizedTournaments = {
  deletedNames: [],
  completedNames: [],
};

// Ce que deviennent les tournois d'un organisateur qui supprime son compte. La
// règle est appliquée par la base (trigger on_account_deleted) ; ceci ne sert
// qu'à l'annoncer.
export function sortOrganizedTournaments(
  tournaments: Tournament[],
  organizerId: string,
): OrganizedTournaments {
  const organizedTournaments = tournaments.filter(
    (tournament) => tournament.ownerId === organizerId,
  );
  const namesWhere = (isCompleted: boolean) =>
    organizedTournaments
      .filter((tournament) => (tournament.status === "completed") === isCompleted)
      .map((tournament) => tournament.name);

  return { deletedNames: namesWhere(false), completedNames: namesWhere(true) };
}

// Le pseudo est unique sans tenir compte de la casse ni des espaces de bord : la
// confirmation suit la même règle, un clavier de téléphone ajoute des capitales.
export function confirmsDisplayName(
  typedName: string,
  displayName: string,
): boolean {
  const normalize = (name: string) => name.trim().toLowerCase();
  return normalize(typedName) === normalize(displayName);
}
