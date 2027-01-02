import type { TournamentMatch } from '../types'
import { formatBracketPlace } from './final-phase-display'
import { formatPoolName } from './pool-phase'

export type MatchToPlay = {
  match: TournamentMatch
  // Place dans le tableau (« Quart de finale 1 ») ; null hors phase finale.
  place: string | null
}

export type MatchesToPlayGroup = {
  title: string
  matches: MatchToPlay[]
}

// Les matchs à jouer maintenant : la première manche inachevée d'un championnat
// ou de chaque poule, puis les matchs ouverts de la phase finale.
export function listMatchesToPlayNow(
  matches: TournamentMatch[],
): MatchesToPlayGroup[] {
  const pendingMatches = matches.filter(match => match.status === 'pending')
  const finalPhaseMatches = pendingMatches.filter(
    match => match.stage === 'final_phase',
  )
  if (finalPhaseMatches.length > 0) {
    return [buildFinalPhaseGroup(finalPhaseMatches)]
  }
  return listPoolNumbers(pendingMatches).map(poolNumber =>
    buildCurrentRoundGroup(
      poolNumber,
      pendingMatches.filter(match => match.poolNumber === poolNumber),
    ),
  )
}

// Un championnat n'a pas de poule : un seul numéro, null.
function listPoolNumbers(matches: TournamentMatch[]): Array<number | null> {
  return [...new Set(matches.map(match => match.poolNumber))].sort(
    (first, second) => (first ?? 0) - (second ?? 0),
  )
}

function buildCurrentRoundGroup(
  poolNumber: number | null,
  pendingMatches: TournamentMatch[],
): MatchesToPlayGroup {
  const currentRound = Math.min(...pendingMatches.map(match => match.roundNumber))
  return {
    title:
      poolNumber === null
        ? `Manche ${currentRound}`
        : `${formatPoolName(poolNumber)} · manche ${currentRound}`,
    matches: pendingMatches
      .filter(match => match.roundNumber === currentRound)
      .map(match => ({ match, place: null })),
  }
}

function buildFinalPhaseGroup(
  finalPhaseMatches: TournamentMatch[],
): MatchesToPlayGroup {
  return {
    title: 'Phase finale',
    matches: finalPhaseMatches.map(match => ({
      match,
      place:
        match.bracketPlace === null ? null : formatBracketPlace(match.bracketPlace),
    })),
  }
}
