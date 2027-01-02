// Champ facultatif : laissé vide (ou rempli d'espaces), il vaut undefined.
export function trimmedOrUndefined(text: string): string | undefined {
  const trimmedText = text.trim()
  return trimmedText === '' ? undefined : trimmedText
}
