import { describe, expect, it } from 'vitest'
import {
  buildConfettiPieces,
  schedulePodiumReveal,
} from '../../app/utils/podium-reveal'

describe('schedulePodiumReveal', () => {
  it('dévoile la 3e place, puis la 2e, puis les champions', () => {
    const { delayByRank } = schedulePodiumReveal(3)
    expect(delayByRank[3]).toBeLessThan(delayByRank[2]!)
    expect(delayByRank[2]).toBeLessThan(delayByRank[1]!)
  })

  it('fait attendre les champions plus longtemps que la 2e place', () => {
    const { delayByRank } = schedulePodiumReveal(3)
    const waitForSecond = delayByRank[2]! - delayByRank[3]!
    const waitForChampions = delayByRank[1]! - delayByRank[2]!
    expect(waitForChampions).toBeGreaterThan(waitForSecond)
  })

  it('commence par la 2e place quand il n\'y a que deux équipes', () => {
    const { delayByRank } = schedulePodiumReveal(2)
    expect(delayByRank[3]).toBeUndefined()
    expect(delayByRank[2]).toBe(schedulePodiumReveal(3).delayByRank[3])
  })

  it('montre une équipe seule sans pause', () => {
    expect(schedulePodiumReveal(1).delayByRank).toEqual({ 1: 300 })
  })

  it('dure moins de cinq secondes', () => {
    expect(schedulePodiumReveal(3).totalDuration).toBeLessThan(5000)
  })
})

describe('buildConfettiPieces', () => {
  const pieces = buildConfettiPieces(36)

  it('donne le même résultat à chaque appel', () => {
    expect(buildConfettiPieces(36)).toEqual(pieces)
  })

  it('place chaque confetti dans la largeur de l\'écran, à un endroit différent', () => {
    const positions = pieces.map(piece => piece.leftPercent)
    expect(Math.min(...positions)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...positions)).toBeLessThan(100)
    expect(new Set(positions).size).toBe(pieces.length)
  })

  it('finit de tomber avant la fin du dévoilement', () => {
    const { delayByRank, totalDuration } = schedulePodiumReveal(3)
    const lastLanding = Math.max(
      ...pieces.map(piece => delayByRank[1]! + piece.delay + piece.duration),
    )
    expect(lastLanding).toBeLessThanOrEqual(totalDuration)
  })
})
