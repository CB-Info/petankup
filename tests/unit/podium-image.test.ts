import { describe, expect, it } from 'vitest'
import { fitTextOnOneLine } from '../../app/utils/podium-image'

describe('fitTextOnOneLine', () => {
  // Une lettre est aussi large que la moitié de sa taille.
  const measureWidth = (text: string, fontSize: number) =>
    (Array.from(text).length * fontSize) / 2
  const fit = (text: string) =>
    fitTextOnOneLine({
      text,
      maxWidth: 200,
      largestFontSize: 40,
      smallestFontSize: 20,
      measureWidth,
    })

  it('garde la plus grande taille quand le texte tient', () => {
    expect(fit('Bouchons')).toEqual({ text: 'Bouchons', fontSize: 40 })
  })

  it('réduit la taille avant de couper', () => {
    expect(fit('Les Bouchons 123')).toEqual({ text: 'Les Bouchons 123', fontSize: 25 })
  })

  it('coupe avec des points de suspension au plus petit', () => {
    const fitted = fit('Les Tireurs du Dimanche de Saint-Rémy')
    expect(fitted).toEqual({ text: 'Les Tireurs du Dima…', fontSize: 20 })
    expect(measureWidth(fitted.text, fitted.fontSize)).toBeLessThanOrEqual(200)
  })

  it('ne coupe pas un emoji en deux', () => {
    expect(fit('🏆'.repeat(30)).text).toBe(`${'🏆'.repeat(19)}…`)
  })
})
