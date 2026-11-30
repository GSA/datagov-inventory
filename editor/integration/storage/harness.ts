/// <reference types="vite/client" />

import type { CatalogObject, CatalogWorkspace } from '../../src/catalog/types'
import { decompose } from '../../src/catalog/decompose'
import { identifyGraph } from '../../src/catalog/identify'
import { IndexedDbCatalogRepository } from '../../src/storage/IndexedDbCatalogRepository'
import type { SavedCatalogSummary } from '../../src/storage/CatalogRepository'
import fixture from '../../fixtures/catalogs/valid/dataset-with-distributions.json?raw'

export interface SerializableCatalogWorkspace {
  id: string
  sourceName: string
  rootId: string
  objects: CatalogObject[]
}

const storage = new IndexedDbCatalogRepository()
const databaseName = 'datagov-inventory-editor'
interface StoredRecordCounts {
  catalogs: number
  objects: number
  references: number
}

const request = <T,>(value: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  value.onsuccess = () => resolve(value.result)
  value.onerror = () => reject(value.error)
})

/** Test-only inspection of the physical stores, independent of repository load/list behavior. */
async function storedRecordCounts(catalogId?: string): Promise<StoredRecordCounts> {
  const database = await request(indexedDB.open(databaseName))
  try {
    const transaction = database.transaction(['catalogs', 'metadataObjects', 'objectReferences'], 'readonly')
    const catalogs = transaction.objectStore('catalogs')
    const objects = transaction.objectStore('metadataObjects').index('catalogId')
    const references = transaction.objectStore('objectReferences').index('catalogId')
    const [catalogCount, objectCount, referenceCount] = await Promise.all([
      request(catalogs.count(catalogId)),
      request(objects.count(catalogId)),
      request(references.count(catalogId)),
    ])
    return { catalogs: catalogCount, objects: objectCount, references: referenceCount }
  } finally {
    database.close()
  }
}

async function deleteStoredObject(catalogId: string, objectId: string): Promise<void> {
  const database = await request(indexedDB.open(databaseName))
  try {
    const transaction = database.transaction('metadataObjects', 'readwrite')
    transaction.objectStore('metadataObjects').delete([catalogId, objectId])
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

const identifiedFixture = (): CatalogWorkspace => {
  let next = 0
  const catalog = identifyGraph(
    decompose(fixture),
    () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`,
  )
  return { id: '00000000-0000-4000-8000-999999999999', sourceName: 'dataset-with-distributions.json', catalog }
}
const fromSerializable = ({ id, sourceName, rootId, objects }: SerializableCatalogWorkspace): CatalogWorkspace => ({
  id,
  sourceName,
  catalog: { rootId, objects: new Map(objects.map((object) => [object.id, object])) },
})
const toSerializable = ({ id, sourceName, catalog }: CatalogWorkspace): SerializableCatalogWorkspace => ({
  id,
  sourceName,
  rootId: catalog.rootId,
  objects: Array.from(catalog.objects.values()),
})

globalThis.catalogRepository = {
  fixture: () => toSerializable(identifiedFixture()),
  create: (catalog) => storage.createCatalog(fromSerializable(catalog)),
  load: async (id) => {
    const catalog = await storage.loadCatalog(id)
    return catalog ? toSerializable(catalog) : undefined
  },
  save: (catalog) => storage.saveCatalog(fromSerializable(catalog)),
  list: () => storage.listCatalogs(),
  delete: (ids) => storage.deleteCatalogs(ids),
  deleteAll: () => storage.deleteAllCatalogs(),
  storedRecordCounts,
  deleteStoredObject,
}

declare global {
  var catalogRepository: {
    fixture(): SerializableCatalogWorkspace
    create(catalog: SerializableCatalogWorkspace): Promise<void>
    load(id: string): Promise<SerializableCatalogWorkspace | undefined>
    save(catalog: SerializableCatalogWorkspace): Promise<void>
    list(): Promise<SavedCatalogSummary[]>
    delete(ids: string[]): Promise<void>
    deleteAll(): Promise<void>
    storedRecordCounts(catalogId?: string): Promise<StoredRecordCounts>
    deleteStoredObject(catalogId: string, objectId: string): Promise<void>
  }
}
