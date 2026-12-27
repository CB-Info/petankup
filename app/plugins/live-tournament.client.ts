// Suivi en direct du tournoi affiché.
//
// Un seul point d'écoute pour la page du tournoi et son podium : passer de l'un
// à l'autre ne coupe pas l'écoute. Elle commence quand le tournoi est chargé et
// s'arrête dès qu'on quitte ces deux pages.
const FOLLOWED_ROUTE_NAMES = [
  'tournaments-tournamentId',
  'tournaments-tournamentId-results',
]

export default defineNuxtPlugin({
  name: 'live-tournament',
  dependsOn: ['pinia', 'supabase', 'identity'],
  setup() {
    const tournamentStore = useTournamentStore()
    const { currentRoute } = useRouter()

    const followedTournamentId = computed(() => {
      const { name, params } = currentRoute.value
      if (!FOLLOWED_ROUTE_NAMES.includes(String(name))) return null
      const displayedTournamentId = tournamentStore.currentTournament?.id
      return displayedTournamentId === params.tournamentId
        ? (displayedTournamentId ?? null)
        : null
    })

    watch(
      followedTournamentId,
      (tournamentId, _previousId, onCleanup) => {
        if (tournamentId === null) return
        onCleanup(tournamentStore.followTournament(tournamentId))
      },
      { immediate: true },
    )

    // Un téléphone en veille coupe la connexion sans prévenir : au réveil, on
    // relit sans attendre qu'elle soit rétablie.
    document.addEventListener('visibilitychange', () => {
      const pageIsVisible = document.visibilityState === 'visible'
      if (pageIsVisible && followedTournamentId.value !== null) {
        void tournamentStore.refreshCurrentTournament()
      }
    })
  },
})
