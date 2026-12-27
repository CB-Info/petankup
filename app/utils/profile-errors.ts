import type { ProfileErrorCode } from '../types'

// Switch exhaustif sans default : TypeScript signalera tout code ajouté à
// ProfileErrorCode qui ne serait pas traduit ici.
export function profileErrorMessage(code: ProfileErrorCode): string {
  switch (code) {
    case 'display_name_taken':
      return 'Ce pseudo est déjà utilisé. Choisissez-en un autre.'
  }
}
