// Formate une date ISO en chaîne lisible (ex : "3 mai 2026").
// Fonction pure : aucune dépendance à `Date.now()`, le résultat ne
// dépend que de l'entrée et de la locale fournie.
export function formatDate(isoDate: string, locale: string = 'fr-FR'): string {
  const dateToFormat = new Date(isoDate)
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dateToFormat)
}

// Date sans l'année quand c'est celle en cours : « 20 mars », « 28 décembre 2026 ».
export function formatShortDate(
  isoDate: string,
  todayIsoDate: string,
  locale: string = 'fr-FR',
): string {
  const isCurrentYear = isoDate.slice(0, 4) === todayIsoDate.slice(0, 4)
  if (!isCurrentYear) return formatDate(isoDate, locale)
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(
    new Date(isoDate),
  )
}

// Jour choisi dans un formulaire : « Samedi 20 mars », avec l'année si ce n'est
// pas celle en cours. `isoDate` est un jour sans heure (YYYY-MM-DD) : il se lit en
// UTC, sinon il reculerait d'un jour à l'ouest de Greenwich.
export function formatChosenDay(
  isoDate: string,
  todayIsoDate: string,
  locale: string = 'fr-FR',
): string {
  const isCurrentYear = isoDate.slice(0, 4) === todayIsoDate.slice(0, 4)
  const formattedDay = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: isCurrentYear ? undefined : 'numeric',
    timeZone: 'UTC',
  }).format(new Date(isoDate))
  return formattedDay.charAt(0).toUpperCase() + formattedDay.slice(1)
}

// Date locale d'un instant au format ISO (YYYY-MM-DD), dans la timezone du
// navigateur. `toLocaleDateString('en-CA')` renvoie exactement ce format —
// évite le piège de `toISOString()`, qui passe en UTC et peut renvoyer la
// date du lendemain en fin de soirée locale. Pure : l'instant est injecté.
export function toLocalIsoDate(date: Date): string {
  return date.toLocaleDateString('en-CA')
}

// Jour décalé d'un nombre de jours. Calcul en UTC : un changement d'heure ne
// fait ni sauter ni doubler un jour.
export function shiftIsoDate(isoDate: string, dayCount: number): string {
  const shiftedDate = new Date(`${isoDate}T00:00:00Z`)
  shiftedDate.setUTCDate(shiftedDate.getUTCDate() + dayCount)
  return shiftedDate.toISOString().slice(0, 10)
}
