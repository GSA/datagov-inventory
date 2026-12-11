import { test, expect, type Page } from '@playwright/test'
import type { SerializableCatalogWorkspace } from './harness'

const harnessPort = Number(process.env.STORAGE_TEST_PORT ?? 4174)
const harness = `http://127.0.0.1:${harnessPort}/integration/storage/index.html`

/** Reopens the harness with the app's migrations plus these test ones, closing this page's older connection. */
const upgradeTo = (page: Page, migrations: string[]) => page.goto(`${harness}?migrations=${migrations.join(',')}`)

/** The same graph, with objects, property keys, link keys and single links in the same order. */
function expectSameGraph(actual: SerializableCatalogWorkspace | undefined, expected: SerializableCatalogWorkspace) {
  expect(actual).toEqual(expected)
  expect(actual!.objects.map((object) => object.id)).toEqual(expected.objects.map((object) => object.id))
  for (const [index, object] of expected.objects.entries()) {
    expect(Object.keys(actual!.objects[index].properties)).toEqual(Object.keys(object.properties))
    expect(Object.keys(actual!.objects[index].links)).toEqual(Object.keys(object.links))
    expect(actual!.objects[index].singleLinks).toEqual(object.singleLinks)
  }
}

// Playwright creates a fresh browser context for each test, so each page starts with an empty IndexedDB even though
// every test uses the same harness origin and database name.
test.beforeEach(async ({ page }) => {
  await page.goto(harness)
})

test('IndexedDbCatalogRepository creates and loads the same catalog using real IndexedDB', async ({ page }) => {
  const expected = await page.evaluate(() => catalogRepository.fixture())

  await page.evaluate((value) => catalogRepository.create(value), expected)
  const loaded = await page.evaluate((id) => catalogRepository.load(id), expected.id)

  expectSameGraph(loaded, expected)
})

test('IndexedDbCatalogRepository saves edits and loads the edited catalog using real IndexedDB', async ({ page }) => {
  // Load a catalog into memory from the db
  const original = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), original)
  const loaded = (await page.evaluate((id) => catalogRepository.load(id), original.id))!

  // Edit the in-memory catalog
  const root = loaded.objects.find((object) => object.id === loaded.rootId)!
  const dataset = loaded.objects.find((object) => object.properties.title === 'Air quality readings')!
  const api = loaded.objects.find((object) => object.properties.title === 'Readings API')!
  const csv = loaded.objects.find((object) => object.properties.title === 'Readings as CSV')!
  dataset.properties.title = 'Edited air quality readings'
  // Reversing two children proves save/load preserves link-array order, not merely membership.
  dataset.links.distribution = [api.id, csv.id]
  // An empty link has no reference records, so its position proves link-property order is stored on the object.
  dataset.links.relation = []
  root.links.dataset = [dataset.id]

  // Save the edited catalog and reload from the db
  await page.evaluate((value) => catalogRepository.save(value), loaded)
  const restored = await page.evaluate((id) => catalogRepository.load(id), original.id)

  // Confirm that the db copy received the edits
  expect(restored).toEqual(loaded)
  const restoredDataset = restored!.objects.find((object) => object.properties.title === 'Edited air quality readings')!
  expect(restoredDataset.links.distribution).toEqual([api.id, csv.id])
  expect(Object.keys(restoredDataset.links)).toEqual(Object.keys(dataset.links))
  expect(restoredDataset.links.relation).toEqual([])
})

test('loading an unknown catalog returns undefined', async ({ page }) => {
  expect(await page.evaluate(() => catalogRepository.load('00000000-0000-4000-8000-000000000000'))).toBeUndefined()
})

test('saving an unknown catalog rejects with not-found and writes no records', async ({ page }) => {
  const catalog = await page.evaluate(() => catalogRepository.fixture())
  const code = await page.evaluate(async (value) => {
    try {
      await catalogRepository.save(value)
    } catch (error) {
      return (error as { code?: string }).code
    }
  }, catalog)

  expect(code).toBe('not-found')
  expect(await page.evaluate(() => catalogRepository.storedRecordCounts())).toEqual({
    catalogs: 0,
    objects: 0,
    references: 0,
  })
})

test('IndexedDbCatalogRepository saves a new object and reference', async ({ page }) => {
  const original = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), original)
  const loaded = (await page.evaluate((id) => catalogRepository.load(id), original.id))!
  const dataset = loaded.objects.find((object) => object.properties.title === 'Air quality readings')!
  const added = {
    id: '00000000-0000-4000-8000-999999999998',
    dcatClass: 'Distribution',
    properties: { '@type': 'Distribution', title: 'Added distribution' },
    links: {},
    singleLinks: [],
  }
  loaded.objects.push(added)
  dataset.links.distribution.push(added.id)

  await page.evaluate((value) => catalogRepository.save(value), loaded)
  const restored = await page.evaluate((id) => catalogRepository.load(id), loaded.id)

  expect(restored).toEqual(loaded)
  expect(restored!.objects.at(-1)).toEqual(added)
  expect(restored!.objects.find((object) => object.id === dataset.id)!.links.distribution.at(-1)).toBe(added.id)
})

test('IndexedDbCatalogRepository deletes objects and references during save', async ({ page }) => {
  const original = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), original)
  const loaded = (await page.evaluate((id) => catalogRepository.load(id), original.id))!
  const dataset = loaded.objects.find((object) => object.properties.title === 'Air quality readings')!
  const csv = loaded.objects.find((object) => object.properties.title === 'Readings as CSV')!
  const checksumId = csv.links.checksum[0]
  dataset.links.distribution = dataset.links.distribution.filter((id) => id !== csv.id)
  loaded.objects = loaded.objects.filter((object) => object.id !== csv.id && object.id !== checksumId)

  await page.evaluate((value) => catalogRepository.save(value), loaded)
  const restored = await page.evaluate((id) => catalogRepository.load(id), loaded.id)

  expect(restored).toEqual(loaded)
  expect(restored!.objects.some((object) => object.id === csv.id || object.id === checksumId)).toBe(false)
  expect(restored!.objects.find((object) => object.id === dataset.id)!.links.distribution).toHaveLength(1)
})

test('IndexedDbCatalogRepository upgrades a catalog saved under an older schema, running each migration in order', async ({ page }) => {
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)

  await upgradeTo(page, ['indexObjectsByClass', 'stampCatalogs'])
  const loaded = await page.evaluate((id) => catalogRepository.load(id), saved.id)

  expect(await page.evaluate(() => catalogRepository.migrationLog)).toEqual(['indexObjectsByClass', 'stampCatalogs'])
  expect(await page.evaluate(() => catalogRepository.databaseSchema())).toEqual({
    version: 3,
    objectIndexes: ['catalogId', 'dcatClass'],
  })
  expect(await page.evaluate((id) => catalogRepository.storedCatalogRecord(id), saved.id)).toMatchObject({ migrated: true })
  expectSameGraph(loaded, saved)
})

test('IndexedDbCatalogRepository runs only the migrations newer than the saved schema', async ({ page }) => {
  await upgradeTo(page, ['indexObjectsByClass'])
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)

  await upgradeTo(page, ['indexObjectsByClass', 'stampCatalogs'])
  await page.evaluate((id) => catalogRepository.load(id), saved.id)

  expect(await page.evaluate(() => catalogRepository.migrationLog)).toEqual(['stampCatalogs'])
})

test('IndexedDbCatalogRepository saves edits to a catalog after upgrading it', async ({ page }) => {
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)
  await upgradeTo(page, ['indexObjectsByClass', 'stampCatalogs'])
  const loaded = (await page.evaluate((id) => catalogRepository.load(id), saved.id))!

  const dataset = loaded.objects.find((object) => object.properties.title === 'Air quality readings')!
  dataset.properties.title = 'Edited after upgrade'
  dataset.links.distribution.reverse()
  await page.evaluate((value) => catalogRepository.save(value), loaded)
  await page.reload()

  expectSameGraph(await page.evaluate((id) => catalogRepository.load(id), saved.id), loaded)
})

test('IndexedDbCatalogRepository aborts an upgrade that cannot migrate a saved record, keeping the database as it was', async ({
  page,
}) => {
  const logs: string[] = []
  page.on('console', (message) => logs.push(message.text()))
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)
  const stored = await page.evaluate((id) => catalogRepository.storedCatalogRecord(id), saved.id)
  const corrupt = { ...(stored as object), rootId: 42 }
  await page.evaluate((record) => catalogRepository.putStoredCatalogRecord(record), corrupt)

  await upgradeTo(page, ['indexObjectsByClass', 'requireRootIds'])
  const error = await page.evaluate((id) => catalogRepository.loadError(id), saved.id)

  expect(error).toMatchObject({ code: 'upgrade-failed' })
  expect(await page.evaluate(() => catalogRepository.databaseSchema())).toEqual({ version: 1, objectIndexes: ['catalogId'] })
  expect(await page.evaluate((id) => catalogRepository.storedCatalogRecord(id), saved.id)).toEqual(corrupt)
  expect(logs).toContain('Browser storage upgrade to version 3 failed: Error')
  expect(logs.join('\n')).not.toContain(saved.sourceName)
})

test('IndexedDbCatalogRepository aborts an upgrade whose IndexedDB request fails, keeping the database as it was', async ({
  page,
}) => {
  const logs: string[] = []
  page.on('console', (message) => logs.push(message.text()))
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)

  await upgradeTo(page, ['indexObjectsByClass', 'duplicateObjectIndex'])

  expect(await page.evaluate((id) => catalogRepository.loadError(id), saved.id)).toMatchObject({ code: 'upgrade-failed' })
  expect(await page.evaluate(() => catalogRepository.databaseSchema())).toEqual({ version: 1, objectIndexes: ['catalogId'] })
  expect(logs).toContain('Browser storage upgrade to version 3 failed: ConstraintError')
  await page.goto(harness)
  expectSameGraph(await page.evaluate((id) => catalogRepository.load(id), saved.id), saved)
})

test('IndexedDbCatalogRepository reports an upgrade that failed after its transaction committed', async ({ page }) => {
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)

  await upgradeTo(page, ['awaitTimerBeforeRequest'])
  const error = await page.evaluate((id) => catalogRepository.loadError(id), saved.id)
  await page.reload()

  expect(error).toMatchObject({ code: 'upgrade-incomplete' })
  expect(await page.evaluate(() => catalogRepository.databaseSchema())).toMatchObject({ version: 2 })
  expectSameGraph(await page.evaluate((id) => catalogRepository.load(id), saved.id), saved)
})

test('IndexedDbCatalogRepository does not report a storage-open delay when opening throws synchronously', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto(harness)
  await page.evaluate(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Origin cannot use IndexedDB.', 'SecurityError')
    }
  })

  expect(await page.evaluate(() => catalogRepository.loadError('any'))).toMatchObject({ code: 'failed' })
  await page.clock.runFor(5000)

  expect(await page.evaluate(() => catalogRepository.storageOpenDelayed())).toBe(false)
})

test('IndexedDbCatalogRepository reports a storage-open delay while a connection blocks an upgrade, then continues when it closes', async ({
  page,
  context,
}) => {
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)
  await page.evaluate(() => catalogRepository.holdOlderConnection())
  const stored = await page.evaluate((id) => catalogRepository.storedCatalogRecord(id), saved.id)

  const newer = await context.newPage()
  await upgradeTo(newer, ['indexObjectsByClass'])
  const loading = newer.evaluate((id) => catalogRepository.load(id), saved.id)

  await expect.poll(() => newer.evaluate(() => catalogRepository.storageOpenDelayed())).toBe(true)
  expect(await page.evaluate((id) => catalogRepository.readOlderConnection(id), saved.id)).toEqual({
    version: 1,
    catalog: stored,
  })

  await page.close()
  expectSameGraph(await loading, saved)
  expect(await newer.evaluate(() => catalogRepository.storageOpenDelayed())).toBe(false)
})

test('IndexedDbCatalogRepository closes an older connection for an upgrade, then refuses to save over the upgraded database', async ({
  page,
  context,
}) => {
  const saved = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), saved)

  const newer = await context.newPage()
  await upgradeTo(newer, ['indexObjectsByClass'])
  expectSameGraph(await newer.evaluate((id) => catalogRepository.load(id), saved.id), saved)

  const edited = { ...saved, sourceName: 'edited in the older tab' }
  expect(await page.evaluate((value) => catalogRepository.saveError(value), edited)).toMatchObject({ code: 'outdated' })
  expectSameGraph(await newer.evaluate((id) => catalogRepository.load(id), saved.id), saved)
})

test('IndexedDbCatalogRepository stores metadata the current DCAT-US schema does not accept, unchanged', async ({ page }) => {
  const saved = await page.evaluate(() => catalogRepository.fixture())
  const dataset = saved.objects.find((object) => object.properties.title === 'Air quality readings')!
  dataset.properties.issued = 'not a date'
  dataset.properties.retiredProperty = { kept: ['as', 'saved'] }
  await page.evaluate((value) => catalogRepository.create(value), saved)

  expectSameGraph(await page.evaluate((id) => catalogRepository.load(id), saved.id), saved)
})

test('rejects a stored catalog whose root object is missing', async ({ page }) => {
  const catalog = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), catalog)
  await page.evaluate(
    ({ catalogId, objectId }) => catalogRepository.deleteStoredObject(catalogId, objectId),
    { catalogId: catalog.id, objectId: catalog.rootId },
  )

  const error = await page.evaluate(async (id) => {
    try {
      await catalogRepository.load(id)
    } catch (value) {
      return { code: (value as { code?: string }).code, message: (value as Error).message }
    }
  }, catalog.id)
  expect(error).toEqual({ code: 'invalid-data', message: 'The saved catalog contains a reference from a missing object.' })
})

test('rejects a stored catalog whose reference points to a missing object', async ({ page }) => {
  const catalog = await page.evaluate(() => catalogRepository.fixture())
  const root = catalog.objects.find((object) => object.id === catalog.rootId)!
  const referencedId = Object.values(root.links).flat()[0]
  expect(referencedId).toBeTruthy()
  await page.evaluate((value) => catalogRepository.create(value), catalog)
  await page.evaluate(
    ({ catalogId, objectId }) => catalogRepository.deleteStoredObject(catalogId, objectId),
    { catalogId: catalog.id, objectId: referencedId },
  )

  const error = await page.evaluate(async (id) => {
    try {
      await catalogRepository.load(id)
    } catch (value) {
      return { code: (value as { code?: string }).code, message: (value as Error).message }
    }
  }, catalog.id)
  expect(error).toEqual({ code: 'invalid-data', message: 'The saved catalog contains a reference to a missing object.' })
})

test('lists saved catalogs by most recent save without loading their graphs', async ({ page }) => {
  const first = await page.evaluate(() => catalogRepository.fixture())
  const second = structuredClone(first)
  second.id = '00000000-0000-4000-8000-999999999997'
  second.sourceName = 'second.json'
  second.objects.find((object) => object.id === second.rootId)!.properties.title = 'Second catalog'

  await page.evaluate((value) => catalogRepository.create(value), first)
  await page.waitForTimeout(5)
  await page.evaluate((value) => catalogRepository.create(value), second)

  const catalogs = await page.evaluate(() => catalogRepository.list())
  expect(catalogs.map(({ id }) => id)).toEqual([second.id, first.id])
  expect(catalogs[0]).toMatchObject({ title: 'Second catalog', sourceName: 'second.json' })
  expect(catalogs[0].objectCount).toBe(second.objects.length)
  expect(catalogs[0].createdAt).toBeGreaterThan(0)
})

test('deletes selected catalogs and all of their scoped records', async ({ page }) => {
  const first = await page.evaluate(() => catalogRepository.fixture())
  const second = structuredClone(first)
  second.id = '00000000-0000-4000-8000-999999999997'
  await page.evaluate((values) => Promise.all(values.map((value) => catalogRepository.create(value))), [first, second])
  const firstBefore = await page.evaluate((id) => catalogRepository.storedRecordCounts(id), first.id)
  const secondBefore = await page.evaluate((id) => catalogRepository.storedRecordCounts(id), second.id)
  expect(firstBefore).toEqual(secondBefore)
  expect(firstBefore.catalogs).toBe(1)
  expect(firstBefore.objects).toBeGreaterThan(0)
  expect(firstBefore.references).toBeGreaterThan(0)

  await page.evaluate((id) => catalogRepository.delete([id]), first.id)

  expect(await page.evaluate((id) => catalogRepository.storedRecordCounts(id), first.id)).toEqual({
    catalogs: 0,
    objects: 0,
    references: 0,
  })
  expect(await page.evaluate((id) => catalogRepository.storedRecordCounts(id), second.id)).toEqual(secondBefore)
  expect(await page.evaluate((id) => catalogRepository.load(id), first.id)).toBeUndefined()
  expect(await page.evaluate((id) => catalogRepository.load(id), second.id)).toEqual(second)
  expect(await page.evaluate(() => catalogRepository.list())).toHaveLength(1)
})

test('deletes every saved catalog', async ({ page }) => {
  const first = await page.evaluate(() => catalogRepository.fixture())
  const second = structuredClone(first)
  second.id = '00000000-0000-4000-8000-999999999997'
  await page.evaluate((values) => Promise.all(values.map((value) => catalogRepository.create(value))), [first, second])
  const before = await page.evaluate(() => catalogRepository.storedRecordCounts())
  expect(before.catalogs).toBe(2)
  expect(before.objects).toBeGreaterThan(0)
  expect(before.references).toBeGreaterThan(0)

  await page.evaluate(() => catalogRepository.deleteAll())
  expect(await page.evaluate(() => catalogRepository.storedRecordCounts())).toEqual({
    catalogs: 0,
    objects: 0,
    references: 0,
  })
  expect(await page.evaluate(() => catalogRepository.list())).toEqual([])
  for (const id of [first.id, second.id]) {
    expect(await page.evaluate((catalogId) => catalogRepository.load(catalogId), id)).toBeUndefined()
  }
})

test('deleting an unknown catalog is harmless', async ({ page }) => {
  await expect(page.evaluate(() => catalogRepository.delete(['00000000-0000-4000-8000-000000000000']))).resolves.toBeUndefined()
  expect(await page.evaluate(() => catalogRepository.storedRecordCounts())).toEqual({ catalogs: 0, objects: 0, references: 0 })
})

test('deleting existing and unknown ids deletes the existing catalog and ignores the missing one', async ({ page }) => {
  const catalog = await page.evaluate(() => catalogRepository.fixture())
  await page.evaluate((value) => catalogRepository.create(value), catalog)
  await page.evaluate((id) => catalogRepository.delete([id, '00000000-0000-4000-8000-000000000000']), catalog.id)
  expect(await page.evaluate(() => catalogRepository.storedRecordCounts())).toEqual({ catalogs: 0, objects: 0, references: 0 })
  expect(await page.evaluate((id) => catalogRepository.load(id), catalog.id)).toBeUndefined()
})
