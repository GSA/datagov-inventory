import type { CatalogGraph } from '../catalog/types'
import { labelOf } from '../tree'

const MAX_NAMED = 10

export interface OtherDataset {
  objectId: string
  label: string
}

export interface DuplicateIdentifier {
  /** How many other datasets share the identifier. */
  others: number
  /** The first few of them, enough to name and link. */
  named: OtherDataset[]
}

/** Each dataset whose trimmed identifier another dataset also has, by object id. */
export function findDuplicateIdentifiers(catalog: CatalogGraph): Map<string, DuplicateIdentifier> {
  const groups = new Map<string, string[]>()
  for (const object of catalog.objects.values()) {
    const identifier = object.properties.identifier
    if (object.dcatClass !== 'Dataset' || typeof identifier !== 'string') continue
    const trimmed = identifier.trim()
    if (trimmed === '') continue
    const group = groups.get(trimmed)
    if (group) group.push(object.id)
    else groups.set(trimmed, [object.id])
  }

  const duplicates = new Map<string, DuplicateIdentifier>()
  for (const ids of groups.values()) {
    if (ids.length < 2) continue
    for (const id of ids) {
      const named = ids
        .slice(0, MAX_NAMED + 1)
        .filter((other) => other !== id)
        .slice(0, MAX_NAMED)
        .map((objectId) => ({ objectId, label: labelOf(catalog.objects.get(objectId)!) }))
      duplicates.set(id, { others: ids.length - 1, named })
    }
  }
  return duplicates
}
