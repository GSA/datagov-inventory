import { describe, expect, it } from 'vitest'
import type { CatalogGraph, CatalogObject } from './catalog/types'
import { filterTypeGroups, typeGroups } from './typeGroups'

const object = (id: string, dcatClass: string, title?: string, links: Record<string, string[]> = {}): CatalogObject => ({
  id,
  dcatClass,
  properties: title === undefined ? {} : { title },
  links,
  singleLinks: [],
})

const graph = (...list: CatalogObject[]): CatalogGraph => ({
  rootId: list[0].id,
  objects: new Map(list.map((o) => [o.id, o])),
})

const catalog = graph(
  object('c', 'Catalog', 'Agency Catalog', { dataset: ['d10', 'd2'], publisher: ['org'] }),
  object('d10', 'Dataset', 'Dataset 10', { publisher: ['org'], distribution: ['dist'] }),
  object('d2', 'Dataset', 'Dataset 2', { publisher: ['org'] }),
  object('org', 'Organization', 'Agency'),
  object('dist', 'Distribution'),
  object('loose', 'Organization', 'Prepared Agency'),
)

const labelsIn = (dcatClass: string) =>
  typeGroups(catalog)
    .find((g) => g.dcatClass === dcatClass)!
    .objects.map((o) => o.properties.title ?? o.id)

describe('typeGroups', () => {
  it('lists every object once, including one nothing links to', () => {
    const ids = typeGroups(catalog).flatMap((g) => g.objects.map((o) => o.id))
    expect(ids.sort()).toEqual([...catalog.objects.keys()].sort())
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('lists an object used in several places once', () => {
    const organizations = typeGroups(catalog).find((g) => g.dcatClass === 'Organization')!
    expect(organizations.objects.filter((o) => o.id === 'org')).toHaveLength(1)
  })

  it('orders groups by class label', () => {
    expect(typeGroups(catalog).map((g) => g.label)).toEqual(['Catalog', 'Dataset', 'Distribution', 'Organization'])
  })

  it('orders objects by label, numbers in order', () => {
    expect(labelsIn('Dataset')).toEqual(['Dataset 2', 'Dataset 10'])
    expect(labelsIn('Organization')).toEqual(['Agency', 'Prepared Agency'])
  })

  it('keeps an untitled object', () => {
    expect(labelsIn('Distribution')).toEqual(['dist'])
  })

  it('orders objects with the same label by id', () => {
    const twins = graph(object('root', 'Catalog', 'C'), object('b', 'Kind', 'Same'), object('a', 'Kind', 'Same'))
    expect(typeGroups(twins).find((g) => g.dcatClass === 'Kind')!.objects.map((o) => o.id)).toEqual(['a', 'b'])
  })
})

describe('filterTypeGroups', () => {
  it('keeps only groups with a match, in any case', () => {
    const { matches, groups } = filterTypeGroups(typeGroups(catalog), 'agency', 10)
    expect(matches).toBe(3)
    expect(groups.map((g) => g.dcatClass)).toEqual(['Catalog', 'Organization'])
  })

  it('returns nothing for no match', () => {
    expect(filterTypeGroups(typeGroups(catalog), 'zzz', 10)).toEqual({ matches: 0, groups: [] })
  })

  it('caps the objects it returns and still counts every match', () => {
    const { matches, groups } = filterTypeGroups(typeGroups(catalog), 'agency', 2)
    expect(matches).toBe(3)
    expect(groups.flatMap((g) => g.objects.map((o) => o.id))).toEqual(['c', 'org'])
  })
})
