export function formatWinCount(winCount: number): string {
  return winCount > 1 ? `${winCount} victoires` : `${winCount} victoire`
}

// « +10 », « −2 » (vrai signe moins, de la largeur du plus), « 0 ».
export function formatPointDifference(pointDifference: number): string {
  if (pointDifference > 0) return `+${pointDifference}`
  if (pointDifference < 0) return `−${Math.abs(pointDifference)}`
  return '0'
}
