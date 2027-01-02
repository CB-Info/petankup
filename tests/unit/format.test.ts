import { describe, expect, it } from 'vitest'
import { formatDate, formatChosenDay, formatShortDate, shiftIsoDate, toLocalIsoDate } from '../../app/utils/format'

describe('formatDate', () => {
  it('formats an ISO date in French by default (jour mois année)', () => {
    expect(formatDate('2026-05-03T12:00:00.000Z')).toBe('3 mai 2026')
  })

  it('accepts a custom locale and produces the matching format', () => {
    expect(formatDate('2026-05-03T12:00:00.000Z', 'en-US')).toBe('May 3, 2026')
  })

  it('formats a December date correctly in French', () => {
    expect(formatDate('2026-12-25T12:00:00.000Z')).toBe('25 décembre 2026')
  })

  it('returns the same output for the same input (purity)', () => {
    const isoDate = '2026-01-01T12:00:00.000Z'
    expect(formatDate(isoDate)).toBe(formatDate(isoDate))
  })
})

describe('toLocalIsoDate', () => {
  it('formats a local Date as YYYY-MM-DD with zero padding', () => {
    expect(toLocalIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('keeps the local calendar day late in the evening (no UTC shift)', () => {
    expect(toLocalIsoDate(new Date(2026, 4, 3, 23, 30))).toBe('2026-05-03')
  })
})

describe('formatShortDate', () => {
  it('tait l’année en cours et garde les autres', () => {
    expect(formatShortDate('2027-03-20', '2027-01-02')).toBe('20 mars')
    expect(formatShortDate('2026-12-28', '2027-01-02')).toBe('28 décembre 2026')
  })
})

describe('formatChosenDay', () => {
  it('écrit le jour en toutes lettres', () => {
    expect(formatChosenDay('2027-03-20', '2027-01-02')).toBe('Samedi 20 mars')
    expect(formatChosenDay('2028-01-01', '2027-01-02')).toBe('Samedi 1 janvier 2028')
  })
})

describe('shiftIsoDate', () => {
  it('moves to the next or previous day, across a month or a year', () => {
    expect(shiftIsoDate('2027-01-02', 1)).toBe('2027-01-03')
    expect(shiftIsoDate('2027-02-28', 1)).toBe('2027-03-01')
    expect(shiftIsoDate('2027-01-01', -1)).toBe('2026-12-31')
  })

  it('moves by exactly one day when the clocks change', () => {
    expect(shiftIsoDate('2027-03-28', 1)).toBe('2027-03-29')
    expect(shiftIsoDate('2027-10-31', 1)).toBe('2027-11-01')
  })
})
