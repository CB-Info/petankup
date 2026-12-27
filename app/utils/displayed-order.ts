type Identified = { id: string }

// Range les éléments relus dans l'ordre déjà affiché, pour que rien ne change
// de place sous les yeux du lecteur. Les nouveaux viennent à la fin, dans leur
// ordre de lecture ; les disparus sont retirés.
export function keepDisplayedOrder<Item extends Identified>(
  displayedItems: Item[],
  rereadItems: Item[],
): Item[] {
  const rereadItemById = new Map(rereadItems.map(item => [item.id, item]))
  const displayedIds = new Set(displayedItems.map(item => item.id))

  const stillPresentItems = displayedItems.flatMap(
    item => rereadItemById.get(item.id) ?? [],
  )
  const newItems = rereadItems.filter(item => !displayedIds.has(item.id))
  return [...stillPresentItems, ...newItems]
}
