import type { ProfileVisibility } from '../types'

// Les deux cartes du réglage, à la première connexion et sur la page de compte.
// La copie nomme le CONTENU, pas la page : la page reste ouverte à tous (le
// pseudo est toujours visible), ce sont les statistiques et le journal qui se
// protègent.
export const PROFILE_VISIBILITY_OPTIONS = [
  {
    value: 'public',
    label: 'Public',
    description: 'Statistiques et journal visibles par tous',
    icon: 'i-lucide-globe',
  },
  {
    value: 'private',
    label: 'Privé',
    description: 'Statistiques et journal réservés à vos amis',
    icon: 'i-lucide-lock',
  },
]

// Garde-type unique du réglage de confidentialité. Sert là où une valeur
// arrive non typée : le payload `string | undefined` du sélecteur en cartes
// (CarteSelection expose un modèle string), un paramètre de route, etc.
export function isProfileVisibility(value: unknown): value is ProfileVisibility {
  return value === 'private' || value === 'public'
}

// La bascule à confirmer quand une carte du réglage est tapée, ou null s'il
// n'y a rien à confirmer : payload qui n'est pas un réglage, ou carte DÉJÀ
// active — le sélecteur émet aussi dans ce cas, et sans ce filtre retaper
// « Public » ouvrirait « Rendre mon profil privé ? », le seul geste de
// l'écran qui ne doit jamais partir par accident. `currentVisibility` null
// (réglage pas encore connu) : rien à confirmer non plus.
export function visibilityChangeToConfirm(
  tappedValue: unknown,
  currentVisibility: ProfileVisibility | null,
): ProfileVisibility | null {
  if (!isProfileVisibility(tappedValue)) return null
  if (currentVisibility === null) return null
  if (tappedValue === currentVisibility) return null
  return tappedValue
}
