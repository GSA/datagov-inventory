import type { CatalogGraph } from './types'
import { updateObject } from './edit'
import type { ValueMatch } from './find'

/** `value` with every occurrence of `find` (ignoring case) replaced. Plain text, not a pattern. */
export function replaceInValue(value: string, find: string, replacement: string): string {
  if (find === '') return value
  const needle = find.toLowerCase()
  let result = ''
  let copied = 0
  for (let at = 0; at <= value.length - find.length; ) {
    if (value.slice(at, at + find.length).toLowerCase() === needle) {
      result += value.slice(copied, at) + replacement
      at += find.length
      copied = at
    } else {
      at += 1
    }
  }
  return result + value.slice(copied)
}

const sameValue = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((item, i) => item === b[i]) : a === b

/**
 * The catalog with `find` replaced inside each matched value, and the ids of the objects that changed. A list
 * changes only at the matched items. An emptied field is removed, as when a user clears it in a form. Only
 * `properties` are read, so `@id`, `@type` and links stay as they were.
 */
export function replaceValues(
  graph: CatalogGraph,
  matches: readonly ValueMatch[],
  find: string,
  replacement: string,
): { catalog: CatalogGraph; changedIds: string[] } {
  const byObject = new Map<string, ValueMatch[]>()
  for (const match of matches) {
    const list = byObject.get(match.objectId)
    if (list) list.push(match)
    else byObject.set(match.objectId, [match])
  }

  let catalog = graph
  const changedIds: string[] = []
  for (const [objectId, objectMatches] of byObject) {
    const { properties } = catalog.objects.get(objectId)!
    const updates: Record<string, unknown> = {}
    for (const { property, position } of objectMatches) {
      const current = updates[property] ?? properties[property]
      if (position === undefined) {
        updates[property] = replaceInValue(current as string, find, replacement)
      } else {
        const items = [...(current as string[])]
        items[position] = replaceInValue(items[position], find, replacement)
        updates[property] = items
      }
    }
    for (const property of Object.keys(updates)) {
      if (sameValue(updates[property], properties[property])) delete updates[property]
    }
    const next = updateObject(catalog, objectId, { properties: updates })
    if (next !== catalog) {
      catalog = next
      changedIds.push(objectId)
    }
  }
  return { catalog, changedIds }
}
