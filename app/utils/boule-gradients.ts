import type { BouleTone } from '../components/BouleAvatar.vue'

// Palette propre de la boule (rendu matière), distincte des tokens sémantiques
// du socle : une boule est une texture, pas une couleur d'action. Chaque entrée
// est la liste de color-stops injectée dans `radial-gradient(circle at 34% 28%, …)`. Partagée par BouleAvatar
// et par l'image du podium.
export const BOULE_GRADIENTS: Record<BouleTone, string> = {
  horizon: '#D6E8ED 0%, #7FA9B5 32%, #3D6E7C 64%, #15303A 100%',
  sand: '#F7F1DE 0%, #DBC987 32%, #B49E55 64%, #6E6430 100%',
  gold: '#FBEFC0 0%, #E6C45C 30%, #C29A2E 64%, #806012 100%',
  silver: '#FBFAF6 0%, #D2CEC4 34%, #A6A199 66%, #66625A 100%',
  bronze: '#F0D4B8 0%, #C78A5C 34%, #9A5E34 66%, #5C3A22 100%',
  clay: '#E8B79A 0%, #C8632F 36%, #9C4A22 66%, #5E2D14 100%',
  dark: '#45616B 0%, #2B5060 36%, #1A3540 66%, #0C1E25 100%',
}

export type GradientStop = { color: string; offset: number }

// Les mêmes couleurs, sous la forme qu'attend un dégradé de canvas.
export function listBouleGradientStops(tone: BouleTone): GradientStop[] {
  return BOULE_GRADIENTS[tone].split(', ').map((stop) => {
    const [color = '', position = '0%'] = stop.split(' ')
    return { color, offset: Number.parseFloat(position) / 100 }
  })
}
