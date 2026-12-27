import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { TournamentRepository } from '../../app/repositories/TournamentRepository'
import type { ReceivedInvitations } from '../../app/types'
import { InvitationError } from '../../app/types'
import { useInvitationStore } from '../../app/stores/invitation'
import { useIdentityStore } from '../../app/stores/identity'
import { createRepositoryDouble } from '../helpers/repository-double'

// Tests du store invitation. Mêmes stubs que store-friendship.test.ts.

const mockRepositoryRef = vi.hoisted(() => ({
  current: null as TournamentRepository | null,
}))

const stubUserRef = vi.hoisted(() => ({
  value: { sub: '99999999-9999-4999-8999-999999999999' } as { sub: string } | null,
}))

const stubSessionRef = vi.hoisted(() => ({
  value: { access_token: 'stub-token' } as { access_token: string } | null,
}))

const stubClaimsSub = vi.hoisted(() => ({
  value: '99999999-9999-4999-8999-999999999999' as string | null,
}))

type GetClaimsResult
  = | { data: { claims: { sub: string }, header: object, signature: Uint8Array }, error: null }
  | { data: null, error: { message: string } }
  | { data: null, error: null }

const supabaseClientStub = vi.hoisted(() => ({
  auth: {
    getClaims: vi.fn(async (): Promise<GetClaimsResult> => {
      const sub = stubClaimsSub.value
      if (sub === null) return { data: null, error: null }
      return {
        data: {
          claims: { sub },
          header: {},
          signature: new Uint8Array(),
        },
        error: null,
      }
    }),
  },
}))

vi.stubGlobal('useSupabaseClient', () => supabaseClientStub)
vi.stubGlobal('useSupabaseUser', () => stubUserRef)
vi.stubGlobal('useSupabaseSession', () => stubSessionRef)

vi.mock('../../app/repositories', () => ({
  createRepository: () => mockRepositoryRef.current!,
}))

const INVITATIONS: ReceivedInvitations = {
  tournaments: [{
    id: 'tournament-invitation',
    tournamentId: 'tournament-1',
    tournamentName: 'Concours',
    date: '2027-04-11',
    status: 'draft',
    visibility: 'private',
    organizerName: 'Marc',
    teamName: null,
  }],
  freeMatches: [{
    id: 'match-invitation',
    matchId: 'match-1',
    playedOn: '2027-04-10',
    scoreA: 13,
    scoreB: 7,
    visibility: 'private',
    creatorName: 'Marc',
    players: [],
  }],
}

async function loadStore(overrides: Partial<TournamentRepository> = {}) {
  mockRepositoryRef.current = createRepositoryDouble({
    getMyInvitations: async () => INVITATIONS,
    ...overrides,
  })
  await useIdentityStore().resolveForCurrentSession()
  const store = useInvitationStore()
  await store.loadInvitations()
  return store
}

describe('useInvitationStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('loads the received invitations', async () => {
    const store = await loadStore()
    expect(store.receivedInvitations).toEqual(INVITATIONS)
    expect(store.hasInvitations).toBe(true)
  })

  it('keeps a loading failure for the screen', async () => {
    const store = await loadStore({
      getMyInvitations: async () => { throw new Error('offline') },
    })
    expect(store.receivedInvitations).toBeNull()
    expect(store.lastLoadInvitationsError).toBeInstanceOf(Error)
  })

  it('removes an invitation once answered', async () => {
    const acceptTournamentInvitation = vi.fn(async () => {})
    const refuseFreeMatchInvitation = vi.fn(async () => {})
    const store = await loadStore({ acceptTournamentInvitation, refuseFreeMatchInvitation })

    await store.acceptTournamentInvitation('tournament-invitation')
    expect(acceptTournamentInvitation).toHaveBeenCalledWith('tournament-invitation')
    expect(store.receivedInvitations?.tournaments).toEqual([])
    expect(store.hasInvitations).toBe(true)

    await store.refuseFreeMatchInvitation('match-invitation')
    expect(refuseFreeMatchInvitation).toHaveBeenCalledWith('match-invitation')
    expect(store.hasInvitations).toBe(false)
  })

  it('keeps the invitation and throws when the answer fails', async () => {
    const store = await loadStore({
      acceptTournamentInvitation: async () => {
        throw new InvitationError('invitation_not_found')
      },
    })
    await expect(store.acceptTournamentInvitation('tournament-invitation'))
      .rejects.toBeInstanceOf(InvitationError)
    expect(store.receivedInvitations?.tournaments).toHaveLength(1)
    expect(store.pendingAnswer).toBeNull()
  })

  it('ignores a reading started before an answer', async () => {
    const store = await loadStore({ refuseTournamentInvitation: async () => {} })
    let finishStaleReading: (invitations: ReceivedInvitations) => void = () => undefined
    mockRepositoryRef.current!.getMyInvitations = () =>
      new Promise((resolve) => { finishStaleReading = resolve })

    const staleReading = store.loadInvitations()
    await store.refuseTournamentInvitation('tournament-invitation')
    finishStaleReading(INVITATIONS)
    await staleReading

    expect(store.receivedInvitations?.tournaments).toEqual([])
  })
})
