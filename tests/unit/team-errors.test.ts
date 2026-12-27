import { describe, expect, it } from 'vitest'
import type { TeamErrorCode } from '../../app/types'
import {
  parseTeamErrorCode,
  teamErrorMeansStaleScreen,
  teamErrorMessage,
} from '../../app/utils/team-errors'

// Table exhaustive : un code ajouté à l'union la rend incomplète, le
// contrôle de types des tests le signale.
const EXPECTED_RELOAD_BY_CODE = {
  not_authenticated: false,
  not_owner: false,
  tournament_completed: true,
  team_not_found: true,
  invalid_player_count: false,
  player_not_in_tournament: true,
  player_user_not_found: false,
  team_name_taken: false,
  player_already_in_team: true,
  unknown: false,
} satisfies Record<TeamErrorCode, boolean>

const ALL_CODES = Object.keys(EXPECTED_RELOAD_BY_CODE) as TeamErrorCode[]

describe('parseTeamErrorCode', () => {
  it.each([
    'not_authenticated',
    'not_owner',
    'tournament_completed',
    'team_not_found',
    'invalid_player_count',
    'player_not_in_tournament',
    'player_user_not_found',
    'player_already_in_team',
  ])('recognizes the code "%s" raised by the RPC', (code) => {
    expect(parseTeamErrorCode({ message: code, code: 'P0001' })).toBe(code)
    expect(parseTeamErrorCode({ message: ` ${code}\n`, code: 'P0001' })).toBe(code)
  })

  it.each([
    ['teams_unique_name_per_tournament', 'team_name_taken'],
    ['team_players_one_per_user_per_tournament', 'player_already_in_team'],
    ['some_other_index', 'unknown'],
  ])('maps a unique violation on %s to %s', (indexName, expectedCode) => {
    const message = `duplicate key value violates unique constraint "${indexName}"`
    expect(parseTeamErrorCode({ message, code: '23505' })).toBe(expectedCode)
  })

  it('needs the Postgres code to read a sentence as a uniqueness conflict', () => {
    const message = 'something about teams_unique_name_per_tournament'
    expect(parseTeamErrorCode({ message, code: '42501' })).toBe('unknown')
  })

  it('does not match a code embedded in a longer message', () => {
    expect(parseTeamErrorCode({ message: 'error: not_owner raised by RPC' })).toBe('unknown')
  })

  it('falls back to unknown when there is no usable message', () => {
    expect(parseTeamErrorCode({})).toBe('unknown')
    expect(parseTeamErrorCode({ message: null })).toBe('unknown')
    expect(parseTeamErrorCode({ message: '' })).toBe('unknown')
  })
})

describe('teamErrorMessage', () => {
  it.each(ALL_CODES)('gives "%s" a French message without any technical word', (code) => {
    const message = teamErrorMessage(code)
    expect(message.length).toBeGreaterThan(0)
    expect(message).not.toContain('_')
    expect(message).not.toMatch(/error|unknown|rpc|sql/i)
  })

  it('stays true for a deleted tournament, which the database reports as not_owner', () => {
    expect(teamErrorMessage('not_owner')).toBe('Vous ne pouvez plus modifier ce tournoi.')
  })
})

describe('teamErrorMeansStaleScreen', () => {
  it.each(Object.entries(EXPECTED_RELOAD_BY_CODE) as Array<[TeamErrorCode, boolean]>)(
    'decides for "%s" whether the screen is stale: %s',
    (code, expectedReload) => {
      expect(teamErrorMeansStaleScreen(code)).toBe(expectedReload)
    },
  )
})
