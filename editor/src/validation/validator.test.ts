// @vitest-environment node
// Runs without a DOM, which proves validation needs none (it runs in a worker).
import { describe, it, expect } from 'vitest'
import { decompose } from '../catalog/decompose'
import { createLinked, updateObject } from '../catalog/edit'
import type { CatalogGraph } from '../catalog/types'
import { validateDocument as runtimeValidator } from '../schema/validator'
import { validateDocument as precompiledValidator } from '../generated/validateDocument'
import { pointersOf, validateCatalog } from './validator'

const load = (files: Record<string, string>) =>
  Object.entries(files).map(([path, text]) => [path.slice(path.lastIndexOf('/') + 1), text] as const)
const valid = load(import.meta.glob<string>('../../fixtures/catalogs/valid/*.json', { eager: true, query: '?raw', import: 'default' }))
const invalid = load(import.meta.glob<string>('../../fixtures/catalogs/invalid/*.json', { eager: true, query: '?raw', import: 'default' }))
const duplicateFixtures = load(import.meta.glob<string>('../../fixtures/catalogs/duplicates/*.json', { eager: true, query: '?raw', import: 'default' }))
const fixture = (name: string) => [...valid, ...invalid].find(([file]) => file === name)![1]

const resultFor = (catalog: CatalogGraph, objectId: string) =>
  validateCatalog(catalog).objectResults.find((r) => r.objectId === objectId)!

describe('precompiled validator', () => {
  it.each([...valid, ...invalid])('agrees with the runtime validator on %s (run npm run generate:validator if not)', (_name, text) => {
    const document = JSON.parse(text)
    const errorsOf = (validate: typeof runtimeValidator) => {
      validate(document)
      return (validate.errors ?? []).map(({ instancePath, keyword }) => `${instancePath} ${keyword}`)
    }
    expect(errorsOf(precompiledValidator)).toEqual(errorsOf(runtimeValidator))
  })
})

describe('validateCatalog', () => {
  it.each(valid)('finds no errors in %s', (_name, text) => {
    const result = validateCatalog(decompose(text))

    expect(result.valid).toBe(true)
    expect(result.totalErrors).toBe(0)
    expect(result.errorSummary).toEqual({})
    expect(result.objectResults.every((r) => r.valid)).toBe(true)
  })

  it('gives a missing required property to the object that lacks it', () => {
    const result = resultFor(decompose(fixture('dataset-missing-title.json')), '#/dataset/0')

    expect(result.valid).toBe(false)
    expect(result.errors).toContainEqual(
      expect.objectContaining({ type: 'required', field: 'Title', message: 'Title is required', instancePath: '' }),
    )
  })

  it('gives errors to the deepest object, with paths relative to it', () => {
    const catalog = decompose(fixture('contact-email-not-mailto.json'))
    const result = validateCatalog(catalog)

    expect(resultFor(catalog, '#/dataset/0/contactPoint').errors).toContainEqual(
      expect.objectContaining({ type: 'pattern', instancePath: '/hasEmail' }),
    )
    expect(resultFor(catalog, '#/dataset/0').errors.every((e) => e.instancePath.startsWith('/contactPoint'))).toBe(true)
    expect(result.errorSummary.Kind).toBeGreaterThan(0)
  })

  it('gives errors at the top level to the root object', () => {
    const result = resultFor(decompose(fixture('missing-dataset.json')), '#')

    expect(result.errors).toContainEqual(expect.objectContaining({ type: 'required', field: 'Dataset' }))
  })

  it('locates objects where they are after edits, not where they were loaded from', () => {
    const catalog = decompose(fixture('dataset-with-distributions.json'))
    const dataset = catalog.objects.get('#/dataset/0')!
    const second = catalog.objects.get('#/dataset/0/distribution/1')!
    const objects = new Map(catalog.objects)
    objects.set(dataset.id, { ...dataset, links: { ...dataset.links, distribution: [second.id] } })
    objects.set(second.id, { ...second, properties: { ...second.properties, accessURL: 'not a url' } })
    const edited = { ...catalog, objects }

    expect(pointersOf(edited).get('/dataset/0/distribution/0')).toBe(second.id)
    expect(resultFor(edited, second.id).errors).toContainEqual(
      expect.objectContaining({ field: 'Access URL', instancePath: '/accessURL' }),
    )
  })

  it('drops the URL error once a bad URL is cleared', () => {
    const { catalog, id } = createLinked(
      decompose(fixture('dataset-with-distributions.json')),
      '#/dataset/0',
      'page',
      'Document',
      false,
      () => 'document',
    )
    const withBadUrl = updateObject(catalog, id, { properties: { title: 'User guide', accessURL: 'not a url' } })
    expect(resultFor(withBadUrl, id).errors).toContainEqual(expect.objectContaining({ instancePath: '/accessURL' }))

    const cleared = updateObject(withBadUrl, id, { properties: { accessURL: '' } })

    expect(resultFor(cleared, id)).toMatchObject({ valid: true, errors: [] })
  })

  it('says a cleared required field is missing', () => {
    const catalog = updateObject(decompose(fixture('dataset-with-distributions.json')), '#/dataset/0', {
      properties: { title: '' },
    })

    expect(resultFor(catalog, '#/dataset/0').errors).toContainEqual(
      expect.objectContaining({ type: 'required', field: 'Title', message: 'Title is required', instancePath: '' }),
    )
  })

  it('reports a value that fits no anyOf branch once, not once per branch', () => {
    const catalog = decompose(fixture('issued-not-a-date.json'))

    expect(resultFor(catalog, '#/dataset/0').errors).toEqual([
      expect.objectContaining({
        type: 'anyOf',
        field: 'Issued',
        message: '"January 15, 2024" is not in an accepted form',
        instancePath: '/issued',
      }),
    ])
  })

  const withDatasetProperty = (name: string, property: string, value: unknown): CatalogGraph => {
    const catalog = decompose(fixture(name))
    const dataset = catalog.objects.get('#/dataset/0')!
    const objects = new Map(catalog.objects)
    objects.set(dataset.id, { ...dataset, properties: { ...dataset.properties, [property]: value } })
    return { ...catalog, objects }
  }

  it('shows the entered value in the error', () => {
    const catalog = withDatasetProperty('modified-date-time-without-t.json', 'modified', 'bug')

    expect(resultFor(catalog, '#/dataset/0').errors).toEqual([
      expect.objectContaining({ field: 'Modified', message: '"bug" is not in an accepted form' }),
    ])
  })

  it('cuts a long entered value with an ellipsis', () => {
    const catalog = withDatasetProperty('modified-date-time-without-t.json', 'modified', 'x'.repeat(100))

    expect(resultFor(catalog, '#/dataset/0').errors).toEqual([
      expect.objectContaining({ message: `"${'x'.repeat(59)}…" is not in an accepted form` }),
    ])
  })

  it('shows the value of a nested object relative to that object', () => {
    const result = resultFor(decompose(fixture('contact-email-not-mailto.json')), '#/dataset/0/contactPoint')

    expect(result.errors).toContainEqual(
      expect.objectContaining({ field: 'Email', message: '"data@example.gov" must match the expected format' }),
    )
  })

  it('leaves a required error as it is', () => {
    const missing = resultFor(decompose(fixture('dataset-missing-title.json')), '#/dataset/0')

    expect(missing.errors).toContainEqual(expect.objectContaining({ type: 'required', message: 'Title is required' }))
  })

  it('gives an object only the error that says what is wrong, not its own accepted-form error', () => {
    const contact = resultFor(decompose(fixture('contact-email-not-mailto.json')), '#/dataset/0/contactPoint')
    const identifier = resultFor(decompose(fixture('identifier-issued-not-a-date.json')), '#/dataset/0/otherIdentifier/0')

    expect(contact.errors).toEqual([expect.objectContaining({ type: 'pattern', field: 'Email', instancePath: '/hasEmail' })])
    expect(identifier.errors).toEqual([
      expect.objectContaining({
        type: 'anyOf',
        field: 'Issued',
        message: '"January 15, 2024" is not in an accepted form',
        instancePath: '/issued',
      }),
    ])
  })

  it('says a period of time needs a start or an end date', () => {
    const result = resultFor(decompose(fixture('period-of-time-no-dates.json')), '#/dataset/0/temporal/0')

    expect(result.errors).toEqual([
      expect.objectContaining({
        type: 'anyOf',
        field: 'Object',
        message: 'must have at least one of: Start date, End date',
        instancePath: '',
      }),
    ])
  })

  it('counts the period of time as invalid', () => {
    expect(validateCatalog(decompose(fixture('period-of-time-no-dates.json'))).valid).toBe(false)
  })

  it.each(invalid)('never reports a bare accepted-form error for %s', (_name, text) => {
    const messages = validateCatalog(decompose(text)).objectResults.flatMap((r) => r.errors.map((e) => e.message))

    expect(messages).not.toContain('is not in an accepted form')
  })

  it('counts errors by class so the summary adds up to the total', () => {
    const result = validateCatalog(decompose(fixture('contact-email-not-mailto.json')))
    const summed = Object.values(result.errorSummary).reduce((sum, count) => sum + count, 0)

    expect(result.valid).toBe(false)
    expect(summed).toBe(result.totalErrors)
  })
})

describe('duplicate identifiers', () => {
  const duplicates = () =>
    decompose(duplicateFixtures.find(([file]) => file === 'duplicate-dataset-identifiers.json')![1])

  it('gives an Identifier error to every dataset in the group, naming the other', () => {
    const catalog = duplicates()
    const result = validateCatalog(catalog)

    expect(result.valid).toBe(false)
    expect(result.errorSummary).toEqual({ Dataset: 2 })
    expect(result.totalErrors).toBe(2)
    expect(resultFor(catalog, '#/dataset/0').errors).toEqual([
      expect.objectContaining({
        field: 'Identifier',
        type: 'duplicate',
        severity: 'error',
        instancePath: '/identifier',
        message: 'Identifier is also used by 1 other dataset: Water quality readings',
        related: [{ objectId: '#/dataset/1', label: 'Water quality readings' }],
      }),
    ])
    expect(resultFor(catalog, '#/dataset/1').errors).toEqual([
      expect.objectContaining({
        message: 'Identifier is also used by 1 other dataset: Air quality readings',
        related: [{ objectId: '#/dataset/0', label: 'Air quality readings' }],
      }),
    ])
    expect(resultFor(catalog, '#/dataset/2').valid).toBe(true)
  })

  it('clears both errors when one identifier is made unique', () => {
    const catalog = duplicates()
    const second = catalog.objects.get('#/dataset/1')!
    const edited = updateObject(catalog, second.id, { properties: { ...second.properties, identifier: 'abc-456' } })

    expect(validateCatalog(edited).valid).toBe(true)
  })

  it('adds the duplicate error to the schema errors of the same dataset', () => {
    const catalog = duplicates()
    const first = catalog.objects.get('#/dataset/0')!
    const edited = updateObject(catalog, first.id, { properties: { ...first.properties, issued: 'not a date' } })

    expect(resultFor(edited, first.id).errors.map((error) => error.type)).toEqual(expect.arrayContaining(['duplicate']))
    expect(resultFor(edited, first.id).errors.length).toBeGreaterThan(1)
  })
})
