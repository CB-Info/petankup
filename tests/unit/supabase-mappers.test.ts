import { describe, expect, it } from 'vitest'
import type { Database } from '../../app/types/database.types'
import type {
  FullUserProfileBundle,
  MyProfile,
  TournamentMatch,
  Profile,
  Team,
  TeamPlayer,
  Teammate,
  Tournament,
  TournamentMember,
  UserProfileBundle,
} from '../../app/types'
import {
  mapMatchDomainToFinalPhasePayload,
  mapMatchDomainToStartPayload,
  mapMatchDomainToUpdate,
  mapMatchRowToDomain,
  mapPoolTeamRowsToDomain,
  mapMyProfileRowToDomain,
  mapProfileRowToDomain,
  mapTeamPlayerRowToDomain,
  mapTeamRowToDomain,
  mapTournamentDomainToInsert,
  mapTournamentMemberRowToDomain,
  mapTournamentRowToDomain,
  mapUserProfileBundleJsonToDomain,
  type MyProfileRow,
  type RawFullUserProfileBundleJson,
  type RawRestrictedUserProfileBundleJson,
} from '../../app/repositories/supabase-mappers'

type TournamentRow = Database['public']['Tables']['tournaments']['Row']
type TeamRow = Database['public']['Tables']['teams']['Row']
type TeamPlayerRow = Database['public']['Tables']['team_players']['Row']
type TeamRowWithPlayers = TeamRow & { team_players: TeamPlayerRow[] }
type MatchRow = Database['public']['Tables']['tournament_matches']['Row']
type TournamentMemberRow
  = Database['public']['Tables']['tournament_members']['Row']
// Miroir de ProfileIdentityRow (supabase-mappers) : les colonnes de profiles
// réellement lisibles par authenticated depuis A2 (visibility masquée).
type ProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'display_name' | 'created_at' | 'updated_at'
>

const NOW = '2026-01-01T00:00:00.000Z'
const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const TOURNAMENT_ID = '22222222-2222-4222-8222-222222222222'
const TEAM_A_ID = '33333333-3333-4333-8333-333333333333'
const TEAM_B_ID = '44444444-4444-4444-8444-444444444444'
const MATCH_ID = '55555555-5555-4555-8555-555555555555'
const MEMBER_ID = '66666666-6666-4666-8666-666666666666'
const INVITEE_USER_ID = '77777777-7777-4777-8777-777777777777'

describe('mapTournamentRowToDomain', () => {
  it('translates a complete row to a Tournament with snake_case → camelCase', () => {
    const row: TournamentRow = {
      id: TOURNAMENT_ID,
      name: 'Tournoi du dimanche',
      date: '2026-05-10',
      location: 'Parc Bordelais',
      description: 'Tournoi entre amis',
      format: 'round_robin',
      status: 'in_progress',
      visibility: 'private',
      owner_id: OWNER_ID,
      created_at: NOW,
      updated_at: NOW,
      completed_at: null,
      final_bracket_size: null,
    }

    expect(mapTournamentRowToDomain(row)).toEqual<Tournament>({
      id: TOURNAMENT_ID,
      name: 'Tournoi du dimanche',
      date: '2026-05-10',
      location: 'Parc Bordelais',
      description: 'Tournoi entre amis',
      format: 'round_robin',
      status: 'in_progress',
      visibility: 'private',
      ownerId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('keeps a null owner when the organizer deleted their account', () => {
    const row: TournamentRow = {
      id: TOURNAMENT_ID,
      name: 'Tournoi sans organisateur',
      date: '2026-05-10',
      location: null,
      description: null,
      format: 'round_robin',
      status: 'completed',
      visibility: 'public',
      owner_id: null,
      created_at: NOW,
      updated_at: NOW,
      completed_at: NOW,
      final_bracket_size: null,
    }

    expect(mapTournamentRowToDomain(row).ownerId).toBeNull()
  })

  it('converts null location and description to undefined', () => {
    const row: TournamentRow = {
      id: TOURNAMENT_ID,
      name: 'Tournoi minimal',
      date: '2026-05-10',
      location: null,
      description: null,
      format: 'round_robin',
      status: 'draft',
      visibility: 'private',
      owner_id: OWNER_ID,
      created_at: NOW,
      updated_at: NOW,
      completed_at: null,
      final_bracket_size: null,
    }

    const tournament = mapTournamentRowToDomain(row)
    expect(tournament.location).toBeUndefined()
    expect(tournament.description).toBeUndefined()
  })

  it('preserves the visibility field (public)', () => {
    const row: TournamentRow = {
      id: TOURNAMENT_ID,
      name: 'Tournoi public',
      date: '2026-05-10',
      location: null,
      description: null,
      format: 'round_robin',
      status: 'draft',
      visibility: 'public',
      owner_id: OWNER_ID,
      created_at: NOW,
      updated_at: NOW,
      completed_at: null,
      final_bracket_size: null,
    }

    expect(mapTournamentRowToDomain(row).visibility).toBe('public')
  })
})

describe('mapTournamentRowToDomain — tournoi en poules', () => {
  it('keeps the format and the final bracket size', () => {
    const row: TournamentRow = {
      id: TOURNAMENT_ID,
      name: 'Tournoi en poules',
      date: '2026-05-10',
      location: null,
      description: null,
      format: 'pools',
      status: 'in_progress',
      visibility: 'private',
      owner_id: OWNER_ID,
      created_at: NOW,
      updated_at: NOW,
      completed_at: null,
      final_bracket_size: 8,
    }

    expect(mapTournamentRowToDomain(row)).toMatchObject({ format: 'pools', finalBracketSize: 8 })
  })
})

describe('mapTournamentDomainToInsert', () => {
  it('translates a domain Tournament to an Insert payload (camelCase → snake_case)', () => {
    const tournament: Tournament = {
      id: TOURNAMENT_ID,
      name: 'Tournoi du dimanche',
      date: '2026-05-10',
      location: 'Parc Bordelais',
      description: 'Tournoi entre amis',
      format: 'round_robin',
      status: 'in_progress',
      visibility: 'private',
      ownerId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    }

    const insert = mapTournamentDomainToInsert(tournament)
    expect(insert).toEqual({
      id: TOURNAMENT_ID,
      name: 'Tournoi du dimanche',
      date: '2026-05-10',
      location: 'Parc Bordelais',
      description: 'Tournoi entre amis',
      format: 'round_robin',
      status: 'in_progress',
      visibility: 'private',
      owner_id: OWNER_ID,
    })
    // Les timestamps sont gérées par la DB (defaults + trigger).
    expect(insert).not.toHaveProperty('created_at')
    expect(insert).not.toHaveProperty('updated_at')
  })

  it('converts undefined location and description to null', () => {
    const tournament: Tournament = {
      id: TOURNAMENT_ID,
      name: 'Tournoi minimal',
      date: '2026-05-10',
      format: 'round_robin',
      status: 'draft',
      visibility: 'private',
      ownerId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    }

    const insert = mapTournamentDomainToInsert(tournament)
    expect(insert.location).toBeNull()
    expect(insert.description).toBeNull()
  })

  it('passes through the visibility field (public)', () => {
    const tournament: Tournament = {
      id: TOURNAMENT_ID,
      name: 'Tournoi public',
      date: '2026-05-10',
      format: 'round_robin',
      status: 'draft',
      visibility: 'public',
      ownerId: OWNER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    }

    expect(mapTournamentDomainToInsert(tournament).visibility).toBe('public')
  })
})

const PLAYER_FREE_ID = '88888888-8888-4888-8888-888888888888'
const PLAYER_LINKED_ID = '99999999-9999-4999-8999-999999999999'

function makeTeamPlayerRow(overrides: Partial<TeamPlayerRow> = {}): TeamPlayerRow {
  return {
    id: PLAYER_FREE_ID,
    team_id: TEAM_A_ID,
    tournament_id: TOURNAMENT_ID,
    user_id: null,
    display_name: 'Alice',
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  }
}

describe('mapTeamPlayerRowToDomain', () => {
  it('translates a free player row (user_id null)', () => {
    expect(mapTeamPlayerRowToDomain(makeTeamPlayerRow())).toEqual<TeamPlayer>({
      id: PLAYER_FREE_ID,
      teamId: TEAM_A_ID,
      tournamentId: TOURNAMENT_ID,
      userId: null,
      displayNameSnapshot: 'Alice',
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('translates a linked player row (user_id set)', () => {
    const row = makeTeamPlayerRow({
      id: PLAYER_LINKED_ID,
      user_id: INVITEE_USER_ID,
      display_name: 'Bob',
    })
    expect(mapTeamPlayerRowToDomain(row)).toEqual<TeamPlayer>({
      id: PLAYER_LINKED_ID,
      teamId: TEAM_A_ID,
      tournamentId: TOURNAMENT_ID,
      userId: INVITEE_USER_ID,
      displayNameSnapshot: 'Bob',
      createdAt: NOW,
      updatedAt: NOW,
    })
  })
})

describe('mapTeamPlayerRowToDomain — invitation without an answer', () => {
  it('keeps the invited account apart from the linked one', () => {
    const player = mapTeamPlayerRowToDomain({
      ...makeTeamPlayerRow(),
      tournament_invitations: { user_id: INVITEE_USER_ID },
    })
    expect(player.userId).toBeNull()
    expect(player.pendingUserId).toBe(INVITEE_USER_ID)
  })

  it('has no pending account when the reader may not see the invitation', () => {
    const player = mapTeamPlayerRowToDomain({
      ...makeTeamPlayerRow(),
      tournament_invitations: null,
    })
    expect(player.pendingUserId).toBeUndefined()
  })
})

describe('mapTeamRowToDomain', () => {
  it('translates a complete row with embedded team_players to a Team', () => {
    const row: TeamRowWithPlayers = {
      id: TEAM_A_ID,
      tournament_id: TOURNAMENT_ID,
      name: 'Les Boulistes',
      created_at: NOW,
      updated_at: NOW,
      team_players: [
        makeTeamPlayerRow(),
        makeTeamPlayerRow({
          id: PLAYER_LINKED_ID,
          user_id: INVITEE_USER_ID,
          display_name: 'Bob',
        }),
      ],
    }

    expect(mapTeamRowToDomain(row)).toEqual<Team>({
      id: TEAM_A_ID,
      tournamentId: TOURNAMENT_ID,
      name: 'Les Boulistes',
      players: [
        {
          id: PLAYER_FREE_ID,
          teamId: TEAM_A_ID,
          tournamentId: TOURNAMENT_ID,
          userId: null,
          displayNameSnapshot: 'Alice',
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: PLAYER_LINKED_ID,
          teamId: TEAM_A_ID,
          tournamentId: TOURNAMENT_ID,
          userId: INVITEE_USER_ID,
          displayNameSnapshot: 'Bob',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('maps an empty team_players embed to an empty players array', () => {
    const row: TeamRowWithPlayers = {
      id: TEAM_A_ID,
      tournament_id: TOURNAMENT_ID,
      name: 'Équipe vide',
      created_at: NOW,
      updated_at: NOW,
      team_players: [],
    }
    expect(mapTeamRowToDomain(row).players).toEqual([])
  })
})

describe('mapMatchRowToDomain', () => {
  it('translates a completed match row to a TournamentMatch', () => {
    const row: MatchRow = {
      id: MATCH_ID,
      tournament_id: TOURNAMENT_ID,
      team_a_id: TEAM_A_ID,
      team_b_id: TEAM_B_ID,
      score_a: 13,
      score_b: 7,
      winner_id: TEAM_A_ID,
      status: 'completed',
      round_number: 2,
      stage: 'round_robin',
      pool_number: null,
      teams_in_round: null,
      bracket_position: null,
      is_third_place_match: null,
      created_at: NOW,
      updated_at: NOW,
    }

    expect(mapMatchRowToDomain(row)).toEqual<TournamentMatch>({
      id: MATCH_ID,
      tournamentId: TOURNAMENT_ID,
      teamAId: TEAM_A_ID,
      teamBId: TEAM_B_ID,
      scoreA: 13,
      scoreB: 7,
      winnerId: TEAM_A_ID,
      status: 'completed',
      roundNumber: 2,
      stage: 'round_robin',
      poolNumber: null,
      bracketPlace: null,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('preserves null for pending match scores and winner', () => {
    const row: MatchRow = {
      id: MATCH_ID,
      tournament_id: TOURNAMENT_ID,
      team_a_id: TEAM_A_ID,
      team_b_id: TEAM_B_ID,
      score_a: null,
      score_b: null,
      winner_id: null,
      status: 'pending',
      round_number: 1,
      stage: 'round_robin',
      pool_number: null,
      teams_in_round: null,
      bracket_position: null,
      is_third_place_match: null,
      created_at: NOW,
      updated_at: NOW,
    }

    const match = mapMatchRowToDomain(row)
    expect(match.scoreA).toBeNull()
    expect(match.scoreB).toBeNull()
    expect(match.winnerId).toBeNull()
    expect(match.status).toBe('pending')
  })
})

describe('mapMatchRowToDomain — match de poule', () => {
  it('keeps the stage and the pool number', () => {
    const row: MatchRow = {
      id: MATCH_ID,
      tournament_id: TOURNAMENT_ID,
      team_a_id: TEAM_A_ID,
      team_b_id: TEAM_B_ID,
      score_a: null,
      score_b: null,
      winner_id: null,
      status: 'pending',
      round_number: 1,
      stage: 'pool',
      pool_number: 2,
      teams_in_round: null,
      bracket_position: null,
      is_third_place_match: null,
      created_at: NOW,
      updated_at: NOW,
    }

    expect(mapMatchRowToDomain(row)).toMatchObject({ stage: 'pool', poolNumber: 2 })
  })
})

describe('mapMatchRowToDomain — match de phase finale', () => {
  const row: MatchRow = {
    id: MATCH_ID,
    tournament_id: TOURNAMENT_ID,
    team_a_id: TEAM_A_ID,
    team_b_id: TEAM_B_ID,
    score_a: null,
    score_b: null,
    winner_id: null,
    status: 'pending',
    round_number: 1,
    stage: 'final_phase',
    pool_number: null,
    teams_in_round: 4,
    bracket_position: 2,
    is_third_place_match: false,
    created_at: NOW,
    updated_at: NOW,
  }

  it('reads its place in the bracket, and sends it back to start the final phase', () => {
    const match = mapMatchRowToDomain(row)

    expect(match.bracketPlace).toEqual({ teamsInRound: 4, position: 2, isThirdPlaceMatch: false })
    expect(mapMatchDomainToFinalPhasePayload(match)).toStrictEqual({
      id: MATCH_ID, team_a_id: TEAM_A_ID, team_b_id: TEAM_B_ID, bracket_position: 2,
    })
  })
})

describe('mapPoolTeamRowsToDomain', () => {
  it('groups teams by pool, in draw order, whatever the order of the rows', () => {
    const makeRow = (teamId: string, poolNumber: number, drawPosition: number) => ({
      team_id: teamId,
      tournament_id: TOURNAMENT_ID,
      pool_number: poolNumber,
      draw_position: drawPosition,
    })

    expect(mapPoolTeamRowsToDomain([
      makeRow('e', 2, 5),
      makeRow('b', 1, 2),
      makeRow('d', 2, 4),
      makeRow('a', 1, 3),
      makeRow('c', 1, 1),
      makeRow('f', 2, 6),
    ])).toEqual([
      { poolNumber: 1, teamIds: ['c', 'b', 'a'] },
      { poolNumber: 2, teamIds: ['d', 'e', 'f'] },
    ])
  })

  it('returns no pool when there is no draw', () => {
    expect(mapPoolTeamRowsToDomain([])).toEqual([])
  })
})

describe('mapMatchDomainToStartPayload', () => {
  it('maps exactly id, team_a_id, team_b_id and round_number — nothing else', () => {
    const match: TournamentMatch = {
      id: MATCH_ID,
      tournamentId: TOURNAMENT_ID,
      teamAId: TEAM_A_ID,
      teamBId: TEAM_B_ID,
      scoreA: null,
      scoreB: null,
      winnerId: null,
      status: 'pending',
      roundNumber: 1,
      stage: 'round_robin',
      poolNumber: null,
      bracketPlace: null,
      createdAt: NOW,
      updatedAt: NOW,
    }

    // toStrictEqual refuse toute clé en trop : ni tournament_id (premier
    // argument de la RPC), ni score, vainqueur, statut ou horodatage (fixés
    // par la base).
    expect(mapMatchDomainToStartPayload(match)).toStrictEqual({
      id: MATCH_ID,
      team_a_id: TEAM_A_ID,
      team_b_id: TEAM_B_ID,
      round_number: 1,
    })
  })

  it('ignores score, winner and status even on a completed match', () => {
    const match: TournamentMatch = {
      id: MATCH_ID,
      tournamentId: TOURNAMENT_ID,
      teamAId: TEAM_A_ID,
      teamBId: TEAM_B_ID,
      scoreA: 13,
      scoreB: 7,
      winnerId: TEAM_A_ID,
      status: 'completed',
      roundNumber: 2,
      stage: 'round_robin',
      poolNumber: null,
      bracketPlace: null,
      createdAt: NOW,
      updatedAt: NOW,
    }

    const payload = mapMatchDomainToStartPayload(match)
    expect(Object.keys(payload).sort()).toEqual(['id', 'round_number', 'team_a_id', 'team_b_id'])
    expect(payload.round_number).toBe(2)
  })
})

describe('mapTournamentMemberRowToDomain', () => {
  it('translates a complete row to a TournamentMember (snake_case → camelCase)', () => {
    const row: TournamentMemberRow = {
      id: MEMBER_ID,
      tournament_id: TOURNAMENT_ID,
      user_id: INVITEE_USER_ID,
      created_at: NOW,
      updated_at: NOW,
    }

    expect(mapTournamentMemberRowToDomain(row)).toEqual<TournamentMember>({
      id: MEMBER_ID,
      tournamentId: TOURNAMENT_ID,
      userId: INVITEE_USER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })
})

describe('mapProfileRowToDomain', () => {
  it('translates a complete row to a Profile with snake_case → camelCase', () => {
    const row: ProfileRow = {
      id: OWNER_ID,
      display_name: 'Alice',
      created_at: NOW,
      updated_at: NOW,
    }

    expect(mapProfileRowToDomain(row)).toEqual<Profile>({
      id: OWNER_ID,
      displayName: 'Alice',
      createdAt: NOW,
      updatedAt: NOW,
    })
  })
})

describe('mapMyProfileRowToDomain', () => {
  it('splits the get_my_profile row into a plain Profile and the visibility setting', () => {
    const row: MyProfileRow = {
      id: OWNER_ID,
      display_name: 'Alice',
      created_at: NOW,
      updated_at: NOW,
      visibility: 'private',
      confirmed_at: '2026-12-27T12:00:00Z',
    }

    expect(mapMyProfileRowToDomain(row)).toEqual<MyProfile>({
      profile: { id: OWNER_ID, displayName: 'Alice', createdAt: NOW, updatedAt: NOW },
      visibility: 'private',
      isConfirmed: true,
    })
  })

  it('tells a profile its owner has not confirmed yet', () => {
    const myProfile = mapMyProfileRowToDomain({
      id: OWNER_ID,
      display_name: 'Alice',
      created_at: NOW,
      updated_at: NOW,
      visibility: 'private',
      confirmed_at: null,
    })

    expect(myProfile.isConfirmed).toBe(false)
  })

  it('never lets the setting leak into the Profile half', () => {
    const myProfile = mapMyProfileRowToDomain({
      id: OWNER_ID,
      display_name: 'Alice',
      created_at: NOW,
      updated_at: NOW,
      visibility: 'public',
      confirmed_at: '2026-12-27T12:00:00Z',
    })

    expect(Object.keys(myProfile.profile).sort()).toEqual(
      ['createdAt', 'displayName', 'id', 'updatedAt'],
    )
  })
})

describe('mapUserProfileBundleJsonToDomain', () => {
  // Les tests du contenu lisent la forme COMPLÈTE : ce garde narrow et
  // échoue clairement si le mapper a produit une autre forme.
  function asFullBundle(bundle: UserProfileBundle): FullUserProfileBundle {
    if (bundle.kind !== 'full') {
      throw new Error(`expected a full bundle, got ${bundle.kind}`)
    }
    return bundle
  }

  function makeRawBundle(
    overrides: Partial<RawFullUserProfileBundleJson> = {},
  ): RawFullUserProfileBundleJson {
    return {
      profile: {
        id: OWNER_ID,
        display_name: 'Alice',
        created_at: NOW,
        updated_at: NOW,
      },
      stats: {
        matches_played: 4,
        wins: 3,
        losses: 1,
        points_scored: 50,
        points_conceded: 30,
        tournaments_played: 2,
        tournaments_won: 1,
        podiums: 2,
        last_tournament_at: NOW,
      },
      results: [
        {
          tournament_id: TOURNAMENT_ID,
          tournament_name: 'Tournoi du dimanche',
          tournament_date: '2026-05-10',
          tournament_completed_at: NOW,
          team_id: TEAM_A_ID,
          team_name: 'Les Fanny',
          wins: 2,
          losses: 1,
          points_scored: 30,
          points_conceded: 20,
          final_rank: 1,
          is_winner: true,
          is_podium: true,
          viewer_can_open: true,
          teammates: [{ user_id: INVITEE_USER_ID, display_name: 'Bob' }],
        },
      ],
      free_matches: [
        {
          match_id: MATCH_ID,
          played_on: '2026-08-20',
          created_at: NOW,
          score_a: 9,
          score_b: 13,
          side: 'B',
          viewer_can_open: true,
          teammates: [{ user_id: null, display_name: 'Marcel' }],
          opponents: [{ user_id: INVITEE_USER_ID, display_name: 'Bob' }],
        },
      ],
      free_match_stats: {
        matches_played: 3,
        wins: 2,
        losses: 1,
        points_scored: 31,
        points_conceded: 29,
      },
      ...overrides,
    }
  }

  it('translates a complete bundle snake_case → camelCase', () => {
    expect(
      mapUserProfileBundleJsonToDomain(makeRawBundle()),
    ).toEqual<UserProfileBundle>({
      kind: 'full',
      profile: {
        id: OWNER_ID,
        displayName: 'Alice',
        createdAt: NOW,
        updatedAt: NOW,
      },
      stats: {
        matchesPlayed: 4,
        wins: 3,
        losses: 1,
        pointsScored: 50,
        pointsConceded: 30,
        tournamentsPlayed: 2,
        tournamentsWon: 1,
        podiums: 2,
        lastTournamentAt: NOW,
      },
      results: [
        {
          tournamentId: TOURNAMENT_ID,
          tournamentName: 'Tournoi du dimanche',
          tournamentDate: '2026-05-10',
          tournamentCompletedAt: NOW,
          teamId: TEAM_A_ID,
          teamName: 'Les Fanny',
          wins: 2,
          losses: 1,
          pointsScored: 30,
          pointsConceded: 20,
          finalRank: 1,
          isWinner: true,
          isPodium: true,
          viewerCanOpen: true,
          teammates: [{ userId: INVITEE_USER_ID, displayName: 'Bob' }],
        },
      ],
      freeMatches: [
        {
          matchId: MATCH_ID,
          playedOn: '2026-08-20',
          createdAt: NOW,
          scoreA: 9,
          scoreB: 13,
          side: 'B',
          viewerCanOpen: true,
          teammates: [{ userId: null, displayName: 'Marcel' }],
          opponents: [{ userId: INVITEE_USER_ID, displayName: 'Bob' }],
        },
      ],
      freeMatchStats: {
        matchesPlayed: 3,
        wins: 2,
        losses: 1,
        pointsScored: 31,
        pointsConceded: 29,
      },
    })
  })

  it('maps a missing free_matches / free_match_stats to [] and null (deploy skew, pre-H2.c-1 DB)', () => {
    const raw = makeRawBundle()
    delete raw.free_matches
    delete raw.free_match_stats

    const bundle = asFullBundle(mapUserProfileBundleJsonToDomain(raw))

    expect(bundle.freeMatches).toEqual([])
    expect(bundle.freeMatchStats).toBeNull()
  })

  it('maps a null free_match_stats to null (player without free matches)', () => {
    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(makeRawBundle({ free_match_stats: null })))
        .freeMatchStats,
    ).toBeNull()
  })

  it('defaults a free-match viewerCanOpen to false when the RPC omits it', () => {
    const raw = makeRawBundle()
    delete raw.free_matches?.[0]?.viewer_can_open

    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(raw)).freeMatches[0]?.viewerCanOpen,
    ).toBe(false)
  })

  it('preserves the order of free matches (no sorting in the mapper)', () => {
    const raw = makeRawBundle({
      free_matches: [
        {
          match_id: MATCH_ID,
          played_on: '2026-01-01',
          created_at: '2026-01-01T00:00:00.000Z',
          score_a: 13,
          score_b: 0,
          side: 'A',
          viewer_can_open: true,
          teammates: [],
          opponents: [],
        },
        {
          match_id: TEAM_B_ID,
          played_on: '2026-05-10',
          created_at: '2026-05-10T00:00:00.000Z',
          score_a: 0,
          score_b: 13,
          side: 'B',
          viewer_can_open: true,
          teammates: [],
          opponents: [],
        },
      ],
    })

    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(raw)).freeMatches.map(
        freeMatch => freeMatch.playedOn,
      ),
    ).toEqual(['2026-01-01', '2026-05-10'])
  })

  it('keeps empty teammates/opponents on a non-openable free match', () => {
    const raw = makeRawBundle({
      free_matches: [
        {
          match_id: MATCH_ID,
          played_on: '2026-08-20',
          created_at: NOW,
          score_a: 13,
          score_b: 7,
          side: 'A',
          viewer_can_open: false,
          teammates: [],
          opponents: [],
        },
      ],
    })

    const freeMatch = asFullBundle(mapUserProfileBundleJsonToDomain(raw)).freeMatches[0]!
    expect(freeMatch.viewerCanOpen).toBe(false)
    expect(freeMatch.teammates).toEqual([])
    expect(freeMatch.opponents).toEqual([])
  })

  it('defaults viewerCanOpen to false when the RPC omits viewer_can_open (deploy skew)', () => {
    const raw = makeRawBundle()
    delete raw.results[0]?.viewer_can_open

    const bundle = asFullBundle(mapUserProfileBundleJsonToDomain(raw))

    expect(bundle.results[0]?.viewerCanOpen).toBe(false)
  })

  it('preserves the order of results (no sorting in the mapper)', () => {
    const raw = makeRawBundle({
      results: [
        {
          tournament_id: TOURNAMENT_ID,
          tournament_name: 'Récent',
          tournament_date: '2026-05-10',
          tournament_completed_at: '2026-05-10T00:00:00.000Z',
          team_id: TEAM_A_ID,
          team_name: 'A',
          wins: 1,
          losses: 0,
          points_scored: 13,
          points_conceded: 5,
          final_rank: 1,
          is_winner: true,
          is_podium: true,
          teammates: [],
        },
        {
          tournament_id: TOURNAMENT_ID,
          tournament_name: 'Ancien',
          tournament_date: '2026-01-01',
          tournament_completed_at: '2026-01-01T00:00:00.000Z',
          team_id: TEAM_B_ID,
          team_name: 'B',
          wins: 0,
          losses: 1,
          points_scored: 5,
          points_conceded: 13,
          final_rank: 2,
          is_winner: false,
          is_podium: true,
          teammates: [],
        },
      ],
    })

    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(raw)).results.map(
        result => result.tournamentName,
      ),
    ).toEqual(['Récent', 'Ancien'])
  })

  // --- Les trois formes de la base (A2), deux à deux distinguables ---

  it('maps the historical empty shape (profile null, no marker) to not_found', () => {
    const raw: RawFullUserProfileBundleJson = {
      profile: null,
      stats: null,
      results: [],
      free_matches: [],
      free_match_stats: null,
    }

    expect(mapUserProfileBundleJsonToDomain(raw)).toEqual<UserProfileBundle>({
      kind: 'not_found',
    })
  })

  it('maps the restricted answer { profile, restricted: true } to restricted — without crashing on the ABSENT content keys', () => {
    const raw: RawRestrictedUserProfileBundleJson = {
      profile: {
        id: OWNER_ID,
        display_name: 'Alice',
        created_at: NOW,
        updated_at: NOW,
      },
      restricted: true,
    }

    expect(mapUserProfileBundleJsonToDomain(raw)).toEqual<UserProfileBundle>({
      kind: 'restricted',
      profile: { id: OWNER_ID, displayName: 'Alice', createdAt: NOW, updatedAt: NOW },
    })
  })

  it('never carries any content key on a restricted bundle', () => {
    const restricted = mapUserProfileBundleJsonToDomain({
      profile: { id: OWNER_ID, display_name: 'Alice', created_at: NOW, updated_at: NOW },
      restricted: true,
    })

    expect(Object.keys(restricted).sort()).toEqual(['kind', 'profile'])
  })

  it('treats a restricted answer without profile as not_found (impossible in SQL — fail-closed)', () => {
    const malformed = { profile: null, restricted: true } as unknown as RawRestrictedUserProfileBundleJson

    expect(mapUserProfileBundleJsonToDomain(malformed)).toEqual<UserProfileBundle>({
      kind: 'not_found',
    })
  })

  it('keeps a public profile with no games a FULL bundle (emptiness is not restriction)', () => {
    const bundle = mapUserProfileBundleJsonToDomain(
      makeRawBundle({ stats: null, results: [], free_matches: [], free_match_stats: null }),
    )

    expect(bundle.kind).toBe('full')
  })

  it('maps null stats to null', () => {
    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(makeRawBundle({ stats: null }))).stats,
    ).toBeNull()
  })

  it('maps empty results to []', () => {
    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(makeRawBundle({ results: [] }))).results,
    ).toEqual([])
  })

  it('keeps a free teammate (user_id null) as userId null with its snapshot name', () => {
    const raw = makeRawBundle({
      results: [
        {
          tournament_id: TOURNAMENT_ID,
          tournament_name: 'Tournoi',
          tournament_date: '2026-05-10',
          tournament_completed_at: NOW,
          team_id: TEAM_A_ID,
          team_name: 'Team',
          wins: 1,
          losses: 0,
          points_scored: 13,
          points_conceded: 7,
          final_rank: 1,
          is_winner: true,
          is_podium: true,
          teammates: [{ user_id: null, display_name: 'Pierre' }],
        },
      ],
    })

    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(raw)).results[0]!.teammates,
    ).toEqual<Teammate[]>([{ userId: null, displayName: 'Pierre' }])
  })

  it('maps a null last_tournament_at to null', () => {
    const raw = makeRawBundle({
      stats: {
        matches_played: 0,
        wins: 0,
        losses: 0,
        points_scored: 0,
        points_conceded: 0,
        tournaments_played: 0,
        tournaments_won: 0,
        podiums: 0,
        last_tournament_at: null,
      },
    })

    expect(
      asFullBundle(mapUserProfileBundleJsonToDomain(raw)).stats?.lastTournamentAt,
    ).toBeNull()
  })
})

describe('mapMatchDomainToUpdate', () => {
  const match: TournamentMatch = {
    id: MATCH_ID,
    tournamentId: TOURNAMENT_ID,
    teamAId: TEAM_A_ID,
    teamBId: TEAM_B_ID,
    scoreA: 13,
    scoreB: 7,
    winnerId: TEAM_A_ID,
    status: 'completed',
    roundNumber: 1,
    stage: 'round_robin',
    poolNumber: null,
    bracketPlace: null,
    createdAt: NOW,
    updatedAt: NOW,
  }

  it('emits only the score/outcome columns', () => {
    expect(mapMatchDomainToUpdate(match)).toEqual({
      score_a: 13,
      score_b: 7,
      winner_id: TEAM_A_ID,
      status: 'completed',
    })
  })

  it('omits id, structural and DB-managed columns', () => {
    const update = mapMatchDomainToUpdate(match)
    expect(update).not.toHaveProperty('id')
    expect(update).not.toHaveProperty('tournament_id')
    expect(update).not.toHaveProperty('team_a_id')
    expect(update).not.toHaveProperty('team_b_id')
    expect(update).not.toHaveProperty('round_number')
    expect(update).not.toHaveProperty('created_at')
    expect(update).not.toHaveProperty('updated_at')
  })
})
