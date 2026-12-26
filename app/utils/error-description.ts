// Texte affiché par le toast d'erreur générique (useErrorToast).
//
// Filet : les refus connus ont leur propre traduction (utils/*-errors) et ne
// passent pas ici. Si l'un d'eux y arrive quand même, son message est un code
// de la base (« not_owner ») ou « unknown », jamais une phrase : on sert le
// message générique plutôt que le code.

const GENERIC_ERROR_DESCRIPTION = 'Réessayez dans un instant.'

// Un seul bloc de minuscules reliées par des soulignés : aucune phrase,
// française ou anglaise, n'a cette forme.
const DATABASE_CODE_PATTERN = /^[a-z0-9]+(_[a-z0-9]+)+$/

function messageIsTechnicalCode(message: string): boolean {
  return message === 'unknown' || DATABASE_CODE_PATTERN.test(message)
}

export function errorDescription(error: unknown): string {
  if (!(error instanceof Error)) return GENERIC_ERROR_DESCRIPTION
  const message = error.message.trim()
  if (message === '' || messageIsTechnicalCode(message)) return GENERIC_ERROR_DESCRIPTION
  return message
}
