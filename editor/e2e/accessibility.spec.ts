import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

// Scan current routes and representative catalog lifecycle states under the production CSP. Canonical editor URLs
// are obtained by importing a real fixture; the root route shows first-run content or saved catalogs.

const tree = (page: Page) => page.getByRole('tree', { name: 'Catalog' })
/** A row by its label, field and class; a closed row's name also ends with how many items it holds. */
const item = (page: Page, name: string) =>
  tree(page).getByRole('treeitem', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( · [\\d,]+ items?)?$`) })

async function loadSample(page: Page, name: string) {
  await page.getByLabel('Sample catalog').selectOption(name)
  await page.getByRole('button', { name: 'Load sample' }).click()
}

test('every page and state has no WCAG 2.1 AA violations axe can find', async ({ page }) => {
  await test.step('root launcher with no saved catalogs', async () => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Edit your DCAT-US 3.0 catalog in this browser' })).toBeVisible()
    await expectNoAxeViolations(page)
  })

  await test.step('page not found', async () => {
    await page.goto('/no-such-page')
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
    await expectNoAxeViolations(page)
  })

  await test.step('bare and malformed editor addresses', async () => {
    for (const address of ['/editor', '/editor/not-a-catalog-token']) {
      await page.goto(address)
      await expect(page.getByRole('heading', { level: 1, name: 'Invalid editor address' })).toBeVisible()
      await expect(page.getByRole('link', { name: 'All catalogs', exact: true })).toHaveAttribute('href', '/')
      await expectNoAxeViolations(page)
    }
  })

  await test.step('canonical address for a catalog missing from this browser', async () => {
    await page.goto('/editor/byND73XUQ6eHsUP6ks4Kog')
    await expect(page.getByRole('heading', { level: 1, name: 'Catalog not found in this browser' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'All catalogs', exact: true })).toHaveAttribute('href', '/')
    await expectNoAxeViolations(page)
  })

  await test.step('import page', async () => {
    await page.goto('/import')
    await expect(page.getByRole('heading', { level: 1, name: 'Import a catalog' })).toBeVisible()
    await expectNoAxeViolations(page)
  })

  await test.step('import page with a load error alert', async () => {
    await page.getByLabel('Paste JSON').fill('{"@type": "Catalog", "dataset": [')
    await page.getByRole('button', { name: 'Load pasted JSON' }).click()
    await expect(page.getByRole('alert')).toContainText('This is not valid JSON')
    await expectNoAxeViolations(page)
  })

  await test.step('editor on a loaded catalog, with the tree and detail pane', async () => {
    await loadSample(page, 'dataset-with-distributions.json')
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await expect(page.locator('#detail-heading')).toHaveText('Example Agency Catalog')
    await expectNoAxeViolations(page)
  })

  await test.step('editor with the tree expanded and a nested object open', async () => {
    await item(page, 'Air quality readings Dataset').locator('.catalog-tree__toggle').click()
    await item(page, 'Readings as CSV Distribution').locator('.catalog-tree__toggle').click()
    await item(page, 'Untitled Checksum Checksum').click()
    await expect(page.locator('#detail-heading')).toHaveText('Untitled Checksum')
    await expectNoAxeViolations(page)
  })

  await test.step('editor with the tree filtered', async () => {
    const filter = page.getByLabel('Filter by title or name')
    await filter.fill('readings')
    await expect(page.getByRole('status').filter({ hasText: 'match' })).toHaveText('3 objects match.')
    await expectNoAxeViolations(page)
    await filter.fill('nothing like this')
    await expect(tree(page)).toHaveCount(0)
    await expectNoAxeViolations(page)
  })

  await test.step('root launcher with a saved catalog', async () => {
    await page.getByRole('link', { name: 'All catalogs', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Saved catalogs' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Example Agency Catalog', exact: true })).toBeVisible()
    await expectNoAxeViolations(page)
  })

  await test.step('inline confirmation for deleting one saved catalog', async () => {
    await page.getByRole('button', { name: 'Delete Example Agency Catalog', exact: true }).click()
    await expect(page.getByRole('heading', { level: 3, name: 'Delete Example Agency Catalog?' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Keep catalog', exact: true })).toBeFocused()
    await expectNoAxeViolations(page)
    await page.getByRole('button', { name: 'Keep catalog', exact: true }).click()
  })

  await test.step('inline confirmation for clearing all saved catalogs', async () => {
    await page.getByRole('link', { name: 'Add a catalog', exact: true }).click()
    await loadSample(page, 'minimal-catalog.json')
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await page.getByRole('link', { name: 'All catalogs', exact: true }).click()
    await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Delete all 2 catalogs?' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Keep catalogs', exact: true })).toBeFocused()
    await expectNoAxeViolations(page)
    await page.getByRole('button', { name: 'Keep catalogs', exact: true }).click()
  })

  await test.step('saved catalog opens through its canonical link and restores on reload', async () => {
    await page.getByRole('link', { name: 'Example Agency Catalog', exact: true }).click()
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await page.reload()
    await expect(page.locator('#detail-heading')).toHaveText('Example Agency Catalog')
    await expectNoAxeViolations(page)
  })

})

test('storage-unavailable routes have no WCAG 2.1 AA violations axe can find', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })
  })

  await test.step('catalog launcher cannot read storage', async () => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 2, name: 'Saved catalogs are unavailable' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Add a catalog', exact: true })).toBeVisible()
    await expectNoAxeViolations(page)
  })

  await test.step('canonical editor cannot read storage', async () => {
    await page.goto('/editor/byND73XUQ6eHsUP6ks4Kog')
    await expect(page.getByRole('heading', { level: 1, name: 'Browser storage unavailable' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'All catalogs', exact: true })).toHaveAttribute('href', '/')
    await expectNoAxeViolations(page)
  })
})
