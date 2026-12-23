// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { decompose } from '../catalog/decompose'
import { validateCatalog } from './validator'
import { missingRequiredFields } from './requiredFields'

const load = (files: Record<string, string>) =>
  Object.entries(files).map(([path, text]) => [path.slice(path.lastIndexOf('/') + 1), text] as const)
const valid = load(import.meta.glob<string>('../../fixtures/catalogs/valid/*.json', { eager: true, query: '?raw', import: 'default' }))
const invalid = load(import.meta.glob<string>('../../fixtures/catalogs/invalid/*.json', { eager: true, query: '?raw', import: 'default' }))
const fixture = (name: string) => [...valid, ...invalid].find(([file]) => file === name)![1]
const missingIn = (name: string) => missingRequiredFields(validateCatalog(decompose(fixture(name))))

describe('missingRequiredFields', () => {
  it.each(valid)('finds none in %s', (_name, text) => {
    expect(missingRequiredFields(validateCatalog(decompose(text)))).toEqual([])
  })

  it('lists the field an object lacks, by its label', () => {
    expect(missingIn('dataset-missing-title.json')).toEqual([{ objectId: '#/dataset/0', objectType: 'Dataset', fields: ['Title'] }])
  })

  it('lists a field the catalog itself lacks', () => {
    expect(missingIn('missing-dataset.json')).toEqual([{ objectId: '#', objectType: 'Catalog', fields: ['Dataset'] }])
  })

  it('leaves out errors that are not missing fields', () => {
    expect(missingIn('issued-not-a-date.json')).toEqual([])
  })

  it('lists every field an object lacks', () => {
    const catalog = decompose(fixture('dataset-with-distributions.json'))
    const dataset = catalog.objects.get('#/dataset/0')!
    const properties = Object.fromEntries(
      Object.entries(dataset.properties).filter(([key]) => key !== 'title' && key !== 'description'),
    )
    const objects = new Map(catalog.objects).set(dataset.id, { ...dataset, properties })

    expect(missingRequiredFields(validateCatalog({ ...catalog, objects }))).toEqual([
      { objectId: '#/dataset/0', objectType: 'Dataset', fields: expect.arrayContaining(['Title', 'Description']) },
    ])
  })
})
