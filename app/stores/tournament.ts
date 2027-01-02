import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { createRepository } from '../repositories'
import type { TournamentRepository } from '../repositories'
import type { Database } from '../types/database.types'
import type {
  DisplayedTournament,
  TournamentMatch,
  Pool,
  Ranking,
  ScoreValidationResult,
  Team,
  Tournament,
  TournamentContent,
  TournamentDetailsChange,
  TournamentInvitation,
  TournamentMember,
  TournamentVisibility,
} from '../types'
import {
  computeRanking,
  generateRoundRobinMatches,
} from '../utils/tournament'
import { FinalPhaseError } from '../types'
import { buildFinalRanking, generateFirstRoundMatches } from '../utils/final-phase'
import { listQualifiedTeams } from '../utils/pool-phase'
import { drawPools, generatePoolMatches } from '../utils/pools'
import { validateMatchScore } from '../utils/score'
import { countMatchProgress, pickTournamentInProgress } from '../utils/home-display'
import type { MatchProgress } from '../utils/home-display'
import { keepDisplayedOrder } from '../utils/displayed-order'
import { useIdentityStore } from './identity'
import { useProfileStore } from './profile'

type CreateTournamentInput = Omit<
  Tournament,
  'id' | 'status' | 'visibility' | 'ownerId' | 'createdAt' | 'updatedAt'
> & {
  visibility?: TournamentVisibility
}

type AddTeamInput = {
  name: string
  players: Array<{ userId: string | null, displayName: string }>
}

export const useTournamentStore = defineStore('tournament', () => {
  // Le client Supabase typé vient du module @nuxtjs/supabase ; il est
  // injecté dans la factory pour garder le repository testable.
  const client = useSupabaseClient<Database>()
  // useSupabaseSession() est hydratée déterministiquement par le plugin
  // du module @nuxtjs/supabase au boot (cf. CLAUDE.md). Elle ne sert plus
  // ici qu'au reset du logout ; l'identité vit dans le store identity.
  const session = useSupabaseSession()
  const repository: TournamentRepository = createRepository(client)

  // L'identité de session et le domaine profil vivent dans leurs propres
  // stores ; ce store ne porte plus que le domaine tournoi. L'identité est
  // résolue par le store identity (amorcé par app/plugins/identity.client.ts),
  // jamais ici. Dépendance à sens unique : rien ne dépend en retour de ce
  // store.
  const identityStore = useIdentityStore()
  const profileStore = useProfileStore()

  const tournaments = ref<Tournament[]>([])
  const currentTournament = ref<DisplayedTournament | null>(null)
  const teams = ref<Team[]>([])
  const matches = ref<TournamentMatch[]>([])
  const ranking = ref<Ranking[]>([])
  // Le tirage du tournoi courant ; vide pour un championnat ou un brouillon.
  const pools = ref<Pool[]>([])

  // Memberships où l'utilisateur courant est invité (user_id ===
  // currentUserId). Source de vérité du sélecteur sharedTournaments
  // et du filtre d'exclusion sur publicTournaments. Peuplée en
  // parallèle de tournaments dans loadTournaments. Helper INTERNE :
  // non exposé dans le `return` (le store sort le sélecteur dérivé,
  // pas la liste brute).
  const myMemberships = ref<TournamentMember[]>([])

  // État du modal "Gérer les invités" (B.3) : liste des membres du
  // tournoi courant, chargée à la demande par loadTournamentMembers.
  // Exposé dans le `return` car consommé par le composant.
  const currentTournamentMembers = ref<TournamentMember[]>([])

  // Invitations sans réponse du tournoi courant, chargées avec les membres.
  // Toujours vide pour qui n'est pas l'organisateur.
  const currentTournamentInvitations = ref<TournamentInvitation[]>([])

  // Garde de cohérence : id du tournoi pour lequel
  // currentTournamentMembers a été chargé. Permet à inviteMemberByDisplayName de
  // savoir si append à la liste courante a du sens — le modal pourrait
  // viser un autre tournoi entre le déclenchement de l'invitation et
  // sa résolution. Helper INTERNE : non exposé.
  const currentTournamentMembersTournamentId = ref<string | null>(null)

  // Signale qu'au moins une opération de persistance est en cours.
  const runningOperationCount = ref(0)
  const isLoading = computed(() => runningOperationCount.value > 0)

  // Partition mutuellement exclusive des tournois visibles pour la home,
  // évaluée dans cet ordre :
  //   1. myTournaments       : ownerId === currentUserId
  //                            (private + public confondus, anti-doublon)
  //   2. sharedTournaments   : in myMemberships AND NOT in myTournaments
  //   3. publicTournaments   : visibility === 'public'
  //                            AND NOT in myTournaments
  //                            AND NOT in sharedTournaments
  // Si currentUserId est null (logout en cours d'évaluation), les trois
  // listes sont vides.
  const myTournaments = computed(() => {
    const userId = identityStore.currentUserId
    if (userId === null) return []
    return tournaments.value.filter(t => t.ownerId === userId)
  })

  // Tournois où je suis invité (membership) ET dont je ne suis pas
  // owner. La garde ownerId !== userId est défensive : la policy
  // INSERT et la RPC bloquent déjà les self-invites côté DB, mais on
  // se protège ici contre tout état impossible (membership orphelin
  // après un transfert d'ownership futur, par ex.).
  const sharedTournaments = computed<Tournament[]>(() => {
    const userId = identityStore.currentUserId
    if (userId === null) return []
    const memberTournamentIds = new Set(
      myMemberships.value.map(membership => membership.tournamentId),
    )
    return tournaments.value.filter(
      tournament =>
        memberTournamentIds.has(tournament.id)
        && tournament.ownerId !== userId,
    )
  })

  const publicTournaments = computed<Tournament[]>(() => {
    const userId = identityStore.currentUserId
    if (userId === null) return []
    const memberTournamentIds = new Set(
      myMemberships.value.map(membership => membership.tournamentId),
    )
    return tournaments.value.filter(
      tournament =>
        tournament.visibility === 'public'
        && tournament.ownerId !== userId
        && !memberTournamentIds.has(tournament.id),
    )
  })

  const tournamentInProgress = computed(() =>
    pickTournamentInProgress(myTournaments.value, sharedTournaments.value),
  )

  // Avancement du tournoi en cours, pour l'accueil. null : pas encore lu, ou
  // lecture en échec.
  const matchProgress = ref<MatchProgress | null>(null)

  // Sélecteur dérivé pour les pages qui conditionnent des actions admin
  // sur la propriété du tournoi courant. Encapsule la comparaison ici
  // plutôt que de laisser fuiter currentUserId : l'identité utilisateur
  // reste interne, seul le booléen sort. Faux si pas de tournoi courant
  // ou pas d'utilisateur authentifié.
  const isOwnerOfCurrentTournament = computed<boolean>(() => {
    const userId = identityStore.currentUserId
    if (userId === null) return false
    if (currentTournament.value === null) return false
    return currentTournament.value.ownerId === userId
  })

  // Le compte de l'utilisateur est-il relié au tournoi affiché, dans une équipe
  // ou comme membre ? L'organisateur ne l'est que s'il joue.
  const currentUserIsInCurrentTournament = computed<boolean>(() => {
    const userId = identityStore.currentUserId
    if (userId === null || currentTournament.value === null) return false
    const isInATeam = teams.value.some(team =>
      team.players.some(player => player.userId === userId),
    )
    const isMember = currentTournamentMembers.value.some(
      member => member.userId === userId,
    )
    return isInATeam || isMember
  })

  // Erreur du dernier loadTournaments. La home la surface dans une
  // branche dédiée (avec bouton "Réessayer") plutôt que de rester en
  // "Chargement…" indéfini ou de basculer faussement sur l'empty state.
  // Cleared sur succès.
  const lastLoadTournamentsError = ref<unknown>(null)

  // True dès qu'un fetch loadTournaments a réussi pour la session
  // courante. Le watcher de session le remet à false sur logout, ce qui
  // force un refetch via loadTournamentsForCurrentSession sans que la
  // home ait à le savoir. Exposé pour permettre à la home de gater ses
  // 4 états (erreur / chargement / empty / sections).
  const hasFetchedTournaments = ref(false)

  function nowIso(): string {
    return new Date().toISOString()
  }

  // Garde commune aux actions qui ne font sens que sur un tournoi chargé
  // (addTeam, startTournament, submitScore, completeTournament). Lever
  // une erreur tôt évite de produire des entités orphelines.
  function requireCurrentTournament(): Tournament {
    const tournament = currentTournament.value
    if (tournament === null) {
      throw new Error('Aucun tournoi courant chargé')
    }
    const { ownerId } = tournament
    if (ownerId === undefined) {
      throw new Error('Connectez-vous pour modifier ce tournoi')
    }
    return { ...tournament, ownerId }
  }

  function replaceTournamentInList(updatedTournament: Tournament): void {
    const tournamentIndex = tournaments.value.findIndex(
      tournament => tournament.id === updatedTournament.id,
    )
    if (tournamentIndex !== -1) {
      tournaments.value[tournamentIndex] = updatedTournament
    }
  }

  function syncCurrentTournamentIfMatches(updatedTournament: Tournament): void {
    if (currentTournament.value?.id === updatedTournament.id) {
      currentTournament.value = updatedTournament
    }
  }

  // Compte l'opération le temps qu'elle dure. Toute action qui touche au
  // repository est encapsulée par ce wrapper pour garder le compte centralisé
  // (et symétrique en cas de throw). Seule la relecture en direct s'en passe :
  // elle ne doit montrer aucun chargement.
  let startedOperationCount = 0

  async function withLoading<T>(operation: () => Promise<T>): Promise<T> {
    startedOperationCount++
    runningOperationCount.value++
    try {
      return await operation()
    }
    finally {
      runningOperationCount.value--
      void runRequestedRefresh()
    }
  }

  // Reflète localement un tournoi modifié : dans la liste et, s'il est
  // affiché, comme tournoi courant.
  function applyTournamentChangeLocally(updatedTournament: Tournament): void {
    replaceTournamentInList(updatedTournament)
    syncCurrentTournamentIfMatches(updatedTournament)
  }

  // Primitive de fetch : charge `tournaments` ET `myMemberships` en
  // parallèle (le 2e fetch alimente sharedTournaments + l'exclusion sur
  // publicTournaments) et marque hasFetchedTournaments. NE résout PAS
  // l'identité (store identity) — l'entrée pour la home reste
  // loadTournamentsForCurrentSession (gardes d'idempotence et de dédup).
  // Conservée publique pour les tests qui vérifient le contrat repo→store.
  //
  // Garde anti-écriture tardive : on capture currentUserId au début et
  // on re-vérifie après les awaits. Si l'utilisateur a changé entre
  // temps (logout A → login B), la réponse de l'utilisateur A est
  // ignorée — pas d'écriture dans le state, pas de peuplement d'erreur.
  // Cohérent avec le token utilisé dans loadTournamentsForCurrentSession
  // pour invalider une résolution d'identité tardive.
  async function loadTournaments(): Promise<void> {
    return withLoading(async () => {
      const userId = identityStore.currentUserId
      if (userId === null) return
      try {
        const [loadedTournaments, loadedMemberships] = await Promise.all([
          repository.getAllTournaments(),
          repository.getMyMemberships(userId),
        ])
        if (identityStore.currentUserId !== userId) return
        tournaments.value = loadedTournaments
        myMemberships.value = loadedMemberships
        hasFetchedTournaments.value = true
        lastLoadTournamentsError.value = null
      }
      catch (error) {
        if (identityStore.currentUserId !== userId) return
        // On NE marque PAS fetched en cas d'erreur — sinon on
        // confondrait "aucun tournoi" avec "échec de chargement".
        lastLoadTournamentsError.value = error
        throw error
      }
    })
  }

  // L'accueil reste utilisable sans l'avancement : un échec n'y est pas annoncé.
  // Une réponse arrivée après un changement de tournoi est ignorée.
  async function loadProgressOfTournamentInProgress(): Promise<void> {
    const tournamentId = tournamentInProgress.value?.id
    matchProgress.value = null
    if (tournamentId === undefined) return
    try {
      const loadedMatches = await repository.getMatchesByTournament(tournamentId)
      if (tournamentInProgress.value?.id !== tournamentId) return
      matchProgress.value = countMatchProgress(loadedMatches)
    }
    catch (error) {
      console.warn('[tournament] avancement du tournoi en cours non lu', error)
    }
  }

  async function createTournament(data: CreateTournamentInput): Promise<Tournament> {
    return withLoading(async () => {
      const ownerId = identityStore.requireAuthenticatedUserId()
      const timestamp = nowIso()
      const newTournament: Tournament = {
        ...data,
        id: crypto.randomUUID(),
        status: 'draft',
        visibility: data.visibility ?? 'private',
        ownerId,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await repository.createTournament(newTournament)
      tournaments.value.push(newTournament)
      return newTournament
    })
  }

  // Compteur monotone interne pour invalider les réponses Supabase
  // tardives : si une nouvelle requête loadTournament(B) démarre alors
  // qu'une précédente loadTournament(A) attend encore, on ne veut pas
  // que A écrive ses données par-dessus celles de B.
  let lastLoadTournamentRequestId = 0

  async function loadTournament(id: string): Promise<void> {
    const requestId = ++lastLoadTournamentRequestId
    return withLoading(async () => {
      // Clear-at-start : pas de flash de l'ancien tournoi pendant le
      // RTT Supabase lors d'une navigation cross-tournament. Cohérent
      // avec le clear de deleteTournament. La liste de membres est
      // également invalidée : changer de tournoi rend obsolète tout
      // état de modal "Gérer les invités" du tournoi précédent.
      currentTournament.value = null
      teams.value = []
      matches.value = []
      ranking.value = []
      pools.value = []
      clearTournamentPeople()

      const reading = await readTournament(id)
      if (requestId !== lastLoadTournamentRequestId) return
      if (reading === undefined) return

      currentTournament.value = reading.tournament
      teams.value = reading.teams
      matches.value = reading.matches
      pools.value = reading.pools
      refreshRanking()
    })
  }

  // Tout ce qu'affiche un tournoi, ou undefined s'il n'existe pas ou n'est pas
  // visible. Sans compte, une seule lecture, réservée aux tournois publics.
  async function readTournament(id: string): Promise<TournamentContent | undefined> {
    const readerHasNoAccount = session.value === null
    if (readerHasNoAccount) return repository.getPublicTournament(id)

    const tournament = await repository.getTournamentById(id)
    if (tournament === undefined) return undefined
    const [readTeams, readMatches, readPools] = await Promise.all([
      repository.getTeamsByTournament(id),
      repository.getMatchesByTournament(id),
      loadPoolsOf(tournament),
    ])
    return { tournament, teams: readTeams, matches: readMatches, pools: readPools }
  }

  // Un championnat ou un brouillon n'a pas de tirage : aucune requête.
  async function loadPoolsOf(tournament: Tournament): Promise<Pool[]> {
    const drawExists = tournament.format === 'pools' && tournament.status !== 'draft'
    return drawExists ? repository.getPoolsByTournament(tournament.id) : []
  }

  // Suivi en direct : prévient le store à chaque changement du tournoi, jusqu'à
  // l'appel de la fonction rendue.
  function followTournament(tournamentId: string): () => void {
    return repository.followTournament(
      tournamentId,
      () => void refreshCurrentTournament(),
    )
  }

  // Relecture silencieuse du tournoi affiché : ni chargement, ni écran vidé.
  //
  // Une relecture croisée par une action (score saisi, équipe ajoutée…) peut
  // avoir lu la base avant elle : l'appliquer annulerait l'action à l'écran, ou
  // ajouterait deux fois la même équipe. Elle est alors jetée, puis refaite une
  // fois l'action terminée. Plusieurs demandes rapprochées n'en font qu'une.
  let refreshIsRequested = false
  let refreshIsRunning = false

  async function refreshCurrentTournament(): Promise<void> {
    refreshIsRequested = true
    await runRequestedRefresh()
  }

  async function runRequestedRefresh(): Promise<void> {
    if (refreshIsRunning) return
    refreshIsRunning = true
    try {
      while (refreshIsRequested && !isLoading.value) {
        refreshIsRequested = false
        const wasCrossedByAnOperation = !(await rereadCurrentTournament())
        if (wasCrossedByAnOperation) refreshIsRequested = true
      }
    }
    catch (error) {
      // Réseau coupé, par exemple : l'écran garde son dernier état. Le retour
      // de la connexion redemande une relecture.
      console.warn('[tournament] live refresh failed', error)
    }
    finally {
      refreshIsRunning = false
    }
  }

  // false si une opération a croisé la lecture : rien n'est appliqué.
  async function rereadCurrentTournament(): Promise<boolean> {
    const tournamentId = currentTournament.value?.id
    if (tournamentId === undefined) return true

    const operationCountBeforeReading = startedOperationCount
    const [reading, people] = await Promise.all([
      readTournament(tournamentId),
      rereadTournamentPeople(tournamentId),
    ])
    if (startedOperationCount !== operationCountBeforeReading) return false

    if (reading === undefined) {
      forgetTournament(tournamentId)
      return true
    }
    showRereadTournament(reading.tournament)
    teams.value = keepDisplayedOrder(teams.value, reading.teams)
    matches.value = keepDisplayedOrder(matches.value, reading.matches)
    pools.value = reading.pools
    if (people !== undefined) showTournamentPeople(people)
    refreshRanking()
    return true
  }

  // La liste de l'accueil ne contient que des tournois lus avec un compte.
  function showRereadTournament(tournament: DisplayedTournament): void {
    const { ownerId } = tournament
    if (ownerId !== undefined) replaceTournamentInList({ ...tournament, ownerId })
    currentTournament.value = tournament
  }

  async function deleteTournament(id: string): Promise<void> {
    return withLoading(async () => {
      await repository.deleteTournament(id)
      forgetTournament(id)
    })
  }

  // Le tournoi n'existe plus, ou n'est plus visible pour cet utilisateur.
  function forgetTournament(id: string): void {
    tournaments.value = tournaments.value.filter(
      tournament => tournament.id !== id,
    )
    if (currentTournament.value?.id === id) {
      currentTournament.value = null
      teams.value = []
      matches.value = []
      ranking.value = []
      pools.value = []
    }
  }

  // L'id, les timestamps et le snapshot de pseudo sont gérés par la RPC
  // create_team_with_players ; le store ne génère plus rien côté client et
  // pousse le Team reconstitué retourné par le repo.
  async function addTeam(data: AddTeamInput): Promise<Team> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      const newTeam = await repository.createTeam(
        tournament.id,
        data.name,
        data.players,
      )
      teams.value.push(newTeam)
      return newTeam
    })
  }

  async function updateTeam(
    teamId: string,
    name: string,
    players: AddTeamInput['players'],
  ): Promise<Team> {
    return withLoading(async () => {
      const updated = await repository.updateTeam(teamId, name, players)
      const teamIndex = teams.value.findIndex(team => team.id === updated.id)
      if (teamIndex !== -1) {
        teams.value[teamIndex] = updated
      }
      return updated
    })
  }

  async function deleteTeam(id: string): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      await repository.deleteTeam(id)
      teams.value = teams.value.filter(team => team.id !== id)
      // La cascade côté repository a pu supprimer des matchs : on resynchronise
      // depuis la source de vérité plutôt que de filtrer en double.
      matches.value = await repository.getMatchesByTournament(tournament.id)
      refreshRanking()
    })
  }

  // Démarre le tournoi courant. Les matchs sont générés ici (méthode du
  // cercle, règles testées dans utils/tournament) et confiés à la base en
  // UNE écriture, tout ou rien : statut en cours et matchs dans la même
  // transaction (RPC start_tournament). L'état local ne bouge qu'après le
  // succès — sur un refus (StartTournamentError, propagée telle quelle :
  // withLoading n'avale rien), l'écran reflète toujours la base. Pas de
  // garde sur le nombre d'équipes ici : la base décide (not_enough_teams),
  // l'écran traduit.
  async function startTournament(): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      const generatedMatches = generateRoundRobinMatches(
        teams.value,
        tournament.id,
        nowIso(),
      )
      await repository.startTournament(tournament.id, generatedMatches)
      applyStartLocally(tournament, generatedMatches)
    })
  }

  // Même contrat pour un tournoi en poules. Le tirage au sort a lieu ici, au
  // moment du lancement ; sur un refus, il est perdu et le suivant sera neuf.
  async function startPoolTournament(finalBracketSize: number): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      const drawnPools = drawPools(teams.value.map(team => team.id), Math.random)
      const poolMatches = generatePoolMatches(
        drawnPools,
        teams.value,
        tournament.id,
        nowIso(),
      )
      await repository.startPoolTournament(
        tournament.id,
        drawnPools,
        finalBracketSize,
        poolMatches,
      )
      pools.value = drawnPools
      applyStartLocally({ ...tournament, finalBracketSize }, poolMatches)
    })
  }

  function applyStartLocally(
    startedTournament: Tournament,
    generatedMatches: TournamentMatch[],
  ): void {
    matches.value = generatedMatches
    applyTournamentChangeLocally({
      ...startedTournament,
      status: 'in_progress',
      updatedAt: nowIso(),
    })
    refreshRanking()
  }

  // Lance la phase finale : l'application compose le premier tour, la base le
  // vérifie et l'enregistre. Refus en FinalPhaseError, sans rien changer ici.
  async function startFinalPhase(): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      const qualifiedTeams = listQualifiedTeams(
        pools.value,
        teams.value,
        matches.value,
        tournament.finalBracketSize ?? 0,
      )
      if (qualifiedTeams.length === 0) {
        throw new FinalPhaseError('pool_matches_not_completed')
      }
      const firstRoundMatches = generateFirstRoundMatches(
        qualifiedTeams,
        tournament.id,
        nowIso(),
      )
      await repository.startFinalPhase(tournament.id, firstRoundMatches)
      matches.value = [...matches.value, ...firstRoundMatches]
      refreshRanking()
    })
  }

  async function cancelFinalPhase(): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      await repository.cancelFinalPhase(tournament.id)
      matches.value = matches.value.filter(match => match.stage !== 'final_phase')
      refreshRanking()
    })
  }

  // Un score de phase finale peut créer ou changer le match du tour suivant,
  // côté base : on relit les matchs. Ignoré si on a changé de tournoi pendant
  // la lecture.
  async function reloadMatchesOf(tournamentId: string): Promise<void> {
    const reloadedMatches = await repository.getMatchesByTournament(tournamentId)
    if (currentTournament.value?.id === tournamentId) {
      matches.value = reloadedMatches
    }
  }

  async function submitScore(
    matchId: string,
    scoreA: number,
    scoreB: number,
  ): Promise<ScoreValidationResult> {
    // Les early returns (validation invalide, match introuvable) ne touchent
    // pas au repository — on n'enveloppe pas dans withLoading pour éviter
    // un toggle inutile sur un retour synchrone.
    const validation = validateMatchScore(scoreA, scoreB)
    if (!validation.valid) return validation

    const matchIndex = matches.value.findIndex(match => match.id === matchId)
    if (matchIndex === -1) {
      return { valid: false, error: 'Match introuvable.' }
    }

    const matchToUpdate = matches.value[matchIndex]!
    await saveMatch({
      ...matchToUpdate,
      scoreA,
      scoreB,
      winnerId: scoreA > scoreB ? matchToUpdate.teamAId : matchToUpdate.teamBId,
      status: 'completed',
      updatedAt: nowIso(),
    })
    return { valid: true }
  }

  // Le match redevient à jouer. En phase finale, la base retire le match
  // suivant, dont les équipes ne sont plus connues.
  async function eraseScore(matchId: string): Promise<void> {
    const matchToErase = matches.value.find(match => match.id === matchId)
    if (matchToErase === undefined) return
    await saveMatch({
      ...matchToErase,
      scoreA: null,
      scoreB: null,
      winnerId: null,
      status: 'pending',
      updatedAt: nowIso(),
    })
  }

  async function saveMatch(updatedMatch: TournamentMatch): Promise<void> {
    return withLoading(async () => {
      await repository.updateMatch(updatedMatch)
      matches.value = matches.value.map(match =>
        match.id === updatedMatch.id ? updatedMatch : match,
      )
      if (updatedMatch.stage === 'final_phase') {
        await reloadMatchesOf(updatedMatch.tournamentId)
      }
      refreshRanking()
    })
  }

  // En poules, le classement du tournoi est le classement final : vide jusqu'à
  // la fin de la phase finale. Les classements de poule sont calculés à part.
  function refreshRanking(): void {
    ranking.value = currentTournament.value?.format === 'pools'
      ? buildFinalRanking(pools.value, teams.value, matches.value)
      : computeRanking(teams.value, matches.value)
  }

  async function completeTournament(): Promise<boolean> {
    // Idem submitScore : l'early return sur match pending ne touche pas
    // au repository et n'a pas besoin du wrapper.
    const tournament = requireCurrentTournament()
    const hasPendingMatch = matches.value.some(
      match => match.status === 'pending',
    )
    if (hasPendingMatch) return false

    return withLoading(async () => {
      const completedTournament: Tournament = {
        ...tournament,
        status: 'completed',
        updatedAt: nowIso(),
      }
      await repository.completeTournament(tournament.id)
      applyTournamentChangeLocally(completedTournament)
      return true
    })
  }

  async function reopenTournament(): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      await repository.reopenTournament(tournament.id)
      applyTournamentChangeLocally({
        ...tournament,
        status: 'in_progress',
        updatedAt: nowIso(),
      })
    })
  }

  async function updateTournamentDetails(
    change: TournamentDetailsChange,
  ): Promise<void> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      await repository.updateTournamentDetails(tournament.id, change)
      applyTournamentChangeLocally({
        ...tournament,
        name: change.name,
        date: change.date,
        location: change.location,
        description: change.description,
        format: change.format ?? tournament.format,
        updatedAt: nowIso(),
      })
    })
  }

  async function setTournamentVisibility(
    tournamentId: string,
    visibility: TournamentVisibility,
  ): Promise<void> {
    return withLoading(async () => {
      // La liste n'est chargée que par l'accueil : depuis la page tournoi
      // (lien profond), le tournoi courant fait foi.
      const tournament = tournaments.value.find(
        existing => existing.id === tournamentId,
      ) ?? (currentTournament.value?.id === tournamentId ? requireCurrentTournament() : undefined)
      if (tournament === undefined) {
        throw new Error('Tournoi introuvable')
      }
      const updated: Tournament = {
        ...tournament,
        visibility,
        updatedAt: nowIso(),
      }
      await repository.updateTournamentVisibility(tournamentId, visibility)
      applyTournamentChangeLocally(updated)
    })
  }

  // Chargement de la liste pour l'identité courante. Appelée par l'accueil
  // (watcher gaté sur identity.currentUserId) et par son bouton
  // « Réessayer ». L'identité est résolue ailleurs (store identity, amorcé
  // par le plugin) : sans identité, no-op — la page reste en chargement
  // jusqu'à ce que le watcher de page rappelle. Les erreurs sont stockées
  // dans lastLoadTournamentsError, pas re-thrown : le caller observe le ref.
  //
  // Deux gardes contre les requêtes en double :
  //  - en vol : une seconde demande pour le même user pendant le RTT
  //    (remontage rapide, Réessayer) reçoit la promesse déjà en cours ;
  //  - déjà chargé : pas de refetch tant que hasFetchedTournaments tient
  //    pour ce user (remis à false au logout ; un changement de compte
  //    passe toujours par là).
  let loadedForUserId: string | null = null
  let pendingTournamentsLoad: { userId: string, promise: Promise<void> } | null = null

  async function loadTournamentsForCurrentSession(): Promise<void> {
    const sub = identityStore.currentUserId
    if (sub === null) return
    if (pendingTournamentsLoad !== null && pendingTournamentsLoad.userId === sub) {
      return pendingTournamentsLoad.promise
    }
    if (loadedForUserId === sub && hasFetchedTournaments.value) return

    const promise = fetchTournamentsFor(sub).finally(() => {
      // Ne libère le slot que s'il est encore le sien : une demande pour
      // un autre user (changement de compte en plein vol) l'a peut-être
      // déjà remplacé.
      if (pendingTournamentsLoad?.promise === promise) {
        pendingTournamentsLoad = null
      }
    })
    pendingTournamentsLoad = { userId: sub, promise }
    return promise
  }

  // Requête de loadTournamentsForCurrentSession pour un user donné.
  async function fetchTournamentsFor(sub: string): Promise<void> {
    try {
      await loadTournaments()
      loadedForUserId = sub
    }
    catch {
      // Erreur déjà stockée dans lastLoadTournamentsError par
      // loadTournaments. Swallow ici pour éviter un warning sur
      // promesse rejetée non handled côté watcher / bouton retry.
    }
  }

  // Compteur monotone interne pour invalider les réponses tardives de
  // loadTournamentMembers : si une nouvelle requête démarre alors qu'une
  // précédente attend encore, la précédente abandonne silencieusement
  // pour ne pas écraser le résultat de la plus récente. Même pattern
  // que lastLoadTournamentRequestId.
  let lastLoadTournamentMembersRequestId = 0

  // Qui a accepté, et qui n'a pas encore répondu.
  type TournamentPeople = {
    members: TournamentMember[]
    invitations: TournamentInvitation[]
  }

  async function readTournamentPeople(tournamentId: string): Promise<TournamentPeople> {
    const [members, invitations] = await Promise.all([
      repository.getMembersByTournament(tournamentId),
      isOwnerOfCurrentTournament.value
        ? repository.getInvitationsByTournament(tournamentId)
        : [],
    ])
    return { members, invitations }
  }

  // Suivi en direct : rien à relire si cet écran ne les a jamais chargés.
  async function rereadTournamentPeople(
    tournamentId: string,
  ): Promise<TournamentPeople | undefined> {
    if (currentTournamentMembersTournamentId.value !== tournamentId) return undefined
    return readTournamentPeople(tournamentId)
  }

  function showTournamentPeople(people: TournamentPeople): void {
    currentTournamentMembers.value = people.members
    currentTournamentInvitations.value = people.invitations
  }

  function clearTournamentPeople(): void {
    showTournamentPeople({ members: [], invitations: [] })
    currentTournamentMembersTournamentId.value = null
  }

  async function loadTournamentMembers(tournamentId: string): Promise<void> {
    const requestId = ++lastLoadTournamentMembersRequestId
    // Clear-at-start : pas de flash des membres du tournoi précédent
    // pendant le RTT Supabase lors d'une navigation cross-tournament.
    clearTournamentPeople()
    currentTournamentMembersTournamentId.value = tournamentId
    return withLoading(async () => {
      const people = await readTournamentPeople(tournamentId)
      if (requestId !== lastLoadTournamentMembersRequestId) return
      showTournamentPeople(people)
    })
  }

  // Invitation d'un joueur au tournoi : il n'en sera membre qu'en acceptant. La
  // RPC repo retourne l'invitation, que l'on append au state du
  // modal SI le modal vise toujours le même tournoi. Sinon (cas
  // défensif : navigation entre invitation déclenchée et résolution),
  // l'écriture serait incohérente avec ce que l'utilisateur regarde
  // — on laisse passer la promesse sans toucher à la liste.
  // InviteMemberError se propage naturellement (withLoading ne swallow
  // pas) ; le composant en B.3 dispatch via `instanceof InviteMemberError`.
  async function inviteMemberByDisplayName(
    tournamentId: string,
    displayName: string,
  ): Promise<TournamentInvitation> {
    return withLoading(async () => {
      const newInvitation = await repository.inviteMemberByDisplayName(
        tournamentId,
        displayName,
      )
      // Précharge le pseudo de l'invité AVANT de l'afficher : la ligne ne se
      // rend jamais sans son pseudo en cache, donc aucun placeholder/identité
      // ne flashe. loadProfilesByIds est best-effort (ne throw pas) ; en cas
      // d'échec, l'UI retombe sur le placeholder neutre, jamais l'email.
      await profileStore.loadProfilesByIds([newInvitation.userId])
      if (
        currentTournamentMembersTournamentId.value === newInvitation.tournamentId
      ) {
        currentTournamentInvitations.value.push(newInvitation)
      }
      return newInvitation
    })
  }

  // Le nom déjà écrit dans une équipe y reste : une relecture retire son
  // « en attente ».
  async function cancelInvitation(invitationId: string): Promise<void> {
    return withLoading(async () => {
      await repository.cancelTournamentInvitation(invitationId)
      currentTournamentInvitations.value = currentTournamentInvitations.value.filter(
        invitation => invitation.id !== invitationId,
      )
      refreshIsRequested = true
    })
  }

  // Se retirer du tournoi affiché. Rend false s'il ne lui est plus visible (un
  // tournoi privé organisé par un autre) : la page doit alors être quittée.
  async function leaveCurrentTournament(): Promise<boolean> {
    return withLoading(async () => {
      const tournament = requireCurrentTournament()
      const staysVisible
        = isOwnerOfCurrentTournament.value || tournament.visibility === 'public'
      await repository.leaveTournament(tournament.id)
      myMemberships.value = myMemberships.value.filter(
        membership => membership.tournamentId !== tournament.id,
      )
      if (staysVisible) refreshIsRequested = true
      else forgetTournament(tournament.id)
      return staysVisible
    })
  }

  // Suppression d'un membre. Le filter sur currentTournamentMembers est
  // naturellement no-op si le membre n'est pas dans la liste courante
  // (cohérent avec la garde d'append d'inviteMemberByDisplayName).
  async function removeMember(memberId: string): Promise<void> {
    return withLoading(async () => {
      await repository.removeMember(memberId)
      currentTournamentMembers.value = currentTournamentMembers.value.filter(
        member => member.id !== memberId,
      )
    })
  }

  // Reset au logout (session null) : listes, membres, flags et erreur ne
  // survivent pas à une session. L'identité et le profil se réinitialisent
  // dans leurs propres stores ; le chargement, lui, n'est plus déclenché
  // ici mais par l'accueil, gaté sur l'identité. immediate : couvre le boot
  // sans session.
  watch(
    () => session.value,
    (currentSession) => {
      if (currentSession === null) {
        tournaments.value = []
        myMemberships.value = []
        matchProgress.value = null
        clearTournamentPeople()
        hasFetchedTournaments.value = false
        lastLoadTournamentsError.value = null
      }
    },
    { immediate: true },
  )

  return {
    tournaments,
    currentTournament,
    teams,
    matches,
    ranking,
    pools,
    isLoading,
    myTournaments,
    sharedTournaments,
    tournamentInProgress,
    matchProgress,
    publicTournaments,
    isOwnerOfCurrentTournament,
    hasFetchedTournaments,
    lastLoadTournamentsError,
    currentUserIsInCurrentTournament,
    currentTournamentMembers,
    currentTournamentInvitations,
    loadTournaments,
    loadProgressOfTournamentInProgress,
    loadTournamentsForCurrentSession,
    createTournament,
    loadTournament,
    followTournament,
    refreshCurrentTournament,
    deleteTournament,
    setTournamentVisibility,
    updateTournamentDetails,
    addTeam,
    updateTeam,
    deleteTeam,
    startTournament,
    startPoolTournament,
    startFinalPhase,
    cancelFinalPhase,
    submitScore,
    eraseScore,
    refreshRanking,
    completeTournament,
    reopenTournament,
    loadTournamentMembers,
    inviteMemberByDisplayName,
    cancelInvitation,
    leaveCurrentTournament,
    removeMember,
  }
})
