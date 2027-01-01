import { describe, it, expect } from 'vitest'
import type { CatalogGraph, CatalogObject } from './types'
import { findValues } from './find'

const object = (
  id: string,
  dcatClass: string,
  properties: Record<string, unknown> = {},
  links: Record<string, string[]> = {},
): CatalogObject => ({ id, dcatClass, properties, links, singleLinks: [] })

const graph = (objects: CatalogObject[]): CatalogGraph => ({
  rootId: objects[0].id,
  objects: new Map(objects.map((item) => [item.id, item])),
})

describe('findValues', () => {
  it('finds text in a string property, ignoring case', () => {
    const catalog = graph([object('d', 'Distribution', { downloadURL: 'https://OLD.agency.gov/a.csv' })])
    expect(findValues(catalog, 'old.agency.gov')).toEqual([
      { objectId: 'd', property: 'downloadURL', value: 'https://OLD.agency.gov/a.csv' },
    ])
  })

  it('reports the position of a matched list item', () => {
    const catalog = graph([object('d', 'Dataset', { keyword: ['water', 'rivers'] })])
    expect(findValues(catalog, 'RIVERS')).toEqual([{ objectId: 'd', property: 'keyword', value: 'rivers', position: 1 }])
  })

  it('skips @id and @type', () => {
    const catalog = graph([object('d', 'Dataset', { '@id': 'https://x/old', '@type': 'old' })])
    expect(findValues(catalog, 'old')).toEqual([])
  })

  it('lists a shared object once', () => {
    const catalog = graph([
      object('root', 'Catalog', {}, { dataset: ['a', 'b'] }),
      object('a', 'Dataset', {}, { publisher: ['p'] }),
      object('b', 'Dataset', {}, { publisher: ['p'] }),
      object('p', 'Organization', { name: 'Old Agency' }),
    ])
    expect(findValues(catalog, 'old agency')).toHaveLength(1)
  })

  it('limits the search to one property or one class', () => {
    const catalog = graph([
      object('a', 'Dataset', { title: 'old', description: 'old' }),
      object('b', 'Distribution', { title: 'old' }),
    ])
    expect(findValues(catalog, 'old', { property: 'title' }).map((match) => match.objectId)).toEqual(['a', 'b'])
    expect(findValues(catalog, 'old', { dcatClass: 'Distribution' }).map((match) => match.objectId)).toEqual(['b'])
  })

  it('matches nothing for empty text and ignores values that are not strings', () => {
    const catalog = graph([object('a', 'Dataset', { title: 'old', count: 5 })])
    expect(findValues(catalog, '')).toEqual([])
    expect(findValues(catalog, '5')).toEqual([])
  })
})
