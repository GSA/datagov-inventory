// @vitest-environment node
// Runs without a DOM, which proves decompose needs none (it must also run in a worker).
import { describe, expect, it } from 'vitest'
import type { CatalogGraph } from './types'
import { DEFAULT_LIMITS, DecomposeError, checkSize, decompose } from './decompose'
import { largeCatalog } from '../../fixtures/largeCatalog'

const load = (files: Record<string, string>) =>
  Object.entries(files).map(([path, text]) => [path.slice(path.lastIndexOf('/') + 1), text] as const)
const valid = load(import.meta.glob<string>('../../fixtures/catalogs/valid/*.json', { eager: true, query: '?raw', import: 'default' }))
const invalid = load(import.meta.glob<string>('../../fixtures/catalogs/invalid/*.json', { eager: true, query: '?raw', import: 'default' }))

const countByClass = ({ objects }: CatalogGraph) => {
  const counts: Record<string, number> = {}
  for (const { dcatClass } of objects.values()) counts[dcatClass] = (counts[dcatClass] ?? 0) + 1
  return counts
}
const json = (value: unknown) => JSON.stringify(value)
/** The code and message decompose fails with. */
const failure = (run: () => unknown) => {
  try {
    run()
  } catch (error) {
    if (error instanceof DecomposeError) return [error.code, error.message]
    throw error
  }
  return ['no error']
}

/** The plain JSON form of a decomposed catalog, as stored in fixtures/decomposed for other implementations to share. */
const plainForm = ({ rootId, objects }: CatalogGraph) => ({
  rootId: rootId,
  objects: [...objects.values()].map((o) => ({ ...o, properties: { ...o.properties }, links: { ...o.links } })),
})

describe('decompose: fixture catalogs', () => {
  // Byte for byte, so ids, classes, scalars, link order and singleLinks are all part of the contract.
  // Regenerate with `npx vitest run -u` and review the diff.
  it.each(valid)('%s decomposes exactly as fixtures/decomposed records', async (name, text) => {
    await expect(`${JSON.stringify(plainForm(decompose(text)), null, 2)}\n`).toMatchFileSnapshot(
      `../../fixtures/decomposed/${name}`,
    )
  })

  it('has a golden file for each valid fixture and no others', () => {
    const golden = Object.keys(import.meta.glob('../../fixtures/decomposed/*.json')).map((path) => path.slice(path.lastIndexOf('/') + 1))
    expect(golden.sort()).toEqual(valid.map(([name]) => name).sort())
  })

  // Schema errors never stop a document loading.
  const invalidCounts: Record<string, Record<string, number>> = {
    'contact-email-not-mailto.json': { Catalog: 1, Dataset: 1, Kind: 1 },
    'dataset-missing-title.json': { Catalog: 1, Dataset: 1, Kind: 1 },
    'dataset-not-an-array.json': { Catalog: 1, Dataset: 1, Kind: 1 },
    'distribution-download-url-not-an-iri.json': { Catalog: 1, Dataset: 1, Kind: 1, Distribution: 1 },
    'identifier-issued-not-a-date.json': { Catalog: 1, Dataset: 1, Kind: 1, Identifier: 1 },
    'issued-not-a-date.json': { Catalog: 1, Dataset: 1, Kind: 1 },
    'period-of-time-no-dates.json': { Catalog: 1, Dataset: 1, Kind: 1, PeriodOfTime: 1 },
    'missing-dataset.json': { Catalog: 1 },
    'modified-date-time-without-t.json': { Catalog: 1, Dataset: 1, Kind: 1 },
    'unknown-accrual-periodicity.json': { Catalog: 1, Dataset: 1, Kind: 1 },
  }
  it.each(invalid)('%s, which has schema errors, still decomposes', (name, text) => {
    const catalog = decompose(text)
    expect(catalog.objects.get(catalog.rootId)?.dcatClass).toBe('Catalog')
    expect(countByClass(catalog)).toEqual(invalidCounts[name])
  })

  it('links a single dataset where the schema requires an array, and records it as single', () => {
    const [, text] = invalid.find(([name]) => name === 'dataset-not-an-array.json')!
    const catalog = decompose(text).objects.get('#')!
    expect(catalog.links).toEqual({ dataset: ['#/dataset'] })
    expect(catalog.singleLinks).toEqual(['dataset'])
  })
})

describe('decompose: shape rules', () => {
  const catalogOf = (datasets: unknown[], extra: object = {}) => json({ '@type': 'Catalog', ...extra, dataset: datasets })
  const dataset = (title: string, extra: object = {}) => ({ '@type': 'Dataset', title, ...extra })

  it('keeps array order in links and in scalar arrays', () => {
    const { objects } = decompose(
      catalogOf([dataset('C', { keyword: ['z', 'a', 'm'] }), dataset('A'), dataset('B')]),
    )
    const titles = objects.get('#')!.links.dataset.map((id) => objects.get(id)!.properties.title)
    expect(titles).toEqual(['C', 'A', 'B'])
    expect(objects.get('#/dataset/0')!.properties.keyword).toEqual(['z', 'a', 'm'])
  })

  it('keeps unknown properties unchanged, including nested objects, and does not decompose them', () => {
    const unknown = { nested: [1, { '@type': 'Dataset', title: 'not a link' }], flag: true }
    const { objects } = decompose(catalogOf([dataset('A', { 'x-agency': unknown, rank: 3 })], { 'x-extra': 'kept' }))
    expect(objects.get('#')!.properties['x-extra']).toBe('kept')
    expect(objects.get('#/dataset/0')!.properties).toEqual(expect.objectContaining({ 'x-agency': unknown, rank: 3 }))
    expect(objects.size).toBe(2)
  })

  it('keeps __proto__, constructor and prototype keys as plain data without polluting prototypes', () => {
    const text =
      '{"@type":"Catalog","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},' +
      '"dataset":[{"@type":"Dataset","title":"A","toString":"x","hasOwnProperty":1,"__proto__":{"@type":"Dataset"}}]}'
    const { objects } = decompose(text)
    const root = objects.get('#')!
    expect(Object.getPrototypeOf(root.properties)).toBeNull()
    expect(Object.getPrototypeOf(root.links)).toBeNull()
    expect(Object.keys(root.properties)).toEqual(['@type', '__proto__', 'constructor'])
    expect(root.properties['__proto__']).toEqual({ polluted: true })
    expect(root.properties['constructor']).toEqual({ prototype: { polluted: true } })
    expect(Object.keys(objects.get('#/dataset/0')!.properties)).toEqual(['@type', 'title', 'toString', 'hasOwnProperty', '__proto__'])
    expect(objects.size).toBe(2)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('keeps a class-valued property as written when it is not an object or a list of objects', () => {
    const mixed = ['Environment', { '@type': 'Concept', prefLabel: 'Air' }]
    const dataset0 = decompose(catalogOf([dataset('A', { theme: mixed, distribution: [] })])).objects.get('#/dataset/0')!
    expect(dataset0.properties).toEqual(expect.objectContaining({ theme: mixed, distribution: [] }))
    expect(Object.keys(dataset0.links)).toEqual([])
  })

  it('takes the class from the schema, or a subclass @type, and keeps the @type', () => {
    const { objects } = decompose(
      json({
        '@type': 'Catalog',
        publisher: { '@type': 'Organization', name: 'A', subOrganizationOf: [{ name: 'Parent' }] },
        creator: { name: 'An agent' },
        contactPoint: [{ '@type': 'vcard:Kind' }],
        dataset: [{ '@type': 'Catalog', dataset: [{}] }],
      }),
    )
    // The schema allows an Agent; an Organization is one, so its own links are followed.
    expect(objects.get('#/publisher')!.dcatClass).toBe('Organization')
    expect(objects.get('#/publisher/subOrganizationOf/0')!.dcatClass).toBe('Organization')
    expect(objects.get('#/creator')!.dcatClass).toBe('Agent')
    expect(objects.get('#/contactPoint/0')!.dcatClass).toBe('Kind')
    // A Catalog in a dataset slot is decomposed as the Dataset the schema expects: its "dataset" is unknown to Dataset.
    expect(objects.get('#/dataset/0')!.dcatClass).toBe('Dataset')
    expect(objects.get('#/dataset/0')!.properties.dataset).toEqual([{}])
    expect(objects.size).toBe(6)
  })

  it('follows a class into itself ("$ref": "#") and ids it by JSON Pointer', () => {
    const { objects } = decompose(json({ '@type': 'Catalog', catalog: [{ '@type': 'Catalog', dataset: [dataset('A')] }] }))
    expect([...objects.keys()]).toEqual(['#', '#/catalog/0', '#/catalog/0/dataset/0'])
  })

  it('treats a top level with no @type but Catalog properties as a Catalog, and accepts any DCAT class at the top', () => {
    expect(decompose(json({ dataset: [] })).objects.get('#')!.dcatClass).toBe('Catalog')
    expect(decompose(json({ '@type': 'Dataset', title: 'A' })).objects.get('#')!.dcatClass).toBe('Dataset')
  })

  it('ignores a UTF-8 byte order mark and keeps unicode as written', () => {
    const { objects } = decompose(`\uFEFF${catalogOf([dataset('Qualité 🌫️ \u202Etxt.exe')])}`)
    expect(objects.get('#/dataset/0')!.properties.title).toBe('Qualité 🌫️ \u202Etxt.exe')
  })
})

// ADR 0008, "Convergence of identical objects" (GSA/data.gov#6546). Replaces #20's "nothing is merged".
describe('decompose: merging identical objects', () => {
  const catalogOf = (datasets: unknown[], extra: object = {}) => json({ '@type': 'Catalog', ...extra, dataset: datasets })
  const dataset = (title: string, extra: object = {}) => ({ '@type': 'Dataset', title, ...extra })
  const ssa = { '@type': 'Organization', name: 'Social Security Administration' }
  /** Each dataset's links for `property`. */
  const linksOf = (catalog: CatalogGraph, property: string) =>
    catalog.objects.get('#')!.links.dataset.map((id) => catalog.objects.get(id)!.links[property])

  it('makes identical publishers, the catalog one included, one shared object linked from every place', () => {
    const catalog = decompose(catalogOf([dataset('A', { publisher: ssa }), dataset('B', { publisher: ssa })], { publisher: ssa }))
    expect(countByClass(catalog)).toEqual({ Catalog: 1, Dataset: 2, Organization: 1 })
    expect(catalog.objects.get('#')!.links.publisher).toEqual(['#/publisher'])
    expect(linksOf(catalog, 'publisher')).toEqual([['#/publisher'], ['#/publisher']])
    expect(catalog.merged).toBe(2)
  })

  it('never merges datasets, catalogs or dataset series, even with the same @id, but merges what is inside them', () => {
    const twin = dataset('Twin', { '@id': 'https://example.gov/same', publisher: { name: 'Agency' } })
    const catalog = decompose(
      catalogOf([twin, twin], {
        catalog: [{ '@type': 'Catalog', title: 'Sub' }, { '@type': 'Catalog', title: 'Sub' }],
        datasetSeries: [{ '@type': 'DatasetSeries', title: 'S' }, { '@type': 'DatasetSeries', title: 'S' }],
      }),
    )
    expect(countByClass(catalog)).toEqual({ Catalog: 3, DatasetSeries: 2, Dataset: 2, Organization: 1 })
    expect(catalog.objects.get('#')!.links.dataset).toEqual(['#/dataset/0', '#/dataset/1'])
    expect(linksOf(catalog, 'publisher')).toEqual([['#/dataset/0/publisher'], ['#/dataset/0/publisher']])
    expect(catalog.merged).toBe(1)
  })

  it('ignores key order, keeping the first copy, its key order and its id', () => {
    const first = { '@type': 'Kind', fn: 'Data Team', hasEmail: 'mailto:data@example.gov', 'x-note': { a: 1, b: [1, 2] } }
    const reordered = { 'x-note': { b: [1, 2], a: 1 }, hasEmail: 'mailto:data@example.gov', fn: 'Data Team', '@type': 'Kind' }
    const catalog = decompose(catalogOf([dataset('A', { contactPoint: [first] }), dataset('B', { contactPoint: [reordered] })]))
    expect(linksOf(catalog, 'contactPoint')).toEqual([['#/dataset/0/contactPoint/0'], ['#/dataset/0/contactPoint/0']])
    expect(Object.keys(catalog.objects.get('#/dataset/0/contactPoint/0')!.properties)).toEqual(Object.keys(first))
    expect(catalog.objects.has('#/dataset/1/contactPoint/0')).toBe(false)
  })

  it.each([
    ['trailing space', { name: 'Agency ' }],
    ['case', { name: 'agency' }],
    ['array order', { name: 'Agency', altLabel: ['b', 'a'] }],
    ['an extra property', { name: 'Agency', altLabel: ['a', 'b'], mbox: 'mailto:a@example.gov' }],
    ['a missing property', { name: 'Agency' }],
    ['a number for a string', { name: 'Agency', altLabel: ['a', 'b'], notation: 1 }],
    ['a different @id', { '@id': 'https://example.gov/other', name: 'Agency', altLabel: ['a', 'b'] }],
    ['an @id where the other has none', { '@id': 'https://example.gov/agency', name: 'Agency', altLabel: ['a', 'b'] }],
  ])('keeps objects that differ by %s separate: equality is exact, with no normalization', (_case, other) => {
    const agency = { '@type': 'Organization', name: 'Agency', altLabel: ['a', 'b'], notation: '1' }
    const catalog = decompose(
      catalogOf([dataset('A', { publisher: agency }), dataset('B', { publisher: { '@type': 'Organization', ...other } })]),
    )
    expect(linksOf(catalog, 'publisher')).toEqual([['#/dataset/0/publisher'], ['#/dataset/1/publisher']])
    expect(catalog.merged).toBe(0)
  })

  it('merges objects with the same @id and the same content', () => {
    const agency = { '@id': 'https://example.gov/agency', name: 'Agency' }
    const catalog = decompose(catalogOf([dataset('A', { publisher: agency }), dataset('B', { publisher: { ...agency } })]))
    expect(linksOf(catalog, 'publisher')).toEqual([['#/dataset/0/publisher'], ['#/dataset/0/publisher']])
  })

  it('keeps identical JSON of different classes separate', () => {
    const catalog = decompose(catalogOf([dataset('A', { contactPoint: [{}], publisher: {} })]))
    expect(countByClass(catalog)).toEqual({ Catalog: 1, Dataset: 1, Kind: 1, Organization: 1 })
    // A catalog's publisher may be any Agent, a dataset's must be an Organization: with no @type they differ.
    const agency = { name: 'Agency' }
    const untyped = decompose(catalogOf([dataset('A', { publisher: agency })], { publisher: agency }))
    expect(countByClass(untyped)).toEqual({ Catalog: 1, Dataset: 1, Agent: 1, Organization: 1 })
  })

  it('compares from the leaves up: parents merge once their children have, and not if any child differs', () => {
    const parent = { '@type': 'Organization', name: 'Social Security Administration' }
    const office = (child: object) => ({ '@type': 'Organization', name: 'Office of Data', subOrganizationOf: [child] })
    const catalog = decompose(
      catalogOf([
        dataset('A', { publisher: office(parent) }),
        dataset('B', { publisher: office({ ...parent }) }),
        dataset('C', { publisher: office({ ...parent, name: 'Other' }) }),
      ]),
    )
    expect(linksOf(catalog, 'publisher')).toEqual([['#/dataset/0/publisher'], ['#/dataset/0/publisher'], ['#/dataset/2/publisher']])
    expect(catalog.objects.get('#/dataset/0/publisher')!.links.subOrganizationOf).toEqual(['#/dataset/0/publisher/subOrganizationOf/0'])
    expect(countByClass(catalog)).toEqual({ Catalog: 1, Dataset: 3, Organization: 4 })
    expect(catalog.merged).toBe(2) // B's office and its parent
  })

  it('merges a child but not its parents when one writes the link as one object and the other as a list of one', () => {
    const parent = { name: 'Parent' }
    const office = (subOrganizationOf: unknown) => ({ '@type': 'Organization', name: 'Office', subOrganizationOf })
    const catalog = decompose(
      catalogOf([dataset('A', { publisher: office(parent) }), dataset('B', { publisher: office([parent]) })]),
    )
    expect(linksOf(catalog, 'publisher')).toEqual([['#/dataset/0/publisher'], ['#/dataset/1/publisher']])
    expect(catalog.objects.get('#/dataset/1/publisher')!.links.subOrganizationOf).toEqual(['#/dataset/0/publisher/subOrganizationOf'])
    expect(catalog.merged).toBe(1)
  })

  it('merges identical distributions, but never lists one object twice in a field', () => {
    const csv = { '@type': 'Distribution', title: 'CSV', downloadURL: 'https://example.gov/data.csv' }
    const catalog = decompose(
      catalogOf([
        dataset('A', { distribution: [csv, csv] }),
        dataset('B', { distribution: [csv] }),
        dataset('C', { distribution: [csv, csv, csv] }),
      ]),
    )
    const [first, second, third] = ['#/dataset/0/distribution/0', '#/dataset/0/distribution/1', '#/dataset/2/distribution/2']
    expect(linksOf(catalog, 'distribution')).toEqual([[first, second], [first], [first, second, third]])
    expect(catalog.merged).toBe(3)
  })

  it('takes a list of 100,000 identical objects in linear time', () => {
    const themes = Array.from({ length: 100_000 }, () => ({ '@type': 'Concept', prefLabel: 'Health' }))
    const started = performance.now()
    const catalog = decompose(catalogOf([dataset('A', { theme: themes })]), { maxContainers: 200_000 })
    expect(catalog.objects.size).toBe(100_002)
    expect(catalog.merged).toBe(0)
    expect(performance.now() - started).toBeLessThan(2_000)
  })

  it('merges parents whose lists repeat the same object', () => {
    const health = { '@type': 'Concept', prefLabel: 'Health' }
    const scheme = { '@type': 'Organization', name: 'Agency', subOrganizationOf: [{ name: 'Dept' }, { name: 'Dept' }] }
    const catalog = decompose(catalogOf([dataset('A', { publisher: scheme, theme: [health, health] }), dataset('B', { publisher: scheme })]))
    expect(linksOf(catalog, 'publisher')).toEqual([['#/dataset/0/publisher'], ['#/dataset/0/publisher']])
    expect(catalog.objects.get('#/dataset/0/publisher')!.links.subOrganizationOf).toEqual([
      '#/dataset/0/publisher/subOrganizationOf/0',
      '#/dataset/0/publisher/subOrganizationOf/1',
    ])
    expect(linksOf(catalog, 'theme')[0]).toEqual(['#/dataset/0/theme/0', '#/dataset/0/theme/1'])
  })

  it('keeps each object after the first object that links to it', () => {
    const catalog = decompose(catalogOf([dataset('A', { publisher: ssa }), dataset('B', { publisher: ssa })]))
    expect([...catalog.objects.keys()]).toEqual(['#', '#/dataset/0', '#/dataset/0/publisher', '#/dataset/1'])
  })

  it('merges the 3,000 copies of the generated catalog\'s publisher into one', () => {
    const catalog = decompose(json(largeCatalog()))
    expect(catalog.merged).toBe(2_999)
    expect(countByClass(catalog)).toEqual({ Catalog: 1, Dataset: 3_000, Kind: 3_000, Organization: 1, Distribution: 9_000 })
  })
})

describe('decompose: bad input', () => {
  const notJson = /^This is not valid JSON: /
  const noClass = /^No DCAT-US 3\.0 class found: .*"@type": "Catalog"/
  const empty = /^This document is empty\.$/
  const v11 = /^No DCAT-US 3\.0 class found: this looks like a DCAT-US 1\.1 data\.json file\. The editor reads DCAT-US 3\.0 only\.$/
  it.each([
    ['truncated JSON', '{"@type": "Catalog", "dataset": [', 'invalid-json', notJson],
    ['not JSON', 'Catalog', 'invalid-json', notJson],
    ['empty input', '', 'invalid-json', empty],
    ['blank input', ' \n\t', 'invalid-json', empty],
    ['a lone byte order mark', '\uFEFF', 'invalid-json', empty],
    ['a JSON array', '[{"@type": "Catalog"}]', 'no-dcat-class', noClass],
    ['JSON null', 'null', 'no-dcat-class', noClass],
    ['a JSON number', '42', 'no-dcat-class', noClass],
    ['a JSON string', '"Catalog"', 'no-dcat-class', noClass],
    ['an empty object', '{}', 'no-dcat-class', noClass],
    ['an object with no DCAT properties', '{"name": "x"}', 'no-dcat-class', noClass],
    ['an object with only an @id', '{"@id": "https://example.gov/catalog"}', 'no-dcat-class', noClass],
    ['an unknown @type', '{"@type": "Spreadsheet", "dataset": []}', 'no-dcat-class', noClass],
    ['an inherited name as @type', '{"@type": "constructor", "dataset": []}', 'no-dcat-class', noClass],
    ['a non-string @type', '{"@type": ["Catalog"], "dataset": []}', 'no-dcat-class', noClass],
    [
      'a DCAT-US 1.1 data.json file',
      '{"@type": "dcat:Catalog", "conformsTo": "https://project-open-data.cio.gov/v1.1/schema", "dataset": []}',
      'no-dcat-class',
      v11,
    ],
    // 1.1 requires only conformsTo and dataset: with no @type it must not load as a 3.0 Catalog.
    [
      'a DCAT-US 1.1 data.json file with no @type',
      '{"conformsTo": "https://project-open-data.cio.gov/v1.1/schema", "dataset": [{"title": "A"}]}',
      'no-dcat-class',
      v11,
    ],
  ])('refuses %s with a clear error', (_case, text, code, message) => {
    expect(failure(() => decompose(text))).toEqual([code, expect.stringMatching(message)])
  })
})

describe('decompose: limits', () => {
  const nested = (levels: number) => `{"@type":"Catalog","x":${'['.repeat(levels - 1)}${']'.repeat(levels - 1)}}`

  it('refuses input over maxBytes, counting UTF-8 bytes, and names the limit', () => {
    const text = json({ '@type': 'Catalog', title: 'é'.repeat(60) }) // 90 characters, 150 bytes
    expect(text.length).toBeLessThan(100)
    expect(failure(() => decompose(text, { maxBytes: 100 }))).toEqual([
      'too-large',
      'This document is over the size limit of 100 bytes (it is 150 bytes).',
    ])
    expect(failure(() => decompose(text, { maxBytes: 150 }))).toEqual(['no error'])
    // Far over the limit, it is refused by its length without being encoded.
    expect(failure(() => decompose('x'.repeat(1_000), { maxBytes: 100 }))[1]).toBe(
      'This document is over the size limit of 100 bytes.',
    )
  })

  it('checks a file size before it is read, naming the default limit', () => {
    expect(failure(() => checkSize(30_200_000))).toEqual([
      'too-large',
      'This document is over the size limit of 25 MB (it is 30,200,000 bytes).',
    ])
    expect(failure(() => checkSize(DEFAULT_LIMITS.maxBytes))).toEqual(['no error'])
  })

  it('refuses nesting deeper than maxDepth before parsing, and names the limit', () => {
    expect(failure(() => decompose(nested(5), { maxDepth: 5 }))).toEqual(['no error'])
    expect(failure(() => decompose(nested(6), { maxDepth: 5 }))).toEqual([
      'too-deep',
      'This document is nested more than 5 levels deep, the limit.',
    ])
    // Checked on the raw text, so a bomb that is also invalid JSON is still refused as too deep.
    expect(failure(() => decompose('['.repeat(100_000)))[0]).toBe('too-deep')
    // Brackets inside strings, including after escaped quotes, do not count.
    expect(failure(() => decompose(json({ '@type': 'Catalog', title: '[[[[[[{{{{{{\\"[[[[' }), { maxDepth: 2 }))).toEqual([
      'no error',
    ])
  })

  it('refuses more than maxContainers JSON objects and arrays, DCAT or not, before parsing, and names the limit', () => {
    const text = json({ '@type': 'Catalog', dataset: [{ title: 'A' }, { title: 'B' }] }) // 3 objects, 1 array
    expect(failure(() => decompose(text, { maxContainers: 4 }))).toEqual(['no error'])
    expect(failure(() => decompose(text, { maxContainers: 3 }))).toEqual([
      'too-many-containers',
      'This document has more than 3 JSON objects and arrays, the limit.',
    ])
    const mixed = json({ '@type': 'Catalog', dataset: ['x', {}, {}] }) // kept as a property, still counted
    expect(failure(() => decompose(mixed, { maxContainers: 3 }))[0]).toBe('too-many-containers')
    // Empty arrays count too: a file of them would otherwise parse into a heap many times its size.
    expect(failure(() => decompose(`{"x":[${'[],'.repeat(9)}[]]}`, { maxContainers: 10 }))[0]).toBe('too-many-containers')
    // Refused before parsing: this is not valid JSON either.
    expect(failure(() => decompose('{"a":{},'.repeat(10), { maxContainers: 5 }))[0]).toBe('too-many-containers')
  })

  it('fits 3,000 rich datasets within the default limits', () => {
    // 6 objects per dataset, less the 2,999 copies of the publisher that merge.
    expect(decompose(json(largeCatalog())).objects.size).toBe(1 + 3_000 * 6 - 2_999)
  })
})
