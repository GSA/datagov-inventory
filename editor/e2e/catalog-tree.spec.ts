import type { Locator, Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './fixtures'
import { largeCatalog } from '../fixtures/largeCatalog'

const tree = (page: Page) => page.getByRole('tree', { name: 'Catalog' })
/** A row by its label, field and class; a closed row's name also ends with how many items it holds. */
const item = (page: Page, name: string) =>
  tree(page).getByRole('treeitem', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( · [\\d,]+ items?)?$`) })
const filter = (page: Page) => page.getByLabel('Filter by title or name')
/** The sample's catalog and dataset name the same publisher, so it merged into one object on import (ADR 0008). */
const PUBLISHER = 'Example Agency Publisher · Organization Shared · 2 places'

async function loadSample(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
}

for (const width of [320, 375, 1440]) {
  test(`keeps catalog navigation usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await loadSample(page)
    const nav = page.getByRole('navigation', { name: 'Catalog contents' })
    await expect(page.getByRole('heading', { name: 'Catalog contents' })).toBeVisible()
    await expect(nav.getByLabel('Filter by title or name')).toBeVisible()
    await expect(nav.getByRole('tree', { name: 'Catalog' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])
  })
}

test('browses the catalog tree with the mouse and the keyboard', async ({ page }) => {
  await loadSample(page)
  const catalog = item(page, 'Example Agency Catalog')
  const dataset = item(page, 'Air quality readings Dataset')
  const csv = item(page, 'Readings as CSV Distribution')

  // The catalog is open, and lists its own objects; the dataset is closed.
  await expect(tree(page).getByRole('treeitem')).toHaveText([
    'Example Agency Catalog',
    PUBLISHER,
    'Air quality readings Dataset · 5 items',
  ])
  await expect(catalog).toHaveAttribute('aria-level', '1')
  await expect(catalog).toHaveAttribute('aria-expanded', 'true')
  await expect(catalog).toHaveAttribute('aria-selected', 'true')
  await expect(dataset).toHaveAttribute('aria-level', '2')
  await expect(dataset).toHaveAttribute('aria-posinset', '2')
  await expect(dataset).toHaveAttribute('aria-setsize', '2')
  await expect(dataset).toHaveAttribute('aria-expanded', 'false')

  // One tab stop: the selected object.
  await filter(page).focus()
  await page.keyboard.press('Tab')
  await expect(catalog).toBeFocused()
  await expect(tree(page).locator('[tabindex="0"]')).toHaveCount(1)

  // Down moves; Right opens a closed object, then moves into it.
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(dataset).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(dataset).toHaveAttribute('aria-expanded', 'true')
  await expect(dataset).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(item(page, 'Air Quality Team Contact point · Contact')).toBeFocused()
  await expect(item(page, 'Air Quality Team Contact point · Contact')).toHaveAttribute('aria-level', '3')
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await expect(csv).toBeFocused()

  // Enter opens the object on the right, and focus stays in the tree.
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/distribution\/[A-Za-z0-9_-]{22}$/)
  await expect(page.getByRole('heading', { level: 2, name: 'Readings as CSV' })).toBeVisible()
  await expect(csv).toHaveAttribute('aria-selected', 'true')
  await expect(catalog).toHaveAttribute('aria-selected', 'false')
  await expect(csv).toBeFocused()

  // Left closes an open object, then moves to the object above; Home and End go to the first and last row.
  await page.keyboard.press('ArrowRight')
  await expect(item(page, 'Untitled Checksum Checksum')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(csv).toHaveAttribute('aria-expanded', 'false')
  await expect(item(page, 'Untitled Checksum Checksum')).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await expect(dataset).toBeFocused()
  await page.keyboard.press('End')
  await expect(item(page, 'Readings API Distribution')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(catalog).toBeFocused()
  await page.keyboard.press(' ')
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])

  // A click on the arrow opens or closes; a click on the row opens the object.
  await dataset.locator('.catalog-tree__toggle').click()
  await expect(dataset).toHaveAttribute('aria-expanded', 'false')
  await expect(csv).toHaveCount(0)
  await item(page, PUBLISHER).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/organization\/[A-Za-z0-9_-]{22}$/)

  // Issue #24: Object reference links in forms are out of scope (blocked by #25).
  // This test would check that clicking a link in the detail pane opens the tree to that object.
  // Skipping until object references are implemented.
})

test('filters the tree by title or name', async ({ page }) => {
  await loadSample(page)
  await filter(page).fill('READINGS')
  await expect(page.getByRole('status').filter({ hasText: 'match' })).toHaveText('3 objects match.')
  // Each match, with the objects above it, open.
  await expect(tree(page).getByRole('treeitem')).toHaveText([
    'Example Agency Catalog',
    'Air quality readings Dataset',
    'Readings as CSV Distribution',
    'Readings API Distribution',
  ])
  await item(page, 'Readings API Distribution').click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/distribution\/[A-Za-z0-9_-]{22}$/)

  await filter(page).fill('nothing like this')
  await expect(page.getByRole('status').filter({ hasText: 'match' })).toHaveText('No objects match. Try part of a title or name.')
  await expect(tree(page)).toHaveCount(0)

  await filter(page).fill('')
  // As before filtering, but with the dataset of the object opened while filtering open too.
  await expect(tree(page).getByRole('treeitem')).toHaveText([
    'Example Agency Catalog',
    PUBLISHER,
    'Air quality readings Dataset',
    'Air Quality Team Contact point · Contact',
    PUBLISHER,
    'Untitled Period of Time Temporal · Period of Time',
    'Readings as CSV Distribution · 1 item',
    'Readings API Distribution',
  ])
})

test('marks the place a shared object was opened in, and outlines its other places', async ({ page }) => {
  await loadSample(page)
  // Share the dataset's contact with the catalog.
  await page.getByRole('group', { name: /^Contact point( \*)?$/ }).getByRole('combobox').fill('air')
  await page.getByRole('option', { name: /Air Quality Team/ }).click()
  await item(page, 'Air quality readings Dataset').locator('.catalog-tree__toggle').click()
  const places = tree(page).getByRole('treeitem', { name: 'Air Quality Team Contact point · Contact Shared · 2 places' })
  await expect(places).toHaveCount(2)
  const [inDataset, inCatalog] = [places.first(), places.last()]
  await expect(inDataset).toHaveAttribute('aria-level', '3')
  await expect(inCatalog).toHaveAttribute('aria-level', '2')
  // The contact's two places, and the publisher's, merged on import.
  await expect(tree(page).locator('.catalog-tree__shared')).toHaveCount(4)

  // A click selects that row only; the other place is outlined as the same object, and is not selected.
  await inCatalog.click()
  await expect(inCatalog).toHaveAttribute('aria-selected', 'true')
  await expect(inDataset).toHaveAttribute('aria-selected', 'false')
  await expect(inDataset).toHaveClass('catalog-tree__same')
  await expect(inCatalog).not.toHaveClass('catalog-tree__same')
  await expect(tree(page).getByRole('treeitem', { selected: true })).toHaveCount(1)
  await expect(inCatalog).toHaveAttribute('tabindex', '0')

  // Enter on the other place moves the selection there.
  await inDataset.focus()
  await page.keyboard.press('Enter')
  await expect(inDataset).toHaveAttribute('aria-selected', 'true')
  await expect(inCatalog).toHaveAttribute('aria-selected', 'false')
  await expect(inCatalog).toHaveClass('catalog-tree__same')

  // Opened from a parent's form, the place under that parent is the selected one.
  await item(page, 'Example Agency Catalog').click()
  await page.getByRole('group', { name: /^Contact point( \*)?$/ }).getByRole('link', { name: 'Air Quality Team' }).click()
  await expect(inCatalog).toHaveAttribute('aria-selected', 'true')
  await expect(inDataset).toHaveClass('catalog-tree__same')
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()).violations).toEqual([])
})

test('counts the items in a closed row, and lines up each level', async ({ page }) => {
  await loadSample(page)
  const dataset = item(page, 'Air quality readings Dataset')
  await expect(dataset.locator('.catalog-tree__count')).toHaveText('· 5 items')
  await dataset.locator('.catalog-tree__toggle').click()
  await expect(dataset).toHaveAttribute('aria-expanded', 'true')
  await expect(dataset.locator('.catalog-tree__count')).toHaveCount(0)
  await expect(item(page, 'Readings as CSV Distribution').locator('.catalog-tree__count')).toHaveText('· 1 item')

  // Leaves keep the arrow's place, so their labels start where their expandable siblings' do.
  const left = (name: string) => item(page, name).first().locator('bdi').evaluate((bdi) => bdi.getBoundingClientRect().left)
  expect(await left(PUBLISHER)).toBe(await left('Air quality readings Dataset'))
  expect(await left('Readings API Distribution')).toBe(await left('Readings as CSV Distribution'))
  expect(await left('Air Quality Team Contact point · Contact')).toBeGreaterThan(await left('Air quality readings Dataset'))
})

test('cuts a long label to one line, and keeps all of it in the name and on hover', async ({ page }) => {
  await loadSample(page)
  const long = 'Hourly ambient air quality readings from every monitoring station in the region, 2010 to present'
  await item(page, 'Air quality readings Dataset').click()
  const title = page.getByRole('textbox', { name: /^Title/ })
  await title.fill(long)
  await title.blur()
  const row = item(page, `${long} Dataset`)
  await expect(row).toBeVisible()
  const label = row.locator('bdi')
  await expect(label).toHaveAttribute('title', long)
  await expect(label).toHaveCSS('text-overflow', 'ellipsis')
  expect(await label.evaluate((bdi) => bdi.scrollWidth > bdi.clientWidth)).toBe(true)
  // One line: as tall as a short row.
  const height = (name: string, first = false) => (first ? item(page, name).first() : item(page, name)).evaluate((li) => li.getBoundingClientRect().height)
  expect(await height(`${long} Dataset`)).toBe(await height(PUBLISHER, true))
})

test('cuts only the label of a long row in a narrow pane, and keeps its field and class, count and shared tag', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 })
  await loadSample(page)
  const cut = (element: Locator) => element.evaluate((part) => part.scrollWidth > part.clientWidth)
  const right = (element: Locator) => element.evaluate((part) => part.getBoundingClientRect().right)

  // A row that fits is not cut.
  const short = item(page, 'Air quality readings Dataset')
  expect(await cut(short.locator('bdi'))).toBe(false)
  expect(await cut(short.locator('.catalog-tree__class'))).toBe(false)

  const long = 'Hourly ambient air quality readings from every monitoring station in the region, 2010 to present'
  await short.click()
  const title = page.getByRole('textbox', { name: /^Title/ })
  await title.fill(long)
  await title.blur()
  await item(page, PUBLISHER).click()
  const name = page.getByRole('textbox', { name: /^Name/ })
  await name.fill(long)
  await name.blur()

  const dataset = item(page, `${long} Dataset`)
  const shared = item(page, `${long} Publisher · Organization Shared · 2 places`)
  await expect(dataset.locator('.catalog-tree__count')).toHaveText('· 5 items')
  await expect(shared.locator('.catalog-tree__shared')).toBeVisible()
  for (const row of [dataset, shared]) {
    const label = row.locator('bdi')
    await expect(label).toHaveAttribute('title', long)
    expect(await cut(label)).toBe(true)
    expect(await cut(row.locator('.catalog-tree__class'))).toBe(false)
    for (const part of await row.locator('.catalog-tree__class, .catalog-tree__count, .catalog-tree__shared').all()) {
      expect(await right(part)).toBeLessThanOrEqual(await right(row))
    }
  }
})

test('keeps catalog navigation sticky while the tree scrolls independently', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/import')
  await page.getByLabel('Choose a DCAT-US 3.0 JSON file').setInputFiles({
    name: 'scrolling.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(largeCatalog(50))),
  })
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await expect(tree(page).getByRole('treeitem')).toHaveCount(51)
  await tree(page).getByRole('treeitem', { name: /^Air quality 0 / }).click()
  const nav = page.getByRole('navigation', { name: 'Catalog contents' })
  const column = page.locator('.editor-nav').filter({ has: nav })
  await column.evaluate((element) => element.scrollIntoView({ block: 'start' }))
  const pageBefore = await page.evaluate(() => window.scrollY)
  await page.evaluate(() => window.scrollBy(0, window.innerHeight / 2))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(pageBefore)
  await expect(async () => {
    const box = await column.boundingBox()
    expect(Math.abs(box!.y)).toBeLessThanOrEqual(1)
  }).toPass()
  await expect(filter(page)).toBeInViewport()

  const scroll = await page.locator('.catalog-tree').evaluate((pane) => {
    pane.scrollTop = 0
    const before = window.scrollY
    pane.scrollTop = pane.scrollHeight
    return { top: pane.scrollTop, pageBefore: before, pageAfter: window.scrollY }
  })
  expect(scroll.top).toBeGreaterThan(0)
  expect(scroll.pageAfter).toBe(scroll.pageBefore)
})

test('opens an object in a 3,000-dataset catalog and limits a filter that matches thousands', async ({ page }, testInfo) => {
  testInfo.setTimeout(60_000)
  await page.goto('/import')
  await page.getByLabel('Choose a DCAT-US 3.0 JSON file').setInputFiles({
    name: 'large.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(largeCatalog())),
  })
  // TODO #29 Speed up the saveCatalog time for a large catalog
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/, { timeout: 30_000 })
  await expect(tree(page).getByRole('treeitem')).toHaveCount(1 + 3_000)

  await filter(page).fill('json download')
  // The filter is deferred, so on a slow runner filtering 3,000 datasets can take longer than the default wait.
  await expect(page.getByRole('status').filter({ hasText: 'match' })).toHaveText(
    '3,000 objects match. Showing the first 200: type more to narrow them down.',
    { timeout: 15_000 },
  )
  await expect(tree(page).getByRole('treeitem')).toHaveCount(1 + 200 * 2, { timeout: 15_000 })
  await filter(page).fill('water use 2995')
  await expect(tree(page).getByRole('treeitem')).toHaveText([
    'Generated catalog of 3,000 datasets',
    'Water use 2995 Dataset',
  ])
  // Opened while filtering, it is still in view once the filter is cleared.
  await item(page, 'Water use 2995 Dataset').click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/dataset\/[A-Za-z0-9_-]{22}$/)
  await filter(page).fill('')
  const dataset = item(page, 'Water use 2995 Dataset')
  await dataset.locator('.catalog-tree__toggle').click()
  await item(page, 'JSON download Distribution').click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/distribution\/[A-Za-z0-9_-]{22}$/)
  const selected = tree(page).getByRole('treeitem', { selected: true })
  await expect(tree(page).getByRole('treeitem')).toHaveCount(1 + 3_000 + 5)
  await expect(selected).toHaveText('JSON download Distribution')
  await expectInTreeView(page, selected)
})

/** The row is within the tree's visible area (the tree scrolls on its own). */
async function expectInTreeView(page: Page, row: Locator) {
  await expect(async () => {
    const [box, pane] = await Promise.all([row.boundingBox(), page.locator('.catalog-tree').boundingBox()])
    expect(box!.y).toBeGreaterThanOrEqual(pane!.y)
    expect(box!.y + box!.height).toBeLessThanOrEqual(pane!.y + pane!.height)
  }).toPass()
}
