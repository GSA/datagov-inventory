import type { CatalogGraph } from './types'

/** Whether two graph snapshots contain the same objects, properties, and ordered links. */
export function catalogGraphsEqual(a: CatalogGraph, b: CatalogGraph): boolean {
  if (a.rootId !== b.rootId || a.objects.size !== b.objects.size) return false

  const aObjects = [...a.objects]
  const bObjects = [...b.objects]
  return aObjects.every(([id, object], index) => {
    const [otherId, other] = bObjects[index] ?? []
    return id === otherId &&
      object.dcatClass === other?.dcatClass &&
      JSON.stringify(object.properties) === JSON.stringify(other?.properties) &&
      JSON.stringify(object.links) === JSON.stringify(other?.links) &&
      JSON.stringify(object.singleLinks) === JSON.stringify(other?.singleLinks)
  })
}
