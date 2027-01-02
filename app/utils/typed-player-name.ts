import type { PlayerOption } from './team-player-options'

export type ChosenPlayer = { userId: string | null, displayName: string }

function normalizeName(name: string): string {
  return name.trim().toLowerCase()
}

// Traduit un nom tapé, mais jamais confirmé dans la liste, en joueur choisi :
// l'invité qui porte exactement ce pseudo s'il est sélectionnable, sinon un
// joueur libre. null si rien n'a été tapé.
export function resolveTypedPlayer(
  typedName: string,
  options: PlayerOption[],
): ChosenPlayer | null {
  const trimmedName = typedName.trim()
  if (trimmedName === '') return null

  const matchingOption = options.find(
    option => !option.disabled && normalizeName(option.displayName) === normalizeName(trimmedName),
  )
  if (matchingOption !== undefined) {
    return { userId: matchingOption.userId, displayName: matchingOption.displayName }
  }
  return { userId: null, displayName: trimmedName }
}
