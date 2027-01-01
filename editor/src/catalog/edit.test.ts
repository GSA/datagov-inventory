import { describe, it, expect } from 'vitest'
import type { CatalogObject, CatalogGraph } from './types'
import { removeLink, deleteObject, findParentLinks, updateObject, updateManyObjects, copyFor, createLinked, createDetached, linkObject } from './edit'
import { usesOf } from './uses'

const createObject = (
  id: string,
  dcatClass: string,
  properties: Record<string, unknown> = {},
  links: Record<string, string[]> = {},
): CatalogObject => ({
  id,
  dcatClass,
  properties,
  links,
  singleLinks: [],
})

const createCatalog = (objects: CatalogObject[]): CatalogGraph => ({
  rootId: objects[0].id,
  objects: new Map(objects.map(obj => [obj.id, obj])),
})
const uuids = (...values: string[]) => {
  let index = 0
  return () => values[index++]
}
const UUID_1 = '00000000-0000-4000-8000-000000000001'
const UUID_2 = '00000000-0000-4000-8000-000000000002'

describe('updateManyObjects', () => {
  it('updates each object without mutating the input graph, copying the objects once', () => {
    const catalog = createCatalog([
      createObject('a', 'Dataset', { title: 'A' }),
      createObject('b', 'Dataset', { title: 'B', description: 'Kept' }),
      createObject('c', 'Dataset', { title: 'C' }),
    ])

    const result = updateManyObjects(
      catalog,
      new Map([
        ['a', { properties: { title: 'A2' } }],
        ['b', { properties: { title: '' } }],
      ]),
    )

    expect(result.objects.get('a')?.properties).toEqual({ title: 'A2' })
    expect(result.objects.get('b')?.properties).toEqual({ description: 'Kept' })
    expect(result.objects.get('c')).toBe(catalog.objects.get('c'))
    expect(catalog.objects.get('a')?.properties.title).toBe('A')
  })

  it('returns the same graph when nothing changes', () => {
    const catalog = createCatalog([createObject('a', 'Dataset', { title: 'A' })])

    expect(updateManyObjects(catalog, new Map([['a', { properties: { title: 'A' } }]]))).toBe(catalog)
    expect(updateManyObjects(catalog, new Map())).toBe(catalog)
  })

  it('rejects an object that is not in the catalog', () => {
    const catalog = createCatalog([createObject('a', 'Dataset')])

    expect(() => updateManyObjects(catalog, new Map([['missing', { properties: { title: 'X' } }]]))).toThrow('Object missing not found')
  })
})

describe('updateObject', () => {
  it('updates properties without mutating the input graph', () => {
    const catalog = createCatalog([createObject('catalog-root', 'Catalog', { title: 'Before', description: 'Kept' })])

    const result = updateObject(catalog, 'catalog-root', { properties: { title: 'After' } })

    expect(result.objects.get('catalog-root')?.properties).toEqual({ title: 'After', description: 'Kept' })
    expect(catalog.objects.get('catalog-root')?.properties.title).toBe('Before')
  })

  it('returns the same graph when the values are already there', () => {
    const catalog = createCatalog([createObject('catalog-root', 'Catalog', { title: 'Same' })])

    expect(updateObject(catalog, 'catalog-root', { properties: { title: 'Same' } })).toBe(catalog)
    expect(updateObject(catalog, 'catalog-root', { properties: { title: 'Other' } })).not.toBe(catalog)
  })

  it('removes a field cleared to an empty string, keeping the others', () => {
    const catalog = createCatalog([createObject('document', 'Document', { accessURL: 'not a url', title: 'Guide' })])

    const result = updateObject(catalog, 'document', { properties: { accessURL: '' } })

    expect(result.objects.get('document')?.properties).toEqual({ title: 'Guide' })
    expect(catalog.objects.get('document')?.properties.accessURL).toBe('not a url')
  })

  it('keeps an empty string already there when it is saved unchanged', () => {
    const catalog = createCatalog([createObject('document', 'Document', { accessURL: '' })])

    expect(updateObject(catalog, 'document', { properties: { accessURL: '' } })).toBe(catalog)
  })

  it('drops blank items from a list field when it is saved', () => {
    const catalog = createCatalog([createObject('dataset', 'Dataset', { keyword: ['air'] })])

    const result = updateObject(catalog, 'dataset', { properties: { keyword: ['air', '', 'water'] } })

    expect(result.objects.get('dataset')?.properties.keyword).toEqual(['air', 'water'])
  })

  it('removes a list field left with no items, keeping the others', () => {
    const catalog = createCatalog([createObject('dataset', 'Dataset', { keyword: ['air'], title: 'Air' })])

    const blanks = updateObject(catalog, 'dataset', { properties: { keyword: ['', ''] } })
    const emptied = updateObject(catalog, 'dataset', { properties: { keyword: [] } })

    expect(blanks.objects.get('dataset')?.properties).toEqual({ title: 'Air' })
    expect(emptied.objects.get('dataset')?.properties).toEqual({ title: 'Air' })
  })

  it('keeps blank list items already there when the list is saved unchanged', () => {
    const catalog = createCatalog([createObject('dataset', 'Dataset', { keyword: ['air', ''] })])
    const keyword = catalog.objects.get('dataset')!.properties.keyword

    expect(updateObject(catalog, 'dataset', { properties: { keyword } })).toBe(catalog)
  })
})

describe('removeLink', () => {
  it('removes a link from parent property array', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', { title: 'Test' }, {
        dataset: ['dataset-zero', 'dataset-one']
      }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset 0' }),
      createObject('dataset-one', 'Dataset', { title: 'Dataset 1' }),
    ])

    const result = removeLink(catalog, 'catalog-root', 'dataset', 'dataset-zero')

    expect(result.catalog.objects.get('catalog-root')?.links.dataset).toEqual(['dataset-one'])
    expect(result.catalog.objects.has('dataset-zero')).toBe(true)
  })

  it('removes property entirely when removing last link', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero'] }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset 0' }),
    ])

    const result = removeLink(catalog, 'catalog-root', 'dataset', 'dataset-zero')

    expect(result.catalog.objects.get('catalog-root')?.links.dataset).toBeUndefined()
  })

  it('preserves singleLinks when removing from array', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero', 'dataset-one'] }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset 0' }),
      createObject('dataset-one', 'Dataset', { title: 'Dataset 1' }),
    ])
    catalog.objects.get('catalog-root')!.singleLinks = ['publisher']

    const result = removeLink(catalog, 'catalog-root', 'dataset', 'dataset-zero')

    expect(result.catalog.objects.get('catalog-root')?.singleLinks).toEqual(['publisher'])
  })

  it('removes property from singleLinks when removing last link', () => {
    const parent = createObject('dataset-zero', 'Dataset', {}, { publisher: ['organization-zero'] })
    parent.singleLinks = ['publisher']
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero'] }),
      parent,
      createObject('organization-zero', 'Organization', { name: 'Org' }),
    ])

    const result = removeLink(catalog, 'dataset-zero', 'publisher', 'organization-zero')

    expect(result.catalog.objects.get('dataset-zero')?.singleLinks).toEqual([])
  })

  it('retains detached objects and their nested data without mutating the input', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero', 'dataset-one'] }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset 0' }, { distribution: ['distribution'] }),
      createObject('distribution', 'Distribution', { title: 'Nested data' }),
      createObject('dataset-one', 'Dataset', { title: 'Dataset 1' }),
    ])

    const { catalog: after } = removeLink(catalog, 'catalog-root', 'dataset', 'dataset-zero')
    expect(after.objects.get('catalog-root')?.links.dataset).toEqual(['dataset-one'])
    expect(after.objects.get('dataset-zero')).toBe(catalog.objects.get('dataset-zero'))
    expect(after.objects.get('distribution')).toBe(catalog.objects.get('distribution'))
    expect(catalog.objects.get('catalog-root')?.links.dataset).toEqual(['dataset-zero', 'dataset-one'])
  })
})

describe('deleteObject', () => {
  it('removes object from catalog', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero'] }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset 0' }),
    ])

    const result = deleteObject(catalog, 'dataset-zero')

    expect(result.catalog.objects.has('dataset-zero')).toBe(false)
  })

  it('removes all links to object from all parents', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero', 'dataset-one'] }),
      createObject('dataset-zero', 'Dataset', { title: 'First' }, {
        contactPoint: ['shared-contact']
      }),
      createObject('dataset-one', 'Dataset', { title: 'Second' }, {
        contactPoint: ['shared-contact']
      }),
      createObject('shared-contact', 'Kind', { fn: 'Shared Contact' }),
    ])

    const result = deleteObject(catalog, 'shared-contact')

    expect(result.catalog.objects.has('shared-contact')).toBe(false)
    expect(result.catalog.objects.get('dataset-zero')?.links.contactPoint).toBeUndefined()
    expect(result.catalog.objects.get('dataset-one')?.links.contactPoint).toBeUndefined()
  })

  it('retains all descendants for reuse when their ancestor is deleted', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero', 'dataset-one'] }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset' }, {
        distribution: ['distribution-zero', 'distribution-one'], publisher: ['shared-organization'],
      }),
      createObject('dataset-one', 'Dataset', { title: 'Another Dataset' }, { publisher: ['shared-organization'] }),
      createObject('distribution-zero', 'Distribution', { title: 'Dist 0' }, { checksum: ['checksum-zero'] }),
      createObject('distribution-one', 'Distribution', { title: 'Dist 1' }),
      createObject('checksum-zero', 'Checksum', { algorithm: 'sha256' }),
      createObject('shared-organization', 'Organization', { name: 'Shared Org' }),
    ])

    const result = deleteObject(catalog, 'dataset-zero')

    expect(result.catalog.objects.has('dataset-zero')).toBe(false)
    expect(result.catalog.objects.get('catalog-root')?.links.dataset).toEqual(['dataset-one'])
    for (const id of ['dataset-one', 'distribution-zero', 'distribution-one', 'checksum-zero', 'shared-organization']) {
      expect(result.catalog.objects.get(id)).toBe(catalog.objects.get(id))
    }
    const reused = linkObject(result.catalog, 'dataset-one', 'distribution', 'distribution-zero')
    expect(reused.objects.get('dataset-one')?.links.distribution).toEqual(['distribution-zero'])
  })

  it('removes repeated references across fields and disconnected parents while preserving other links', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['parent'] }),
      createObject('parent', 'Dataset', {}, {
        hasPart: ['other', 'selected', 'selected', 'other', 'selected'],
        previousVersion: ['selected'],
        hasCurrentVersion: ['other'],
      }),
      createObject('selected', 'Dataset', {}, { distribution: ['child'] }),
      createObject('other', 'Dataset'),
      createObject('child', 'Distribution'),
      createObject('disconnected', 'Dataset', {}, { source: ['selected', 'other'] }),
    ])
    catalog.objects.get('parent')!.singleLinks = ['previousVersion', 'hasCurrentVersion']

    const { catalog: deleted } = deleteObject(catalog, 'selected')

    expect(deleted.objects.get('parent')?.links).toEqual({ hasPart: ['other', 'other'], hasCurrentVersion: ['other'] })
    expect(deleted.objects.get('parent')?.singleLinks).toEqual(['hasCurrentVersion'])
    expect(deleted.objects.get('disconnected')?.links.source).toEqual(['other'])
    expect(deleted.objects.get('child')).toBe(catalog.objects.get('child'))
    expect(deleted.objects.has('selected')).toBe(false)
  })

  it('rejects deletion of an object that does not exist', () => {
    const catalog = createCatalog([createObject('catalog-root', 'Catalog')])

    expect(() => deleteObject(catalog, 'missing')).toThrow('Object missing not found')
    expect([...catalog.objects.keys()]).toEqual(['catalog-root'])
  })

  it('rejects deletion of the catalog root', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero'] }),
      createObject('dataset-zero', 'Dataset'),
    ])

    expect(() => deleteObject(catalog, 'catalog-root')).toThrow('The catalog root cannot be deleted')
  })
})

describe('findParentLinks', () => {
  it('finds all parent objects linking to target', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero', 'dataset-one'] }),
      createObject('dataset-zero', 'Dataset', {}, { contactPoint: ['shared-contact'] }),
      createObject('dataset-one', 'Dataset', {}, { contactPoint: ['shared-contact'] }),
      createObject('shared-contact', 'Kind', { fn: 'Contact' }),
    ])

    const parents = findParentLinks(catalog, 'shared-contact')

    expect(parents).toEqual([
      { parentId: 'dataset-zero', property: 'contactPoint', position: 0 },
      { parentId: 'dataset-one', property: 'contactPoint', position: 0 },
    ])
  })

  it('returns empty array for unlinked object', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, { dataset: ['dataset-zero'] }),
      createObject('dataset-zero', 'Dataset', {}, {}),
      createObject('orphan-contact', 'Kind', { fn: 'Orphan' }),
    ])

    const parents = findParentLinks(catalog, 'orphan-contact')

    expect(parents).toEqual([])
  })

  it('finds multiple links from same parent', () => {
    const catalog = createCatalog([
      createObject('catalog-root', 'Catalog', {}, {
        dataset: ['dataset-zero'],
        service: ['dataset-zero']
      }),
      createObject('dataset-zero', 'Dataset', { title: 'Dataset' }),
    ])

    const parents = findParentLinks(catalog, 'dataset-zero')

    expect(parents).toHaveLength(2)
    expect(parents).toContainEqual({ parentId: 'catalog-root', property: 'dataset', position: 0 })
    expect(parents).toContainEqual({ parentId: 'catalog-root', property: 'service', position: 0 })
  })
})

const object = (id: string, dcatClass: string, properties: Record<string, unknown> = {}, links: Record<string, string[]> = {}): CatalogObject => ({
  id,
  dcatClass,
  properties,
  links,
  singleLinks: [],
})
const catalogOf = (...objects: CatalogObject[]): CatalogGraph => ({
  rootId: objects[0].id,
  objects: new Map(objects.map((o) => [o.id, o])),
})

/** A catalog with two datasets that share one contact, which has its own address. */
const shared = () =>
  catalogOf(
    object('catalog-root', 'Catalog', { title: 'Catalog' }, { dataset: ['water-dataset', 'air-dataset'] }),
    object('water-dataset', 'Dataset', { title: 'Water' }, { contactPoint: ['shared-contact'] }),
    object('air-dataset', 'Dataset', { title: 'Air' }, { contactPoint: ['shared-contact'] }),
    object('shared-contact', 'Kind', { fn: 'Help desk' }, { address: ['contact-address'] }),
    object('contact-address', 'Address', { locality: 'Springfield' }),
  )

describe('linkObject', () => {
  it('adds the same object, so both parents show it', () => {
    const catalog = linkObject(shared(), 'catalog-root', 'contactPoint', 'shared-contact')
    expect(catalog.objects.get('catalog-root')!.links.contactPoint).toEqual(['shared-contact'])
    expect(usesOf(catalog).get('shared-contact')).toHaveLength(3)
    expect(catalog.objects.size).toBe(shared().objects.size)
  })

  it('writes a single field back as one object', () => {
    const catalog = linkObject(shared(), 'catalog-root', 'publisher', 'shared-contact', true)
    expect(catalog.objects.get('catalog-root')!.singleLinks).toEqual(['publisher'])
    expect(() => linkObject(catalog, 'catalog-root', 'publisher', 'water-dataset', true)).toThrow(/holds one/)
  })

  it('refuses a loop and ignores a link that is already there', () => {
    const catalog = shared()
    expect(() => linkObject(catalog, 'water-dataset', 'x', 'catalog-root')).toThrow(/loop/)
    expect(() => linkObject(catalog, 'water-dataset', 'x', 'water-dataset')).toThrow(/loop/)
    expect(linkObject(catalog, 'water-dataset', 'contactPoint', 'shared-contact')).toBe(catalog)
  })
})

describe('createDetached', () => {
  it('adds a blank object of the class that nothing links to', () => {
    const { catalog, id } = createDetached(shared(), 'Organization', uuids(UUID_1))
    expect(id).toBe(UUID_1)
    expect(catalog.objects.get(id)).toEqual(object(id, 'Organization', { '@type': 'Organization' }))
    expect(findParentLinks(catalog, id)).toEqual([])
  })

  it('leaves the original catalog unchanged', () => {
    const start = shared()
    const size = start.objects.size
    const { catalog } = createDetached(start, 'Kind', uuids(UUID_1))
    expect(start.objects.size).toBe(size)
    expect(catalog.objects.size).toBe(size + 1)
    expect(catalog.rootId).toBe(start.rootId)
  })

  it('can be linked afterwards', () => {
    const { catalog, id } = createDetached(shared(), 'Kind', uuids(UUID_1))
    expect(linkObject(catalog, 'water-dataset', 'contactPoint', id).objects.get('water-dataset')!.links.contactPoint).toContain(id)
  })
})

describe('createLinked', () => {
  it('creates a blank object with a UUID and links it', () => {
    const { catalog, id } = createLinked(shared(), 'water-dataset', 'contactPoint', 'Kind', false, uuids(UUID_1))
    expect(id).toBe(UUID_1)
    expect(catalog.objects.get(id)).toEqual(object(id, 'Kind', { '@type': 'Kind' }))
    expect(catalog.objects.get('water-dataset')!.links.contactPoint).toEqual(['shared-contact', id])
  })

  it('starts a field that was empty', () => {
    const start = shared()
    const { catalog, id } = createLinked(start, 'catalog-root', 'publisher', 'Organization', true, uuids(UUID_1))
    expect(id).toBe(UUID_1)
    expect(catalog.objects.get('catalog-root')!.singleLinks).toEqual(['publisher'])
  })

  it('turns a list field read as one object into a list at two, and an empty list as written gives way to the links', () => {
    const start = catalogOf(
      object('catalog-root', 'Catalog', {}, { dataset: ['dataset'] }),
      { ...object('dataset', 'Dataset', { sample: [] }, { distribution: ['distribution-one'] }), singleLinks: ['distribution'] },
      object('distribution-one', 'Distribution', { title: 'one' }),
    )
    const { catalog } = createLinked(start, 'dataset', 'distribution', 'Distribution', false, uuids(UUID_1))
    expect(catalog.objects.get('dataset')!.singleLinks).toEqual([])
    const withSample = createLinked(catalog, 'dataset', 'sample', 'Distribution', false, uuids(UUID_2)).catalog
    expect(withSample.objects.get('dataset')!.properties).toEqual({})
    expect(withSample.objects.get('dataset')!.links.sample).toEqual([UUID_2])
  })
})

describe('copyFor', () => {
  it('copies a shared object and what only it uses, for one place only', () => {
    const before = shared()
    const { catalog, id } = copyFor(before, 'air-dataset', 'contactPoint', 'shared-contact', uuids(UUID_1, UUID_2))
    expect(id).toBe(UUID_1)
    expect(catalog.objects.get('air-dataset')!.links.contactPoint).toEqual([id])
    expect(catalog.objects.get('water-dataset')!.links.contactPoint).toEqual(['shared-contact'])

    const copy = catalog.objects.get(id)!
    expect(copy.properties).toEqual({ fn: 'Help desk' })
    expect(copy.links.address).toEqual([UUID_2])
    expect(catalog.objects.get(UUID_2)!.properties).toEqual({ locality: 'Springfield' })
    expect(usesOf(catalog).get('shared-contact')).toHaveLength(1)
    // The original catalog is unchanged.
    expect(before.objects.size).toBe(5)
  })

  it('leaves the @id out of the copies, so they are not the same node as the originals', () => {
    const start = shared()
    const contact = start.objects.get('shared-contact')!
    start.objects.set(contact.id, { ...contact, properties: { '@id': 'https://example.gov/help', fn: 'Help desk' } })
    const { catalog, id } = copyFor(start, 'air-dataset', 'contactPoint', contact.id, uuids(UUID_1, UUID_2))
    expect(catalog.objects.get(id)!.properties).toEqual({ fn: 'Help desk' })
    expect(catalog.objects.get(contact.id)!.properties['@id']).toBe('https://example.gov/help')
  })

  it('keeps links to objects shared with others', () => {
    const start = linkObject(shared(), 'catalog-root', 'contactPoint', 'contact-address')
    const { catalog, id } = copyFor(start, 'air-dataset', 'contactPoint', 'shared-contact', uuids(UUID_1))
    expect(catalog.objects.get(id)!.links.address).toEqual(['contact-address'])
  })

  it('copies a loop inside the object as a loop', () => {
    const start = catalogOf(
      object('catalog-root', 'Catalog', {}, { hasPart: ['catalog-a'], catalog: ['catalog-a'] }),
      object('catalog-a', 'Catalog', {}, { hasPart: ['catalog-b'] }),
      object('catalog-b', 'Catalog', {}, { hasPart: ['catalog-a'] }),
    )
    const { catalog, id } = copyFor(start, 'catalog-root', 'catalog', 'catalog-a', uuids(UUID_1, UUID_2))
    const inner = catalog.objects.get(id)!.links.hasPart[0]
    expect(inner).toBe(UUID_2)
    expect(catalog.objects.get(inner)!.links.hasPart).toEqual([id])
  })

  it('refuses an object that is not in the field', () => {
    expect(() => copyFor(shared(), 'catalog-root', 'contactPoint', 'dataset-zero')).toThrow(/not in/)
  })
})
