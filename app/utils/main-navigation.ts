// Onglets de la barre du bas. Elle n'est montrée que sur les deux pages
// d'onglet : partout ailleurs, l'en-tête porte une flèche de retour.

export type MainTab = "home" | "profile";

export type DisplayedPage = {
  path: string;
  /** Son propre profil, montré comme un inconnu le voit. */
  isProfilePreview: boolean;
};

export function profilePathOf(userId: string): string {
  return `/profile/${userId}`;
}

// null : la page affichée n'est pas un onglet. Le profil d'un autre joueur n'en
// est pas un, et un visiteur sans compte n'a pas d'onglets.
export function mainTabOf(
  page: DisplayedPage,
  currentUserId: string | null,
): MainTab | null {
  if (currentUserId === null) return null;
  const pathWithoutTrailingSlash = page.path.replace(/\/$/, "");
  if (pathWithoutTrailingSlash === "") return "home";
  const isOwnProfile = pathWithoutTrailingSlash === profilePathOf(currentUserId);
  return isOwnProfile && !page.isProfilePreview ? "profile" : null;
}
