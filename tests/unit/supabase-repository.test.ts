import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database.types'
import type { TournamentMatch, Tournament, TournamentInvitation, UserProfileBundle } from '../../app/types'
import { FinalPhaseError, InviteMemberError, ProfileError, StartTournamentError, TeamError, WriteRefusedError } from '../../app/types'
import { SupabaseRepository } from '../../app/repositories/SupabaseRepository'

// Mock du client Supabase. Le builder Supabase est un objet PromiseLike :
// chaque méthode (select, eq, upsert, delete, maybeSingle) renvoie le
// builder lui-même pour permettre la fluence ; un `await` déclenche
// finalement la résolution via la méthode `then`.
//
// Notre helper `makeChainWithResult` construit un builder factice dont
// toutes les méthodes sont des `vi.fn()` espionnables, et dont le `then`
// résout au { data, error } passé en paramètre.

// Ligne brute de la table tournaments, telle que la lit le repository :
// typer la fixture garantit qu'elle suit le schéma généré.
type TournamentRow = Database['public']['Tables']['tournaments']['Row']

type ChainResult = {
  data: unknown
  error: { message: string, code?: string } | null
  // Compte de lignes (Prefer: count=exact) — seules les mutations qui le
  // demandent le lisent.
  count?: number | null
}

type MockChain = {
  select: ReturnType<typeof vi.fn>
  eq: ReturnType<typeof vi.fn>
  in: ReturnType<typeof vi.fn>
  order: ReturnType<typeof vi.fn>
  insert: ReturnType<typeof vi.fn>
  delete: ReturnType<typeof vi.fn>
  update: ReturnType<typeof vi.fn>
  maybeSingle: ReturnType<typeof vi.fn>
  single: ReturnType<typeof vi.fn>
  then: (onFulfilled: (value: ChainResult) => unknown) => unknown
}

function makeChainWithResult(result: ChainResult): MockChain {
  const chain: Partial<MockChain> = {}
  chain.select = vi.fn(() => chain)
  chain.eq = vi.fn(() => chain)
  chain.in = vi.fn(() => chain)
  chain.order = vi.fn(() => chain)
  chain.insert = vi.fn(() => chain)
  chain.delete = vi.fn(() => chain)
  chain.update = vi.fn(() => chain)
  chain.maybeSingle = vi.fn(() => chain)
  chain.single = vi.fn(() => chain)
  chain.then = onFulfilled => onFulfilled(result)
  return chain as MockChain
}

function makeRepoWithChain(chain: MockChain): {
  repo: SupabaseRepository
  from: ReturnType<typeof vi.fn>
} {
  const from = vi.fn(() => chain)
  const client = { from } as unknown as SupabaseClient<Database>
  return { repo: new SupabaseRepository(client), from }
}

// Helper dédié pour client.rpc(name, args) : à la différence de
// client.from(...), pas de chaînage intermédiaire — la valeur retournée
// est directement awaitable (thenable) et résout vers { data, error }.
function makeRepoWithRpcResult(result: ChainResult): {
  repo: SupabaseRepository
  rpc: ReturnType<typeof vi.fn>
  from: ReturnType<typeof vi.fn>
} {
  const thenable = {
    then: (onFulfilled: (value: ChainResult) => unknown) => onFulfilled(result),
  }
  const rpc = vi.fn(() => thenable)
  // Les tests RPC ne touchent pas à client.from : exposé comme no-op pour
  // rester compatible avec le typage SupabaseClient<Database>, et rendu pour
  // qu'un test puisse affirmer qu'aucune table n'a été écrite en direct.
  const from = vi.fn()
  const client = { from, rpc } as unknown as SupabaseClient<Database>
  return { repo: new SupabaseRepository(client), rpc, from }
}

// Helper pour les RPCs qui écrivent puis refetch (createTeam / updateTeam) :
// rpc() résout vers rpcResult, et from() vers un chain résolvant chainResult.
function makeRepoWithRpcAndChain(rpcResult: ChainResult, chainResult: ChainResult): {
  repo: SupabaseRepository
  rpc: ReturnType<typeof vi.fn>
  from: ReturnType<typeof vi.fn>
  chain: MockChain
} {
  const rpcThenable = {
    then: (onFulfilled: (value: ChainResult) => unknown) => onFulfilled(rpcResult),
  }
  const rpc = vi.fn(() => rpcThenable)
  const chain = makeChainWithResult(chainResult)
  const from = vi.fn(() => chain)
  const client = { from, rpc } as unknown as SupabaseClient<Database>
  return { repo: new SupabaseRepository(client), rpc, from, chain }
}

const NOW = '2026-01-01T00:00:00.000Z'
const OWNER_ID = '11111111-1111-4111-8111-111111111111'
const TOURNAMENT_ID = '22222222-2222-4222-8222-222222222222'
const TEAM_A_ID = '33333333-3333-4333-8333-333333333333'
const TEAM_B_ID = '44444444-4444-4444-8444-444444444444'
const MATCH_ID = '55555555-5555-4555-8555-555555555555'
const MEMBER_ID = '66666666-6666-4666-8666-666666666666'
const INVITEE_USER_ID = '77777777-7777-4777-8777-777777777777'

function makeMemberRow() {
  return {
    id: MEMBER_ID,
    tournament_id: TOURNAMENT_ID,
    user_id: INVITEE_USER_ID,
    created_at: NOW,
    updated_at: NOW,
  }
}

function makeTournamentRow(): TournamentRow {
  return {
    id: TOURNAMENT_ID,
    name: 'Tournoi',
    date: '2026-05-10',
    location: null,
    description: null,
    format: 'round_robin' as const,
    status: 'draft' as const,
    visibility: 'private' as const,
    owner_id: OWNER_ID,
    created_at: NOW,
    updated_at: NOW,
    completed_at: null,
    final_bracket_size: null,
  }
}

function makeTournamentDomain(): Tournament {
  return {
    id: TOURNAMENT_ID,
    name: 'Tournoi',
    date: '2026-05-10',
    format: 'round_robin',
    status: 'draft',
    visibility: 'private',
    ownerId: OWNER_ID,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function makeTeamPlayerRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '88888888-8888-4888-8888-888888888888',
    team_id: TEAM_A_ID,
    tournament_id: TOURNAMENT_ID,
    user_id: null,
    display_name: 'Alice',
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  }
}

// teams est toujours lu avec l'embed team_players(*).
function makeTeamRow() {
  return {
    id: TEAM_A_ID,
    tournament_id: TOURNAMENT_ID,
    name: 'Les Boulistes',
    created_at: NOW,
    updated_at: NOW,
    team_players: [makeTeamPlayerRow()],
  }
}

function makeMatchRow() {
  return {
    id: MATCH_ID,
    tournament_id: TOURNAMENT_ID,
    team_a_id: TEAM_A_ID,
    team_b_id: TEAM_B_ID,
    score_a: null,
    score_b: null,
    winner_id: null,
    status: 'pending' as const,
    round_number: 1,
    stage: 'round_robin',
    pool_number: null,
    teams_in_round: null,
    bracket_position: null,
    is_third_place_match: null,
    created_at: NOW,
    updated_at: NOW,
  }
}

function makeMatchDomain(): TournamentMatch {
  return {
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
}

beforeEach(() => {
  vi.clearAllMocks()
})

// --- Tournaments ---

describe('SupabaseRepository — getAllTournaments', () => {
  it('queries the tournaments table and maps rows to domain objects', async () => {
    const chain = makeChainWithResult({ data: [makeTournamentRow()], error: null })
    const { repo, from } = makeRepoWithChain(chain)

    const tournaments = await repo.getAllTournaments()

    expect(from).toHaveBeenCalledWith('tournaments')
    expect(chain.select).toHaveBeenCalledWith('*')
    expect(tournaments).toHaveLength(1)
    expect(tournaments[0]!.ownerId).toBe(OWNER_ID)
    expect(tournaments[0]!.id).toBe(TOURNAMENT_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'select failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getAllTournaments()).rejects.toThrow('select failed')
  })
})

describe('SupabaseRepository — getTournamentById', () => {
  it('filters by id and returns a single mapped tournament', async () => {
    const chain = makeChainWithResult({ data: makeTournamentRow(), error: null })
    const { repo, from } = makeRepoWithChain(chain)

    const tournament = await repo.getTournamentById(TOURNAMENT_ID)

    expect(from).toHaveBeenCalledWith('tournaments')
    expect(chain.select).toHaveBeenCalledWith('*')
    expect(chain.eq).toHaveBeenCalledWith('id', TOURNAMENT_ID)
    expect(chain.maybeSingle).toHaveBeenCalled()
    expect(tournament?.id).toBe(TOURNAMENT_ID)
  })

  it('returns undefined when no tournament matches', async () => {
    const chain = makeChainWithResult({ data: null, error: null })
    const { repo } = makeRepoWithChain(chain)

    expect(await repo.getTournamentById('does-not-exist')).toBeUndefined()
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'lookup failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getTournamentById('any')).rejects.toThrow('lookup failed')
  })
})

describe('SupabaseRepository — createTournament', () => {
  it('inserts the tournament with the mapped Insert payload', async () => {
    const chain = makeChainWithResult({ data: null, error: null })
    const { repo, from } = makeRepoWithChain(chain)

    await repo.createTournament(makeTournamentDomain())

    expect(from).toHaveBeenCalledWith('tournaments')
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: TOURNAMENT_ID,
        owner_id: OWNER_ID,
        name: 'Tournoi',
        format: 'round_robin',
        status: 'draft',
        visibility: 'private',
      }),
    )
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'insert failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.createTournament(makeTournamentDomain())).rejects.toThrow('insert failed')
  })
})

// Chaque écriture n'envoie que sa colonne. Renvoyer aussi le statut local
// depuis un écran périmé rouvrirait un tournoi Terminé.
describe.each([
  {
    method: 'updateTournamentVisibility',
    write: (repo: SupabaseRepository) => repo.updateTournamentVisibility(TOURNAMENT_ID, 'public'),
    expectedColumns: { visibility: 'public' },
  },
  {
    method: 'completeTournament',
    write: (repo: SupabaseRepository) => repo.completeTournament(TOURNAMENT_ID),
    expectedColumns: { status: 'completed' },
  },
  {
    method: 'reopenTournament',
    write: (repo: SupabaseRepository) => repo.reopenTournament(TOURNAMENT_ID),
    expectedColumns: { status: 'in_progress' },
  },
  {
    method: 'updateTournamentDetails',
    write: (repo: SupabaseRepository) =>
      repo.updateTournamentDetails(TOURNAMENT_ID, { name: 'Tournoi de Noël', date: '2026-12-27' }),
    // Lieu et description vidés : null, pas absents.
    expectedColumns: {
      name: 'Tournoi de Noël',
      date: '2026-12-27',
      location: null,
      description: null,
    },
  },
])('SupabaseRepository — $method', ({ write, expectedColumns }) => {
  it('sends only its own column and targets the row by id', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo, from } = makeRepoWithChain(chain)

    await write(repo)

    expect(from).toHaveBeenCalledWith('tournaments')
    expect(chain.update).toHaveBeenCalledTimes(1)
    expect(chain.update).toHaveBeenCalledWith(expectedColumns, { count: 'exact' })
    expect(chain.eq).toHaveBeenCalledWith('id', TOURNAMENT_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'update failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(write(repo)).rejects.toThrow('update failed')
  })

  // Une règle d'accès qui refuse ne lève pas : la base répond « succès,
  // zéro ligne ». Un compte absent n'est pas non plus un signal de succès.
  it.each([0, null])('throws WriteRefusedError(update_refused) when the row count is %s', async (count) => {
    const chain = makeChainWithResult({ data: null, error: null, count })
    const { repo } = makeRepoWithChain(chain)

    const refusal = write(repo)
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'update_refused' })
  })
})

describe('SupabaseRepository — reopenTournament, status', () => {
  it('targets completed tournaments only', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo } = makeRepoWithChain(chain)

    await repo.reopenTournament(TOURNAMENT_ID)

    expect(chain.eq).toHaveBeenCalledWith('status', 'completed')
  })
})

describe('SupabaseRepository — updateTournamentDetails, format', () => {
  const DETAILS = { name: 'Tournoi de Noël', date: '2026-12-27', location: 'Parc' }

  it('targets drafts only when the format changes', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo } = makeRepoWithChain(chain)

    await repo.updateTournamentDetails(TOURNAMENT_ID, { ...DETAILS, format: 'pools' })

    expect(chain.update).toHaveBeenCalledWith(
      { ...DETAILS, description: null, format: 'pools' },
      { count: 'exact' },
    )
    expect(chain.eq).toHaveBeenCalledWith('status', 'draft')
  })

  it('does not depend on the status otherwise', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo } = makeRepoWithChain(chain)

    await repo.updateTournamentDetails(TOURNAMENT_ID, DETAILS)

    expect(chain.eq).not.toHaveBeenCalledWith('status', 'draft')
  })
})

describe('SupabaseRepository — deleteTournament', () => {
  it('deletes the row by id (cascade handled by DB)', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo, from } = makeRepoWithChain(chain)

    await repo.deleteTournament(TOURNAMENT_ID)

    expect(from).toHaveBeenCalledWith('tournaments')
    expect(chain.delete).toHaveBeenCalledWith({ count: 'exact' })
    expect(chain.eq).toHaveBeenCalledWith('id', TOURNAMENT_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'delete failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.deleteTournament('any')).rejects.toThrow('delete failed')
  })

  // Zéro ligne sur une suppression : refusée par une règle d'accès OU déjà
  // disparue — indistinguable ici, et jamais un succès.
  it('throws WriteRefusedError(nothing_deleted) when no row was affected', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 0 })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.deleteTournament(TOURNAMENT_ID)
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'nothing_deleted' })
  })

  it('throws WriteRefusedError when the row count is missing (no success signal)', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: null })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.deleteTournament(TOURNAMENT_ID)
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'nothing_deleted' })
  })
})

describe('SupabaseRepository — getPublicTournament', () => {
  it('reads everything in one call, without owner nor account', async () => {
    const { owner_id: _ownerId, completed_at: _completedAt, ...publicTournamentRow } = makeTournamentRow()
    const { team_players: _teamPlayers, ...teamRow } = makeTeamRow()
    const { repo, rpc, from } = makeRepoWithRpcResult({
      data: {
        tournament: publicTournamentRow,
        teams: [{ ...teamRow, players: [{ id: 'player-1', display_name: 'Alice' }] }],
        matches: [makeMatchRow()],
        pool_teams: [],
      },
      error: null,
    })

    const content = await repo.getPublicTournament(TOURNAMENT_ID)

    expect(rpc).toHaveBeenCalledWith('get_public_tournament', { p_tournament_id: TOURNAMENT_ID })
    expect(from).not.toHaveBeenCalled()
    expect(content?.tournament).toMatchObject({ id: TOURNAMENT_ID, name: 'Tournoi' })
    expect(content?.tournament).not.toHaveProperty('ownerId')
    expect(content?.teams[0]!.players).toMatchObject([
      { id: 'player-1', userId: null, displayNameSnapshot: 'Alice' },
    ])
    expect(content?.matches).toHaveLength(1)
    expect(content?.pools).toEqual([])
  })

  it('returns undefined for a private or unknown tournament', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: null })
    expect(await repo.getPublicTournament(TOURNAMENT_ID)).toBeUndefined()
  })

  it('throws when Supabase returns an error', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: { message: 'rpc failed' } })
    await expect(repo.getPublicTournament('any')).rejects.toThrow('rpc failed')
  })
})

// --- Suivi en direct ---

type FakeChannel = {
  announceChange: () => void
  announceStatus: (status: string) => void
}

function makeRepoWithRealtime(removeChannel: () => Promise<string>) {
  const openedChannels: FakeChannel[] = []
  const channel = vi.fn(() => {
    const fakeChannel: FakeChannel = {
      announceChange: () => undefined,
      announceStatus: () => undefined,
    }
    const builder = {
      on: vi.fn((_type: string, _filter: object, onSignal: () => void) => {
        fakeChannel.announceChange = onSignal
        return builder
      }),
      subscribe: vi.fn((onStatus: (status: string) => void) => {
        fakeChannel.announceStatus = onStatus
        return builder
      }),
    }
    openedChannels.push(fakeChannel)
    return builder
  })
  const client = {
    channel,
    removeChannel: vi.fn(removeChannel),
    realtime: { setAuth: vi.fn(async () => undefined) },
  }
  const repo = new SupabaseRepository(client as unknown as SupabaseClient<Database>)
  return { repo, client, openedChannels }
}

describe('SupabaseRepository — followTournament', () => {
  it('opens the private channel of the tournament with the user token', async () => {
    const { repo, client, openedChannels } = makeRepoWithRealtime(async () => 'ok')
    repo.followTournament(TOURNAMENT_ID, vi.fn())

    await vi.waitFor(() => expect(openedChannels).toHaveLength(1))
    expect(client.realtime.setAuth).toHaveBeenCalledOnce()
    expect(client.channel).toHaveBeenCalledWith(
      `tournament:${TOURNAMENT_ID}`,
      { config: { private: true } },
    )
  })

  it('calls back on a signal and on every connection, not on a lost one', async () => {
    const { repo, openedChannels } = makeRepoWithRealtime(async () => 'ok')
    const onChange = vi.fn()
    repo.followTournament(TOURNAMENT_ID, onChange)
    await vi.waitFor(() => expect(openedChannels).toHaveLength(1))

    openedChannels[0]!.announceStatus('SUBSCRIBED')
    openedChannels[0]!.announceChange()
    openedChannels[0]!.announceStatus('CHANNEL_ERROR')
    openedChannels[0]!.announceStatus('SUBSCRIBED')

    expect(onChange).toHaveBeenCalledTimes(3)
  })

  it('opens nothing when stopped before the connection starts', async () => {
    const { repo, client } = makeRepoWithRealtime(async () => 'ok')
    const stopFollowing = repo.followTournament(TOURNAMENT_ID, vi.fn())
    stopFollowing()

    await vi.waitFor(() => expect(client.realtime.setAuth).toHaveBeenCalled())
    await Promise.resolve()
    expect(client.channel).not.toHaveBeenCalled()
  })

  it('waits for the previous channel to close before opening the next one', async () => {
    let finishClosing: (status: string) => void = () => undefined
    const { repo, openedChannels } = makeRepoWithRealtime(
      () => new Promise((resolve) => { finishClosing = resolve }),
    )
    const stopFollowing = repo.followTournament(TOURNAMENT_ID, vi.fn())
    await vi.waitFor(() => expect(openedChannels).toHaveLength(1))

    stopFollowing()
    repo.followTournament(TOURNAMENT_ID, vi.fn())
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(openedChannels).toHaveLength(1)

    finishClosing('ok')
    await vi.waitFor(() => expect(openedChannels).toHaveLength(2))
  })
})

// --- Teams ---

describe('SupabaseRepository — getTeamsByTournament', () => {
  it('filters by tournament_id and maps rows', async () => {
    const chain = makeChainWithResult({ data: [makeTeamRow()], error: null })
    const { repo, from } = makeRepoWithChain(chain)

    const teams = await repo.getTeamsByTournament(TOURNAMENT_ID)

    expect(from).toHaveBeenCalledWith('teams')
    expect(chain.select).toHaveBeenCalledWith('*, team_players(*, tournament_invitations(user_id))')
    expect(chain.eq).toHaveBeenCalledWith('tournament_id', TOURNAMENT_ID)
    expect(teams).toHaveLength(1)
    expect(teams[0]!.tournamentId).toBe(TOURNAMENT_ID)
    expect(teams[0]!.players).toHaveLength(1)
    expect(teams[0]!.players[0]!.displayNameSnapshot).toBe('Alice')
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'teams failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getTeamsByTournament('any')).rejects.toThrow('teams failed')
  })
})

describe('SupabaseRepository — createTeam', () => {
  it('calls the RPC with mapped players and refetches the full team', async () => {
    const { repo, rpc, from, chain } = makeRepoWithRpcAndChain(
      { data: TEAM_A_ID, error: null },
      { data: makeTeamRow(), error: null },
    )

    const team = await repo.createTeam(TOURNAMENT_ID, 'Les Boulistes', [
      { userId: null, displayName: 'Alice' },
      { userId: INVITEE_USER_ID, displayName: 'Bob' },
    ])

    expect(rpc).toHaveBeenCalledWith('create_team_with_players', {
      p_tournament_id: TOURNAMENT_ID,
      p_name: 'Les Boulistes',
      p_players: [
        { user_id: null, display_name: 'Alice' },
        { user_id: INVITEE_USER_ID, display_name: 'Bob' },
      ],
    })
    // Refetch ciblé de l'équipe complète.
    expect(from).toHaveBeenCalledWith('teams')
    expect(chain.select).toHaveBeenCalledWith('*, team_players(*, tournament_invitations(user_id))')
    expect(chain.eq).toHaveBeenCalledWith('id', TEAM_A_ID)
    expect(chain.single).toHaveBeenCalled()
    expect(team.id).toBe(TEAM_A_ID)
    expect(team.players).toHaveLength(1)
  })

  it('throws TeamError with the code raised by the RPC', async () => {
    const { repo } = makeRepoWithRpcAndChain(
      { data: null, error: { message: 'not_owner', code: 'P0001' } },
      { data: null, error: null },
    )

    const refusal = repo.createTeam(TOURNAMENT_ID, 'X', [{ userId: null, displayName: 'A' }])
    await expect(refusal).rejects.toBeInstanceOf(TeamError)
    await expect(refusal).rejects.toMatchObject({ code: 'not_owner' })
  })

  it('throws TeamError(team_name_taken) on a team name conflict', async () => {
    const { repo } = makeRepoWithRpcAndChain(
      {
        data: null,
        error: {
          message: 'duplicate key value violates unique constraint "teams_unique_name_per_tournament"',
          code: '23505',
        },
      },
      { data: null, error: null },
    )

    const refusal = repo.createTeam(TOURNAMENT_ID, 'X', [{ userId: null, displayName: 'A' }])
    await expect(refusal).rejects.toBeInstanceOf(TeamError)
    await expect(refusal).rejects.toMatchObject({ code: 'team_name_taken' })
  })

  it('throws when the RPC returns a null team id', async () => {
    const { repo } = makeRepoWithRpcAndChain(
      { data: null, error: null },
      { data: null, error: null },
    )

    await expect(
      repo.createTeam(TOURNAMENT_ID, 'X', [{ userId: null, displayName: 'A' }]),
    ).rejects.toThrow('create_team_with_players returned null')
  })
})

describe('SupabaseRepository — updateTeam', () => {
  it('calls the RPC with team id + mapped players and refetches', async () => {
    const { repo, rpc, chain } = makeRepoWithRpcAndChain(
      { data: TEAM_A_ID, error: null },
      { data: makeTeamRow(), error: null },
    )

    const team = await repo.updateTeam(TEAM_A_ID, 'Renommée', [
      { userId: null, displayName: 'Alice' },
    ])

    expect(rpc).toHaveBeenCalledWith('update_team_with_players', {
      p_team_id: TEAM_A_ID,
      p_name: 'Renommée',
      p_players: [{ user_id: null, display_name: 'Alice' }],
    })
    expect(chain.eq).toHaveBeenCalledWith('id', TEAM_A_ID)
    expect(team.id).toBe(TEAM_A_ID)
  })

  it('throws TeamError with the code raised by the RPC', async () => {
    const { repo } = makeRepoWithRpcAndChain(
      { data: null, error: { message: 'team_not_found', code: 'P0001' } },
      { data: null, error: null },
    )

    const refusal = repo.updateTeam(TEAM_A_ID, 'X', [{ userId: null, displayName: 'A' }])
    await expect(refusal).rejects.toBeInstanceOf(TeamError)
    await expect(refusal).rejects.toMatchObject({ code: 'team_not_found' })
  })
})

describe('SupabaseRepository — deleteTeam', () => {
  it('deletes the team by id (cascade handled by DB)', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo, from } = makeRepoWithChain(chain)

    await repo.deleteTeam(TEAM_A_ID)

    expect(from).toHaveBeenCalledWith('teams')
    expect(chain.delete).toHaveBeenCalledWith({ count: 'exact' })
    expect(chain.eq).toHaveBeenCalledWith('id', TEAM_A_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'team delete failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.deleteTeam('any')).rejects.toThrow('team delete failed')
  })

  // Tournoi terminé ailleurs, équipe déjà supprimée, non-propriétaire : la
  // règle d'accès filtre en silence — zéro ligne, jamais un succès.
  it('throws WriteRefusedError(nothing_deleted) when no row was affected', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 0 })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.deleteTeam(TEAM_A_ID)
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'nothing_deleted' })
  })

  it('throws WriteRefusedError when the row count is missing (no success signal)', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: null })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.deleteTeam(TEAM_A_ID)
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'nothing_deleted' })
  })
})

// --- Matches ---

describe('SupabaseRepository — getMatchesByTournament', () => {
  it('filters by tournament_id and maps rows', async () => {
    const chain = makeChainWithResult({ data: [makeMatchRow()], error: null })
    const { repo, from } = makeRepoWithChain(chain)

    const matches = await repo.getMatchesByTournament(TOURNAMENT_ID)

    expect(from).toHaveBeenCalledWith('tournament_matches')
    expect(chain.select).toHaveBeenCalledWith('*')
    expect(chain.eq).toHaveBeenCalledWith('tournament_id', TOURNAMENT_ID)
    expect(chain.order.mock.calls).toEqual([['created_at'], ['id']])
    expect(matches).toHaveLength(1)
    expect(matches[0]!.roundNumber).toBe(1)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'matches failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getMatchesByTournament('any')).rejects.toThrow('matches failed')
  })
})

describe('SupabaseRepository — updateMatch', () => {
  it('updates only score/outcome columns and targets the row by id', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo, from } = makeRepoWithChain(chain)

    await repo.updateMatch(makeMatchDomain())

    expect(from).toHaveBeenCalledWith('tournament_matches')
    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({
        score_a: null,
        score_b: null,
        winner_id: null,
        status: 'pending',
      }),
      { count: 'exact' },
    )
    expect(chain.eq).toHaveBeenCalledWith('id', MATCH_ID)
    // Colonnes structurelles / pilotées par la DB jamais émises.
    const updatePayload = chain.update.mock.calls[0]![0] as Record<string, unknown>
    expect(updatePayload).not.toHaveProperty('id')
    expect(updatePayload).not.toHaveProperty('tournament_id')
    expect(updatePayload).not.toHaveProperty('round_number')
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'match update failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.updateMatch(makeMatchDomain())).rejects.toThrow('match update failed')
  })

  // Le score fantôme : un onglet périmé sur un tournoi terminé ailleurs — la
  // règle de gel filtre l'UPDATE en silence. Zéro ligne = refus, jamais un
  // succès que l'écran afficherait.
  it('throws WriteRefusedError(update_refused) when no row was affected', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 0 })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.updateMatch(makeMatchDomain())
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'update_refused' })
  })

  it('throws WriteRefusedError when the row count is missing (no success signal)', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: null })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.updateMatch(makeMatchDomain())
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'update_refused' })
  })
})

describe('SupabaseRepository — startTournament', () => {
  it('calls the start_tournament RPC once with the tournament id and the mapped batch, and writes no table directly', async () => {
    const { repo, rpc, from } = makeRepoWithRpcResult({ data: null, error: null })
    const firstMatch = makeMatchDomain()
    const secondMatch: TournamentMatch = { ...firstMatch, id: 'other', roundNumber: 2 }

    await expect(repo.startTournament(TOURNAMENT_ID, [firstMatch, secondMatch])).resolves.toBeUndefined()

    // L'égalité profonde refuse toute clé en trop dans le lot : ni score, ni
    // vainqueur, ni statut, ni tournament_id (premier argument).
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('start_tournament', {
      p_tournament_id: TOURNAMENT_ID,
      p_matches: [
        { id: MATCH_ID, team_a_id: TEAM_A_ID, team_b_id: TEAM_B_ID, round_number: 1 },
        { id: 'other', team_a_id: TEAM_A_ID, team_b_id: TEAM_B_ID, round_number: 2 },
      ],
    })
    expect(from).not.toHaveBeenCalled()
  })

  it.each([
    'not_authenticated',
    'not_owner',
    'tournament_not_draft',
    'not_enough_teams',
    'matches_already_generated',
    'invalid_matches',
    'incomplete_matches',
  ] as const)('throws StartTournamentError(%s) when the RPC raises that code', async (code) => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: { message: code, code: 'P0001' } })

    const refusal = repo.startTournament(TOURNAMENT_ID, [makeMatchDomain()])
    await expect(refusal).rejects.toBeInstanceOf(StartTournamentError)
    await expect(refusal).rejects.toMatchObject({ code })
  })

  it('throws StartTournamentError(unknown) on an unrecognized error message, never a raw Error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'new row violates row-level security policy', code: '42501' },
    })

    const refusal = repo.startTournament(TOURNAMENT_ID, [makeMatchDomain()])
    await expect(refusal).rejects.toBeInstanceOf(StartTournamentError)
    await expect(refusal).rejects.toMatchObject({ code: 'unknown' })
  })

  it('throws StartTournamentError(unknown) when the error carries no message at all, never a TypeError', async () => {
    // Hors PostgREST (passerelle en panne, corps 502 `{"error": …}`), le
    // client ne rejette pas : il rend le corps tel quel, sans `message`. Le
    // cast reproduit cette forme que le type de test n'exprime pas.
    const { repo } = makeRepoWithRpcResult({ data: null, error: {} as { message: string } })

    const refusal = repo.startTournament(TOURNAMENT_ID, [makeMatchDomain()])
    await expect(refusal).rejects.toBeInstanceOf(StartTournamentError)
    await expect(refusal).rejects.toMatchObject({ code: 'unknown' })
  })
})

describe('SupabaseRepository — startPoolTournament', () => {
  const POOLS = [
    { poolNumber: 1, teamIds: ['c', 'a', 'b'] },
    { poolNumber: 2, teamIds: ['f', 'd', 'e'] },
  ]
  const poolMatch: TournamentMatch = { ...makeMatchDomain(), stage: 'pool', poolNumber: 1 }

  it('sends the draw, the bracket size and the matches in a single RPC call', async () => {
    const { repo, rpc, from } = makeRepoWithRpcResult({ data: null, error: null })

    await expect(
      repo.startPoolTournament(TOURNAMENT_ID, POOLS, 4, [poolMatch]),
    ).resolves.toBeUndefined()

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('start_pool_tournament', {
      p_tournament_id: TOURNAMENT_ID,
      p_pools: [['c', 'a', 'b'], ['f', 'd', 'e']],
      p_final_bracket_size: 4,
      p_matches: [
        { id: MATCH_ID, team_a_id: TEAM_A_ID, team_b_id: TEAM_B_ID, round_number: 1 },
      ],
    })
    expect(from).not.toHaveBeenCalled()
  })

  it.each([
    ['wrong_tournament_format', 'wrong_tournament_format'],
    ['invalid_bracket_size', 'invalid_bracket_size'],
    ['invalid_pools', 'invalid_pools'],
    ['incomplete_pools', 'incomplete_pools'],
    ['connection reset', 'unknown'],
  ])('turns the message "%s" into StartTournamentError(%s)', async (message, code) => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: { message } })

    const refusal = repo.startPoolTournament(TOURNAMENT_ID, POOLS, 4, [poolMatch])
    await expect(refusal).rejects.toBeInstanceOf(StartTournamentError)
    await expect(refusal).rejects.toMatchObject({ code })
  })
})

describe('SupabaseRepository — phase finale', () => {
  const firstRoundMatch: TournamentMatch = {
    ...makeMatchDomain(),
    stage: 'final_phase',
    bracketPlace: { teamsInRound: 4, position: 1, isThirdPlaceMatch: false },
  }

  it('starts it with the first round, in a single RPC call', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: null })

    await repo.startFinalPhase(TOURNAMENT_ID, [firstRoundMatch])

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('start_final_phase', {
      p_tournament_id: TOURNAMENT_ID,
      p_matches: [{ id: MATCH_ID, team_a_id: TEAM_A_ID, team_b_id: TEAM_B_ID, bracket_position: 1 }],
    })
  })

  it('cancels it through its RPC', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: null })

    await repo.cancelFinalPhase(TOURNAMENT_ID)

    expect(rpc).toHaveBeenCalledWith('cancel_final_phase', { p_tournament_id: TOURNAMENT_ID })
  })

  it.each([
    ['wrong_qualified_teams', 'wrong_qualified_teams'],
    ['connection reset', 'unknown'],
  ])('turns the RPC message "%s" into FinalPhaseError(%s)', async (message, code) => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: { message } })

    for (const refusal of [
      repo.startFinalPhase(TOURNAMENT_ID, [firstRoundMatch]),
      repo.cancelFinalPhase(TOURNAMENT_ID),
    ]) {
      await expect(refusal).rejects.toBeInstanceOf(FinalPhaseError)
      await expect(refusal).rejects.toMatchObject({ code })
    }
  })

  it('types the locks met by a direct write: a score, or the end of the tournament', async () => {
    const lockedScore = makeChainWithResult({ data: null, error: { message: 'next_match_has_score' } })
    await expect(makeRepoWithChain(lockedScore).repo.updateMatch(firstRoundMatch))
      .rejects.toMatchObject({ name: 'FinalPhaseError', code: 'next_match_has_score' })

    const missingFinal = makeChainWithResult({ data: null, error: { message: 'final_phase_not_completed' } })
    await expect(makeRepoWithChain(missingFinal).repo.completeTournament(TOURNAMENT_ID))
      .rejects.toMatchObject({ name: 'FinalPhaseError', code: 'final_phase_not_completed' })

    const missingScore = makeChainWithResult({ data: null, error: { message: 'matches_not_completed' } })
    await expect(makeRepoWithChain(missingScore).repo.completeTournament(TOURNAMENT_ID))
      .rejects.toMatchObject({ name: 'FinalPhaseError', code: 'matches_not_completed' })
  })
})

describe('SupabaseRepository — getPoolsByTournament', () => {
  it('reads the draw of the tournament', async () => {
    const chain = makeChainWithResult({
      data: [{ team_id: TEAM_A_ID, tournament_id: TOURNAMENT_ID, pool_number: 1, draw_position: 1 }],
      error: null,
    })
    const { repo, from } = makeRepoWithChain(chain)

    await expect(repo.getPoolsByTournament(TOURNAMENT_ID))
      .resolves.toEqual([{ poolNumber: 1, teamIds: [TEAM_A_ID] }])
    expect(from).toHaveBeenCalledWith('tournament_pool_teams')
    expect(chain.eq).toHaveBeenCalledWith('tournament_id', TOURNAMENT_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({ data: null, error: { message: 'pools failed' } })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getPoolsByTournament('any')).rejects.toThrow('pools failed')
  })
})

// --- Tournament members ---

describe('SupabaseRepository — getMembersByTournament', () => {
  it('filters by tournament_id and maps rows', async () => {
    const chain = makeChainWithResult({ data: [makeMemberRow()], error: null })
    const { repo, from } = makeRepoWithChain(chain)

    const members = await repo.getMembersByTournament(TOURNAMENT_ID)

    expect(from).toHaveBeenCalledWith('tournament_members')
    expect(chain.select).toHaveBeenCalledWith('*')
    expect(chain.eq).toHaveBeenCalledWith('tournament_id', TOURNAMENT_ID)
    expect(members).toHaveLength(1)
    expect(members[0]!.id).toBe(MEMBER_ID)
    expect(members[0]!.tournamentId).toBe(TOURNAMENT_ID)
    expect(members[0]!.userId).toBe(INVITEE_USER_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: { message: 'members lookup failed' },
    })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getMembersByTournament('any')).rejects.toThrow(
      'members lookup failed',
    )
  })
})

describe('SupabaseRepository — getMyMemberships', () => {
  it('filters by user_id and maps rows', async () => {
    const chain = makeChainWithResult({ data: [makeMemberRow()], error: null })
    const { repo, from } = makeRepoWithChain(chain)

    const memberships = await repo.getMyMemberships(INVITEE_USER_ID)

    expect(from).toHaveBeenCalledWith('tournament_members')
    expect(chain.select).toHaveBeenCalledWith('*')
    expect(chain.eq).toHaveBeenCalledWith('user_id', INVITEE_USER_ID)
    expect(memberships).toHaveLength(1)
    expect(memberships[0]!.userId).toBe(INVITEE_USER_ID)
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: { message: 'memberships lookup failed' },
    })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.getMyMemberships('any')).rejects.toThrow(
      'memberships lookup failed',
    )
  })
})

describe('SupabaseRepository — inviteMemberByDisplayName', () => {
  it('calls rpc(invite_tournament_member_by_display_name) with the provided tournament id and display name and maps the inserted row', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({
      data: makeMemberRow(),
      error: null,
    })

    const inserted = await repo.inviteMemberByDisplayName(
      TOURNAMENT_ID,
      'Bob',
    )

    expect(rpc).toHaveBeenCalledWith(
      'invite_tournament_member_by_display_name',
      {
        p_tournament_id: TOURNAMENT_ID,
        p_display_name: 'Bob',
      },
    )
    expect(inserted).toEqual<TournamentInvitation>({
      id: MEMBER_ID,
      tournamentId: TOURNAMENT_ID,
      userId: INVITEE_USER_ID,
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('passes the display name through without normalisation (DB does lower(trim))', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({
      data: makeMemberRow(),
      error: null,
    })

    await repo.inviteMemberByDisplayName(TOURNAMENT_ID, '  Bob  ')

    expect(rpc).toHaveBeenCalledWith(
      'invite_tournament_member_by_display_name',
      {
        p_tournament_id: TOURNAMENT_ID,
        p_display_name: '  Bob  ',
      },
    )
  })

  it.each([
    'display_name_not_found',
    'already_member',
    'already_invited',
    'player_blocked',
    'player_unavailable',
    'self_invite',
    'not_owner',
    'not_authenticated',
    'tournament_completed',
  ] as const)(
    'throws InviteMemberError(%s) when rpc error message contains the code',
    async (code) => {
      const { repo } = makeRepoWithRpcResult({
        data: null,
        error: { message: `error: ${code} raised by RPC` },
      })

      let caught: unknown = null
      try {
        await repo.inviteMemberByDisplayName(TOURNAMENT_ID, 'Bob')
      }
      catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(InviteMemberError)
      expect((caught as InviteMemberError).code).toBe(code)
    },
  )

  it('throws InviteMemberError(unknown) when rpc error message is unrecognized', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'connection reset by peer' },
    })

    let caught: unknown = null
    try {
      await repo.inviteMemberByDisplayName(TOURNAMENT_ID, 'Bob')
    }
    catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(InviteMemberError)
    expect((caught as InviteMemberError).code).toBe('unknown')
  })

  it('throws InviteMemberError(unknown) when rpc returns null data without error', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: null })

    let caught: unknown = null
    try {
      await repo.inviteMemberByDisplayName(TOURNAMENT_ID, 'Bob')
    }
    catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(InviteMemberError)
    expect((caught as InviteMemberError).code).toBe('unknown')
  })
})

describe('SupabaseRepository — removeMember', () => {
  it('calls the remove_tournament_member RPC with the member id', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: null })

    await repo.removeMember(MEMBER_ID)

    expect(rpc).toHaveBeenCalledWith('remove_tournament_member', {
      p_member_id: MEMBER_ID,
    })
  })

  it.each([
    'member_in_team',
    'not_owner',
    'tournament_completed',
    'not_authenticated',
  ] as const)(
    'throws InviteMemberError(%s) when the RPC raises that code',
    async (code) => {
      const { repo } = makeRepoWithRpcResult({
        data: null,
        error: { message: `error: ${code} raised by RPC` },
      })

      let caught: unknown = null
      try {
        await repo.removeMember(MEMBER_ID)
      }
      catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(InviteMemberError)
      expect((caught as InviteMemberError).code).toBe(code)
    },
  )

  it('throws InviteMemberError(unknown) when the error carries no message, never a TypeError', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: {} as { message: string } })

    const refusal = repo.removeMember('member-id')
    await expect(refusal).rejects.toBeInstanceOf(InviteMemberError)
    await expect(refusal).rejects.toMatchObject({ code: 'unknown' })
  })

  it('throws InviteMemberError(unknown) for an unrecognized RPC error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'connection reset by peer' },
    })

    let caught: unknown = null
    try {
      await repo.removeMember(MEMBER_ID)
    }
    catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(InviteMemberError)
    expect((caught as InviteMemberError).code).toBe('unknown')
  })
})

// --- Profiles ---

function makeProfileRow(overrides: Partial<{ id: string, display_name: string }> = {}) {
  return {
    id: overrides.id ?? OWNER_ID,
    display_name: overrides.display_name ?? 'Alice',
    created_at: NOW,
    updated_at: NOW,
  }
}

describe('SupabaseRepository — getMyProfile', () => {
  it('calls rpc(get_my_profile) without arguments and splits the row into profile + visibility', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({
      data: [{ ...makeProfileRow(), visibility: 'private', confirmed_at: null }],
      error: null,
    })

    const myProfile = await repo.getMyProfile()

    expect(rpc).toHaveBeenCalledWith('get_my_profile')
    expect(myProfile).toEqual({
      profile: { id: OWNER_ID, displayName: 'Alice', createdAt: NOW, updatedAt: NOW },
      visibility: 'private',
      isConfirmed: false,
    })
  })

  it('returns undefined when the RPC yields no row (missing profiles row)', async () => {
    const { repo } = makeRepoWithRpcResult({ data: [], error: null })

    expect(await repo.getMyProfile()).toBeUndefined()
  })

  it('returns undefined when data is null without error', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: null })

    expect(await repo.getMyProfile()).toBeUndefined()
  })

  it('throws when Supabase returns an error (not_authenticated relayed as a plain Error)', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'not_authenticated' },
    })

    await expect(repo.getMyProfile()).rejects.toThrow('not_authenticated')
  })
})

describe('SupabaseRepository — confirmMyProfile', () => {
  it('sends the display name and the visibility together', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: null })

    await repo.confirmMyProfile('Alice', 'private')

    expect(rpc).toHaveBeenCalledWith('confirm_my_profile', {
      p_display_name: 'Alice',
      p_visibility: 'private',
    })
  })

  it('throws a typed ProfileError when the display name is taken', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'display_name_taken' },
    })

    const refusal = repo.confirmMyProfile('Alice', 'private')
    await expect(refusal).rejects.toBeInstanceOf(ProfileError)
    await expect(refusal).rejects.toMatchObject({ code: 'display_name_taken' })
  })

  it('relays any other error as a plain Error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'connection reset by peer' },
    })

    await expect(repo.confirmMyProfile('Alice', 'private')).rejects.toThrow('connection reset by peer')
  })
})

describe('SupabaseRepository — deleteMyAccount', () => {
  it('calls the RPC without naming an account', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: null })

    await repo.deleteMyAccount()

    expect(rpc).toHaveBeenCalledWith('delete_my_account')
  })

  it('relays an error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'not_authenticated' },
    })

    await expect(repo.deleteMyAccount()).rejects.toThrow('not_authenticated')
  })
})

describe('SupabaseRepository — updateMyProfileVisibility', () => {
  it('updates visibility for the given user with an exact row count and NEVER selects back', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 1 })
    const { repo, from } = makeRepoWithChain(chain)

    await repo.updateMyProfileVisibility(OWNER_ID, 'private')

    expect(from).toHaveBeenCalledWith('profiles')
    expect(chain.update).toHaveBeenCalledWith({ visibility: 'private' }, { count: 'exact' })
    expect(chain.eq).toHaveBeenCalledWith('id', OWNER_ID)
    // RETURNING lirait la colonne masquée (42501) : aucun select, jamais.
    expect(chain.select).not.toHaveBeenCalled()
    expect(chain.single).not.toHaveBeenCalled()
  })

  it('throws WriteRefusedError(update_refused) when no row was affected (RLS no-op) instead of pretending success', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: 0 })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.updateMyProfileVisibility(OWNER_ID, 'private')
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'update_refused' })
  })

  it('throws WriteRefusedError when the count is missing (no success signal at all)', async () => {
    const chain = makeChainWithResult({ data: null, error: null, count: null })
    const { repo } = makeRepoWithChain(chain)

    const refusal = repo.updateMyProfileVisibility(OWNER_ID, 'public')
    await expect(refusal).rejects.toBeInstanceOf(WriteRefusedError)
    await expect(refusal).rejects.toMatchObject({ code: 'update_refused' })
  })

  it('throws when Supabase returns an error', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: { message: 'permission denied for table profiles' },
      count: null,
    })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.updateMyProfileVisibility(OWNER_ID, 'private')).rejects.toThrow(
      'permission denied for table profiles',
    )
  })
})

describe('SupabaseRepository — getProfilesByIds', () => {
  it('returns [] without touching the client when ids is empty', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: [], error: null })

    expect(await repo.getProfilesByIds([])).toEqual([])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('deduplicates ids and never reads the table directly', async () => {
    const { repo, rpc, from } = makeRepoWithRpcResult({
      data: [makeProfileRow({ id: OWNER_ID }), makeProfileRow({ id: INVITEE_USER_ID, display_name: 'Bob' })],
      error: null,
    })

    await repo.getProfilesByIds([OWNER_ID, OWNER_ID, INVITEE_USER_ID])

    expect(rpc).toHaveBeenCalledExactlyOnceWith('get_profiles_by_ids', {
      p_user_ids: [OWNER_ID, INVITEE_USER_ID],
    })
    expect(from).not.toHaveBeenCalled()
  })

  it('maps the returned rows to Profile[]', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: [
        makeProfileRow({ id: OWNER_ID, display_name: 'Alice' }),
        makeProfileRow({ id: INVITEE_USER_ID, display_name: 'Bob' }),
      ],
      error: null,
    })

    const profiles = await repo.getProfilesByIds([OWNER_ID, INVITEE_USER_ID])
    expect(profiles).toEqual([
      { id: OWNER_ID, displayName: 'Alice', createdAt: NOW, updatedAt: NOW },
      { id: INVITEE_USER_ID, displayName: 'Bob', createdAt: NOW, updatedAt: NOW },
    ])
  })

  it('returns [] when data is null (no known id)', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: null })

    expect(await repo.getProfilesByIds([OWNER_ID])).toEqual([])
  })

  it('throws when Supabase returns an error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'profiles batch failed' },
    })

    await expect(repo.getProfilesByIds([OWNER_ID])).rejects.toThrow(
      'profiles batch failed',
    )
  })
})

describe('SupabaseRepository — updateMyProfile', () => {
  it('updates display_name for the given user and returns the mapped row', async () => {
    const chain = makeChainWithResult({
      data: makeProfileRow({ display_name: 'Alice (updated)' }),
      error: null,
    })
    const { repo, from } = makeRepoWithChain(chain)

    const profile = await repo.updateMyProfile(OWNER_ID, 'Alice (updated)')

    expect(from).toHaveBeenCalledWith('profiles')
    expect(chain.update).toHaveBeenCalledWith({ display_name: 'Alice (updated)' })
    expect(chain.eq).toHaveBeenCalledWith('id', OWNER_ID)
    expect(chain.select).toHaveBeenCalled()
    expect(chain.single).toHaveBeenCalled()
    expect(profile).toEqual({
      id: OWNER_ID,
      displayName: 'Alice (updated)',
      createdAt: NOW,
      updatedAt: NOW,
    })
  })

  it('throws when Supabase returns an error (RLS denial or CHECK violation)', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: { message: 'new row violates row-level security policy' },
    })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.updateMyProfile(OWNER_ID, 'X')).rejects.toThrow(
      'new row violates row-level security policy',
    )
  })

  it('throws ProfileError(display_name_taken) on 23505 over the display_name index', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "profiles_display_name_lower_idx"',
      },
    })
    const { repo } = makeRepoWithChain(chain)

    let caught: unknown
    try {
      await repo.updateMyProfile(OWNER_ID, 'Alice')
    }
    catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ProfileError)
    expect((caught as ProfileError).code).toBe('display_name_taken')
  })

  it('throws a generic Error (not ProfileError) on 23505 over a different unique index', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: {
        code: '23505',
        message:
          'duplicate key value violates unique constraint "some_other_unique_idx"',
      },
    })
    const { repo } = makeRepoWithChain(chain)

    let caught: unknown
    try {
      await repo.updateMyProfile(OWNER_ID, 'Alice')
    }
    catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    expect(caught).not.toBeInstanceOf(ProfileError)
  })

  it('throws a generic Error for non-unique-violation Supabase errors', async () => {
    const chain = makeChainWithResult({
      data: null,
      error: { code: 'PGRST116', message: 'some other error' },
    })
    const { repo } = makeRepoWithChain(chain)

    await expect(repo.updateMyProfile(OWNER_ID, 'Alice')).rejects.toThrow(
      'some other error',
    )
    await expect(
      repo.updateMyProfile(OWNER_ID, 'Alice'),
    ).rejects.not.toBeInstanceOf(ProfileError)
  })
})

describe('SupabaseRepository — getUserProfile', () => {
  function makeRawProfileBundle() {
    return {
      profile: {
        id: INVITEE_USER_ID,
        display_name: 'Bob',
        created_at: NOW,
        updated_at: NOW,
      },
      stats: {
        matches_played: 2,
        wins: 1,
        losses: 1,
        points_scored: 20,
        points_conceded: 18,
        tournaments_played: 1,
        tournaments_won: 0,
        podiums: 1,
        last_tournament_at: NOW,
      },
      results: [
        {
          tournament_id: TOURNAMENT_ID,
          tournament_name: 'Tournoi',
          tournament_date: '2026-05-10',
          tournament_completed_at: NOW,
          team_id: TEAM_A_ID,
          team_name: 'Team Bob',
          wins: 1,
          losses: 1,
          points_scored: 20,
          points_conceded: 18,
          final_rank: 2,
          is_winner: false,
          is_podium: true,
          viewer_can_open: true,
          teammates: [{ user_id: OWNER_ID, display_name: 'Alice' }],
        },
      ],
      free_matches: [
        {
          match_id: MATCH_ID,
          played_on: '2026-08-20',
          created_at: NOW,
          score_a: 13,
          score_b: 7,
          side: 'A',
          viewer_can_open: true,
          teammates: [],
          opponents: [{ user_id: null, display_name: 'Marcel' }],
        },
      ],
      free_match_stats: {
        matches_played: 1,
        wins: 1,
        losses: 0,
        points_scored: 13,
        points_conceded: 7,
      },
    }
  }

  it('calls rpc(get_user_profile) with the user id, an explicit viewpoint, and maps the JSON bundle', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({
      data: makeRawProfileBundle(),
      error: null,
    })

    const bundle = await repo.getUserProfile(INVITEE_USER_ID, 'viewer')

    expect(rpc).toHaveBeenCalledWith('get_user_profile', {
      p_user_id: INVITEE_USER_ID,
      p_as_stranger: false,
    })
    expect(bundle).toEqual<UserProfileBundle>({
      kind: 'full',
      profile: {
        id: INVITEE_USER_ID,
        displayName: 'Bob',
        createdAt: NOW,
        updatedAt: NOW,
      },
      stats: {
        matchesPlayed: 2,
        wins: 1,
        losses: 1,
        pointsScored: 20,
        pointsConceded: 18,
        tournamentsPlayed: 1,
        tournamentsWon: 0,
        podiums: 1,
        lastTournamentAt: NOW,
      },
      results: [
        {
          tournamentId: TOURNAMENT_ID,
          tournamentName: 'Tournoi',
          tournamentDate: '2026-05-10',
          tournamentCompletedAt: NOW,
          teamId: TEAM_A_ID,
          teamName: 'Team Bob',
          wins: 1,
          losses: 1,
          pointsScored: 20,
          pointsConceded: 18,
          finalRank: 2,
          isWinner: false,
          isPodium: true,
          viewerCanOpen: true,
          teammates: [{ userId: OWNER_ID, displayName: 'Alice' }],
        },
      ],
      freeMatches: [
        {
          matchId: MATCH_ID,
          playedOn: '2026-08-20',
          createdAt: NOW,
          scoreA: 13,
          scoreB: 7,
          side: 'A',
          viewerCanOpen: true,
          teammates: [],
          opponents: [{ userId: null, displayName: 'Marcel' }],
        },
      ],
      freeMatchStats: {
        matchesPlayed: 1,
        wins: 1,
        losses: 0,
        pointsScored: 13,
        pointsConceded: 7,
      },
    })
  })

  it('asks the base for the stranger composition when the viewpoint is stranger', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({
      data: makeRawProfileBundle(),
      error: null,
    })

    await repo.getUserProfile(INVITEE_USER_ID, 'stranger')

    expect(rpc).toHaveBeenCalledWith('get_user_profile', {
      p_user_id: INVITEE_USER_ID,
      p_as_stranger: true,
    })
  })

  it('maps a restricted answer (private profile, non-friend) to a restricted bundle', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: {
        profile: { id: INVITEE_USER_ID, display_name: 'Bob', created_at: NOW, updated_at: NOW },
        restricted: true,
      },
      error: null,
    })

    expect(await repo.getUserProfile(INVITEE_USER_ID, 'viewer')).toEqual<UserProfileBundle>({
      kind: 'restricted',
      profile: { id: INVITEE_USER_ID, displayName: 'Bob', createdAt: NOW, updatedAt: NOW },
    })
  })

  it('relays not_owner (stranger view of someone else) as a plain Error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'not_owner' },
    })

    await expect(repo.getUserProfile(INVITEE_USER_ID, 'stranger')).rejects.toThrow('not_owner')
  })

  it('relays not_authenticated as a plain Error (no typed error class)', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'not_authenticated' },
    })

    let caught: unknown
    try {
      await repo.getUserProfile(INVITEE_USER_ID, 'viewer')
    }
    catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).message).toBe('not_authenticated')
    expect(caught).not.toBeInstanceOf(InviteMemberError)
    expect(caught).not.toBeInstanceOf(ProfileError)
  })

  it('throws Error(message) on any other RPC error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'network down' },
    })

    await expect(repo.getUserProfile(INVITEE_USER_ID, 'viewer')).rejects.toThrow(
      'network down',
    )
  })

  it('throws when the RPC returns null data without error', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: null })

    await expect(repo.getUserProfile(INVITEE_USER_ID, 'viewer')).rejects.toThrow(
      'get_user_profile returned null',
    )
  })
})
