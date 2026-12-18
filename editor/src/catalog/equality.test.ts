import { describe, expect, it } from 'vitest'
import type { CatalogGraph, CatalogObject } from './types'
import { catalogGraphsEqual } from './equality'

const graph = (): CatalogGraph => ({
  rootId: 'root',
  objects: new Map<string, CatalogObject>([
    ['root', {
      id: 'root',
      dcatClass: 'Catalog',
      properties: { title: 'Example' },
      links: { dataset: ['dataset', 'dataset-2'] },
      singleLinks: [],
    }],
    ['dataset', {
      id: 'dataset',
      dcatClass: 'Dataset',
      properties: { title: 'A dataset' },
      links: {},
      singleLinks: [],
    }],
    ['dataset-2', {
      id: 'dataset-2',
      dcatClass: 'Dataset',
      properties: { title: 'Another dataset' },
      links: {},
      singleLinks: [],
    }],
  ]),
})

describe('catalogGraphsEqual', () => {
  it('recognizes an equivalent restored graph', () => {
    expect(catalogGraphsEqual(graph(), graph())).toBe(true)
  })

  it('detects changed properties and changed link order', () => {
    const original = graph()
    const changed = graph()
    changed.objects.get('dataset')!.properties.title = 'Updated'
    expect(catalogGraphsEqual(original, changed)).toBe(false)

    const reorderedLinks = graph()
    reorderedLinks.objects.get('root')!.links.dataset.reverse()
    expect(catalogGraphsEqual(original, reorderedLinks)).toBe(false)
  })
})
