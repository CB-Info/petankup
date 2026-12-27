import { describe, expect, it } from 'vitest'
import type { FinalPhaseErrorCode } from '../../app/types'
import {
  finalPhaseErrorMeansStaleScreen,
  finalPhaseErrorMessage,
  parseFinalPhaseErrorCode,
} from '../../app/utils/final-phase-errors'

// Table exhaustive : un code ajouté à l'union la rend incomplète, le contrôle
// de types le signale.
const RELOAD_BY_CODE = {
  not_authenticated: false,
  not_owner: false,
  wrong_tournament_format: true,
  tournament_not_in_progress: true,
  pool_matches_not_completed: true,
  final_phase_already_started: true,
  invalid_matches: false,
  wrong_qualified_teams: true,
  same_pool_pairing: true,
  final_phase_not_started: true,
  final_phase_has_scores: true,
  match_pairing_locked: true,
  next_match_has_score: true,
  tournament_completed: true,
  final_phase_not_completed: true,
  matches_not_completed: true,
  unknown: false,
} satisfies Record<FinalPhaseErrorCode, boolean>

const CASES = Object.entries(RELOAD_BY_CODE) as Array<[FinalPhaseErrorCode, boolean]>

describe('refus de la phase finale', () => {
  it.each(CASES)('%s : reconnu, traduit, rechargement %s', (code, expectedReload) => {
    expect(parseFinalPhaseErrorCode(` ${code}\n`)).toBe(code)
    expect(finalPhaseErrorMeansStaleScreen(code)).toBe(expectedReload)

    const message = finalPhaseErrorMessage(code)
    expect(message.length).toBeGreaterThan(0)
    expect(message).not.toMatch(/_|error|rpc|sql/i)
  })

  it.each([undefined, null, {}, '', 'error: not_owner', 'connection reset'])(
    'rend unknown pour %s',
    (rawMessage) => {
      expect(parseFinalPhaseErrorCode(rawMessage)).toBe('unknown')
    },
  )
})
