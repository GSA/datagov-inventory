import { describe, it, expect } from 'vitest'
import type { CatalogGraph, CatalogObject } from './types'
import { findValues } from './find'
import { replaceInValue, replaceValues } from './replace'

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

describe('replaceInValue', () => {
  it('replaces every occurrence, ignoring case, and keeps the rest', () => {
    expect(replaceInValue('Old and OLD and old', 'old', 'new')).toBe('new and new and new')
  })

  it('leaves the value as it is when there is nothing to find', () => {
    expect(replaceInValue('old', '', 'new')).toBe('old')
  })

  it('treats the text as plain characters, not a pattern', () => {
    expect(replaceInValue('a.b and axb', 'a.b', '$&')).toBe('$& and axb')
  })
})

describe('replaceValues', () => {
  it('replaces inside the matched value, ignoring case, and keeps the rest of the value', () => {
    const catalog = graph([object('d', 'Distribution', { downloadURL: 'https://OLD.agency.gov/x/old.agency.gov/a.csv' })])
    const result = replaceValues(catalog, findValues(catalog, 'old.agency.gov'), 'old.agency.gov', 'data.agency.gov')
    expect(result.catalog.objects.get('d')!.properties.downloadURL).toBe('https://data.agency.gov/x/data.agency.gov/a.csv')
  })

  it('changes only the matched list item and keeps the order', () => {
    const catalog = graph([object('d', 'Dataset', { keyword: ['water', 'rivers', 'Water table'] })])
    const matches = findValues(catalog, 'water').filter((match) => match.position === 0)
    const { catalog: changed, changedIds } = replaceValues(catalog, matches, 'water', 'hydrology')
    expect(changed.objects.get('d')!.properties.keyword).toEqual(['hydrology', 'rivers', 'Water table'])
    expect(changedIds).toEqual(['d'])
  })

  it('changes only the chosen matches', () => {
    const catalog = graph([object('a', 'Dataset', { title: 'old' }), object('b', 'Dataset', { title: 'old' })])
    const { catalog: changed, changedIds } = replaceValues(catalog, findValues(catalog, 'old').slice(1), 'old', 'new')
    expect(changed.objects.get('a')!.properties.title).toBe('old')
    expect(changed.objects.get('b')!.properties.title).toBe('new')
    expect(changedIds).toEqual(['b'])
  })

  it('removes a field the replacement empties, and a list left with no items', () => {
    const catalog = graph([object('d', 'Dataset', { title: 'old', keyword: ['old'] })])
    const { catalog: changed } = replaceValues(catalog, findValues(catalog, 'old'), 'old', '')
    expect(changed.objects.get('d')!.properties).toEqual({})
  })

  it('never changes @id, @type or links', () => {
    const catalog = graph([
      object('d', 'Dataset', { '@id': 'old', '@type': 'old', title: 'old' }, { distribution: ['x'] }),
      object('x', 'Distribution'),
    ])
    const { catalog: changed } = replaceValues(catalog, findValues(catalog, 'old'), 'old', 'new')
    const dataset = changed.objects.get('d')!
    expect(dataset.properties['@id']).toBe('old')
    expect(dataset.properties['@type']).toBe('old')
    expect(dataset.links).toEqual({ distribution: ['x'] })
  })

  it('changes a shared object once and reports its id once', () => {
    const catalog = graph([
      object('root', 'Catalog', {}, { dataset: ['a', 'b'] }),
      object('a', 'Dataset', {}, { publisher: ['p'] }),
      object('b', 'Dataset', {}, { publisher: ['p'] }),
      object('p', 'Organization', { name: 'Old Agency' }),
    ])
    const { catalog: changed, changedIds } = replaceValues(catalog, findValues(catalog, 'old'), 'old', 'New')
    expect(changedIds).toEqual(['p'])
    expect(changed.objects.get('p')!.properties.name).toBe('New Agency')
  })

  it('returns the same graph and no ids when nothing is chosen', () => {
    const catalog = graph([object('d', 'Dataset', { title: 'old' })])
    const result = replaceValues(catalog, [], 'old', 'new')
    expect(result.catalog).toBe(catalog)
    expect(result.changedIds).toEqual([])
  })

  it('does not report an object whose value is the same after the replacement', () => {
    const catalog = graph([object('d', 'Dataset', { title: 'old' })])
    const result = replaceValues(catalog, findValues(catalog, 'old'), 'old', 'old')
    expect(result.catalog).toBe(catalog)
    expect(result.changedIds).toEqual([])
  })

  it('does not change the input graph', () => {
    const catalog = graph([object('d', 'Dataset', { title: 'old' })])
    replaceValues(catalog, findValues(catalog, 'old'), 'old', 'new')
    expect(catalog.objects.get('d')!.properties.title).toBe('old')
  })
})
