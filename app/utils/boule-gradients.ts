import type { BouleTone } from '../components/BouleAvatar.vue'

// Palette propre de la boule (rendu matière), distincte des tokens sémantiques
// du socle : une boule est une texture, pas une couleur d'action. Chaque entrée
// est la liste de color-stops injectée dans `radial-gradient(circle at 34% 28%, …)`. Partagée par BouleAvatar
// et par l'image du podium.
export const BOULE_GRADIENTS: Record<BouleTone, string> = {
  steel: '#FFFFFF 0%, #C9CFD2 32%, #8B9499 64%, #3A4146 100%',
  gold: '#FBEFC0 0%, #E6C45C 30%, #C29A2E 64%, #806012 100%',
  silver: '#FBFAF6 0%, #D2CEC4 34%, #A6A199 66%, #66625A 100%',
  bronze: '#F0D4B8 0%, #C78A5C 34%, #9A5E34 66%, #5C3A22 100%',
}

export type GradientStop = { color: string; offset: number }

// Les mêmes couleurs, sous la forme qu'attend un dégradé de canvas.
export function listBouleGradientStops(tone: BouleTone): GradientStop[] {
  return BOULE_GRADIENTS[tone].split(', ').map((stop) => {
    const [color = '', position = '0%'] = stop.split(' ')
    return { color, offset: Number.parseFloat(position) / 100 }
  })
}
