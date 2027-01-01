import type { CatalogGraph } from './types'

export interface ValueMatch {
  objectId: string
  property: string
  /** The whole string or list item that holds the text. */
  value: string
  /** The item's index, for a list property. */
  position?: number
}

export interface FindScope {
  property?: string
  dcatClass?: string
}

const SKIPPED_PROPERTIES = new Set(['@id', '@type'])

/** Every string property value and list item that contains `text`, ignoring case, in document order. */
export function findValues(graph: CatalogGraph, text: string, scope: FindScope = {}): ValueMatch[] {
  if (text === '') return []
  const needle = text.toLowerCase()
  const holdsText = (value: unknown): value is string => typeof value === 'string' && value.toLowerCase().includes(needle)
  const matches: ValueMatch[] = []
  for (const object of graph.objects.values()) {
    if (scope.dcatClass && object.dcatClass !== scope.dcatClass) continue
    for (const [property, value] of Object.entries(object.properties)) {
      if (SKIPPED_PROPERTIES.has(property) || (scope.property && property !== scope.property)) continue
      if (Array.isArray(value)) {
        value.forEach((item, position) => {
          if (holdsText(item)) matches.push({ objectId: object.id, property, value: item, position })
        })
      } else if (holdsText(value)) {
        matches.push({ objectId: object.id, property, value })
      }
    }
  }
  return matches
}
