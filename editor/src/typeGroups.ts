import type { CatalogGraph, CatalogObject } from './catalog/types'
import { classLabel } from './labels'
import { labelOf } from './tree'

export interface TypeGroup {
  dcatClass: string
  label: string
  objects: CatalogObject[]
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })

/** Every object once, grouped by class A to Z, each group's objects A to Z. */
export function typeGroups({ objects }: CatalogGraph): TypeGroup[] {
  const byClass = new Map<string, CatalogObject[]>()
  for (const object of objects.values()) {
    const list = byClass.get(object.dcatClass)
    if (list) list.push(object)
    else byClass.set(object.dcatClass, [object])
  }
  return [...byClass]
    .map(([dcatClass, list]) => ({
      dcatClass,
      label: classLabel(dcatClass),
      objects: list.sort((a, b) => collator.compare(labelOf(a), labelOf(b)) || collator.compare(a.id, b.id)),
    }))
    .sort((a, b) => collator.compare(a.label, b.label))
}

/**
 * The groups narrowed to objects whose label contains `needle` (lower case): the first `limit` matches in group order,
 * and how many match in all. Groups without a match are left out.
 */
export function filterTypeGroups(groups: readonly TypeGroup[], needle: string, limit: number) {
  let matches = 0
  const shown: TypeGroup[] = []
  for (const group of groups) {
    const objects = group.objects.filter((object) => labelOf(object).toLowerCase().includes(needle))
    if (objects.length === 0) continue
    const room = Math.max(0, limit - matches)
    matches += objects.length
    if (room > 0) shown.push({ ...group, objects: objects.slice(0, room) })
  }
  return { matches, groups: shown }
}
