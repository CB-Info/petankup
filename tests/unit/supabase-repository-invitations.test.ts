import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database.types'
import { InvitationError, InviteMemberError } from '../../app/types'
import { SupabaseRepository } from '../../app/repositories/SupabaseRepository'

// Invitations et retrait, fichier dédié. Même technique de mock que
// supabase-repository-friendship.test.ts.

type RpcResult = { data: unknown, error: { message: string } | null }

function makeRepoWithRpcResult(result: RpcResult) {
  const rpc = vi.fn(async () => result)
  const client = { from: vi.fn(), rpc } as unknown as SupabaseClient<Database>
  return { repo: new SupabaseRepository(client), rpc }
}

const ID = '22222222-2222-4222-8222-222222222222'

describe('getMyInvitations', () => {
  it('maps the tournaments and the free matches', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({
      error: null,
      data: {
        tournaments: [{
          id: 'i1',
          tournament_id: 't1',
          tournament_name: 'Concours',
          date: '2027-04-11',
          location: null,
          status: 'in_progress',
          visibility: 'public',
          organizer_name: 'Marc',
          team_name: null,
        }],
        free_matches: [{
          id: 'i2',
          match_id: 'm1',
          played_on: '2027-04-10',
          score_a: 13,
          score_b: 7,
          visibility: 'private',
          creator_name: null,
          players: [{ side: 'A', display_name: 'Ana' }],
        }],
      },
    })

    expect(await repo.getMyInvitations()).toEqual({
      tournaments: [{
        id: 'i1',
        tournamentId: 't1',
        tournamentName: 'Concours',
        date: '2027-04-11',
        location: undefined,
        status: 'in_progress',
        visibility: 'public',
        organizerName: 'Marc',
        teamName: null,
      }],
      freeMatches: [{
        id: 'i2',
        matchId: 'm1',
        playedOn: '2027-04-10',
        scoreA: 13,
        scoreB: 7,
        visibility: 'private',
        creatorName: null,
        players: [{ side: 'A', displayName: 'Ana' }],
      }],
    })
    expect(rpc).toHaveBeenCalledWith('get_my_invitations')
  })

  it('treats a null payload as unknown', async () => {
    const { repo } = makeRepoWithRpcResult({ data: null, error: null })
    await expect(repo.getMyInvitations()).rejects.toMatchObject({ code: 'unknown' })
  })
})

type PlayerWrite = {
  call: (repo: SupabaseRepository) => Promise<void>
  rpcName: string
  rpcInput: Record<string, string>
}

const PLAYER_WRITES: PlayerWrite[] = [
  {
    call: repo => repo.acceptTournamentInvitation(ID),
    rpcName: 'accept_tournament_invitation',
    rpcInput: { p_invitation_id: ID },
  },
  {
    call: repo => repo.refuseTournamentInvitation(ID),
    rpcName: 'refuse_tournament_invitation',
    rpcInput: { p_invitation_id: ID },
  },
  {
    call: repo => repo.acceptFreeMatchInvitation(ID),
    rpcName: 'accept_free_match_invitation',
    rpcInput: { p_invitation_id: ID },
  },
  {
    call: repo => repo.refuseFreeMatchInvitation(ID),
    rpcName: 'refuse_free_match_invitation',
    rpcInput: { p_invitation_id: ID },
  },
  {
    call: repo => repo.leaveTournament(ID),
    rpcName: 'leave_tournament',
    rpcInput: { p_tournament_id: ID },
  },
  {
    call: repo => repo.leaveFreeMatch(ID),
    rpcName: 'leave_free_match',
    rpcInput: { p_match_id: ID },
  },
]

describe.each(PLAYER_WRITES)('$rpcName', ({ call, rpcName, rpcInput }) => {
  it('calls its RPC', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: null })
    await call(repo)
    expect(rpc).toHaveBeenCalledWith(rpcName, rpcInput)
  })

  it('raises a typed error', async () => {
    const { repo } = makeRepoWithRpcResult({
      data: null,
      error: { message: 'invitation_not_found' },
    })
    await expect(call(repo)).rejects.toEqual(new InvitationError('invitation_not_found'))
  })
})

describe('cancelTournamentInvitation', () => {
  it('raises the organizer\'s typed error', async () => {
    const { repo, rpc } = makeRepoWithRpcResult({ data: null, error: { message: 'not_owner' } })
    await expect(repo.cancelTournamentInvitation(ID)).rejects.toEqual(
      new InviteMemberError('not_owner'),
    )
    expect(rpc).toHaveBeenCalledWith('cancel_tournament_invitation', { p_invitation_id: ID })
  })
})
