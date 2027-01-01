// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { decompose } from '../catalog/decompose'
import type { CatalogGraph } from '../catalog/types'
import { findDuplicateIdentifiers } from './duplicateIdentifiers'

const dataset = (title: string, identifier?: unknown) => ({
  '@type': 'Dataset',
  title,
  description: title,
  ...(identifier === undefined ? {} : { identifier }),
})

const catalogOf = (datasets: object[], datasetSeries: object[] = []): CatalogGraph =>
  decompose(JSON.stringify({ '@type': 'Catalog', dataset: datasets, datasetSeries }))

const idOf = (catalog: CatalogGraph, title: string) =>
  [...catalog.objects.values()].find((object) => object.properties.title === title)!.id

const namedBy = (catalog: CatalogGraph, title: string) =>
  findDuplicateIdentifiers(catalog)
    .get(idOf(catalog, title))
    ?.named.map((other) => other.label)

describe('findDuplicateIdentifiers', () => {
  it('finds nothing when every identifier is different', () => {
    const catalog = catalogOf([dataset('A', 'one'), dataset('B', 'two')])

    expect(findDuplicateIdentifiers(catalog).size).toBe(0)
  })

  it('reports every dataset in a group, each naming the other', () => {
    const catalog = catalogOf([dataset('A', 'abc-123'), dataset('B', 'abc-123'), dataset('C', 'other')])

    expect(namedBy(catalog, 'A')).toEqual(['B'])
    expect(namedBy(catalog, 'B')).toEqual(['A'])
    expect(namedBy(catalog, 'C')).toBeUndefined()
  })

  it('gives the id and label of each other dataset, so the error can link to it', () => {
    const catalog = catalogOf([dataset('A', 'abc-123'), dataset('B', 'abc-123')])

    expect(findDuplicateIdentifiers(catalog).get(idOf(catalog, 'A'))).toEqual({
      others: 1,
      named: [{ objectId: idOf(catalog, 'B'), label: 'B' }],
    })
  })

  it('names the other two when three datasets share an identifier', () => {
    const catalog = catalogOf([dataset('A', 'x'), dataset('B', 'x'), dataset('C', 'x')])

    expect(namedBy(catalog, 'A')).toEqual(['B', 'C'])
    expect(namedBy(catalog, 'B')).toEqual(['A', 'C'])
    expect(namedBy(catalog, 'C')).toEqual(['A', 'B'])
    expect(findDuplicateIdentifiers(catalog).get(idOf(catalog, 'A'))?.others).toBe(2)
  })

  it('compares identifiers after trimming', () => {
    const catalog = catalogOf([dataset('A', ' abc-123 '), dataset('B', 'abc-123')])

    expect(namedBy(catalog, 'A')).toEqual(['B'])
    expect(namedBy(catalog, 'B')).toEqual(['A'])
  })

  it('is case-sensitive', () => {
    const catalog = catalogOf([dataset('A', 'ABC'), dataset('B', 'abc')])

    expect(findDuplicateIdentifiers(catalog).size).toBe(0)
  })

  it('ignores missing, empty and whitespace-only identifiers', () => {
    const catalog = catalogOf([dataset('A'), dataset('B'), dataset('C', ''), dataset('D', ''), dataset('E', '  '), dataset('F', ' ')])

    expect(findDuplicateIdentifiers(catalog).size).toBe(0)
  })

  it('ignores an identifier that is not text', () => {
    const catalog = catalogOf([dataset('A', 7), dataset('B', 7), dataset('C', ['x']), dataset('D', ['x'])])

    expect(findDuplicateIdentifiers(catalog).size).toBe(0)
  })

  it('includes datasets that are members of a dataset series', () => {
    const catalog = catalogOf(
      [dataset('A', 'abc-123')],
      [{ '@type': 'DatasetSeries', title: 'Series', seriesMember: [dataset('B', 'abc-123'), dataset('C', 'abc-123')] }],
    )

    expect(namedBy(catalog, 'A')).toEqual(['B', 'C'])
    expect(namedBy(catalog, 'B')).toEqual(['A', 'C'])
    expect(namedBy(catalog, 'C')).toEqual(['A', 'B'])
  })

  it('does not report a dataset as a duplicate of itself when it is linked from two places', () => {
    const catalog = catalogOf([dataset('A', 'abc-123')])
    const datasetId = idOf(catalog, 'A')
    const seriesId = 'series'
    const objects = new Map(catalog.objects)
    objects.set(seriesId, {
      id: seriesId,
      dcatClass: 'DatasetSeries',
      properties: { title: 'Series' },
      links: { seriesMember: [datasetId] },
      singleLinks: [],
    })
    const root = objects.get(catalog.rootId)!
    objects.set(root.id, { ...root, links: { ...root.links, datasetSeries: [seriesId] } })

    expect(findDuplicateIdentifiers({ ...catalog, objects }).size).toBe(0)
  })

  it('ignores identifiers on classes other than Dataset', () => {
    const catalog = decompose(
      JSON.stringify({
        '@type': 'Catalog',
        dataset: [dataset('A', 'abc-123')],
        service: [
          { '@type': 'DataService', title: 'S1', identifier: 'abc-123' },
          { '@type': 'DataService', title: 'S2', identifier: 'abc-123' },
        ],
      }),
    )

    expect(findDuplicateIdentifiers(catalog).size).toBe(0)
  })

  it('names at most 10 other datasets and keeps the true count', () => {
    const catalog = catalogOf(Array.from({ length: 12 }, (_, i) => dataset(`D${i}`, 'same')))
    const found = findDuplicateIdentifiers(catalog).get(idOf(catalog, 'D0'))!

    expect(found.others).toBe(11)
    expect(found.named.map((other) => other.label)).toEqual(Array.from({ length: 10 }, (_, i) => `D${i + 1}`))
  })
})
