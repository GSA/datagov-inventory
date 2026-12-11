import type { Page } from '@playwright/test'
import { expect, expectCatalogSaved, expectNoAxeViolations, test } from './fixtures'

const startHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Edit your DCAT-US 3.0 catalog in this browser' })
const savedCatalogsHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'Saved catalogs' })

async function confirmDeleteAll(page: Page) {
  await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Delete all catalogs?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep catalogs', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
  await expect(page.getByText('No catalogs are saved in this browser.')).toBeVisible()
}

async function saveSample(page: Page, sample = 'minimal-catalog.json') {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption(sample)
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
}

async function saveNamedCatalog(page: Page, title: string) {
  await page.goto('/import')
  await page.getByLabel('Paste JSON').fill(JSON.stringify({ '@type': 'Catalog', title, dataset: [] }))
  await page.getByRole('button', { name: 'Load pasted JSON' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await expectCatalogSaved(page)
  return page.url()
}

async function saveTwoCatalogs(page: Page) {
  const firstUrl = await saveNamedCatalog(page, 'First catalog')
  const secondUrl = await saveNamedCatalog(page, 'Second catalog')
  await page.goto('/')
  await expect(savedCatalogsHeading(page)).toBeVisible()
  await expect(page.getByText('2 catalogs', { exact: true })).toBeVisible()
  return { firstUrl, secondUrl }
}

const catalogLinks = (page: Page) => page.getByRole('region', { name: 'Saved catalogs', exact: true })
  .locator('h2 a')

test('lists two catalogs by most recent save and reorders after an edit', async ({ page }) => {
  const { firstUrl } = await saveTwoCatalogs(page)
  await expect(catalogLinks(page)).toHaveText(['Second catalog', 'First catalog'])

  await page.getByRole('link', { name: 'First catalog', exact: true }).click()
  await expect(page).toHaveURL(firstUrl)
  const title = page.getByRole('form').getByRole('textbox', { name: /^Title/ })
  await title.fill('First catalog updated')
  await title.blur()
  await expectCatalogSaved(page)
  await page.getByRole('link', { name: 'All catalogs', exact: true }).click()
  await expect(catalogLinks(page)).toHaveText(['First catalog updated', 'Second catalog'])

  await page.reload()
  await expect(catalogLinks(page)).toHaveText(['First catalog updated', 'Second catalog'])
})

test('canceling delete-all preserves both saved catalogs after reload', async ({ page }) => {
  await saveTwoCatalogs(page)
  await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
  const confirmation = page.getByRole('heading', { level: 2, name: 'Delete all catalogs?' })
  await expect(confirmation).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep catalogs', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Keep catalogs', exact: true }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(catalogLinks(page)).toHaveText(['Second catalog', 'First catalog'])

  await page.reload()
  await expect(catalogLinks(page)).toHaveText(['Second catalog', 'First catalog'])
  await expect(page.getByText('2 catalogs', { exact: true })).toBeVisible()
})

test('accepting delete-all removes both saved catalogs after reload', async ({ page }) => {
  const { firstUrl, secondUrl } = await saveTwoCatalogs(page)
  await confirmDeleteAll(page)
  await expect(
    page.getByRole('status').filter({
      hasText: '2 catalogs were deleted from this browser.',
    }),
  ).toBeVisible()
  await expect(page.getByText('No catalogs are saved in this browser.')).toBeVisible()

  await page.reload()
  await expect(savedCatalogsHeading(page)).toBeVisible()
  for (const url of [firstUrl, secondUrl]) {
    await page.goto(url)
    await expect(page.getByRole('heading', { level: 1, name: 'Catalog not found in this browser' })).toBeVisible()
  }
})

test('canceling deletion of one catalog preserves both catalogs after reload', async ({ page }) => {
  await saveTwoCatalogs(page)
  await page.getByRole('button', { name: 'Delete First catalog', exact: true }).click()
  const confirmation = page.getByRole('heading', { level: 3, name: 'Delete First catalog?' })
  await expect(confirmation).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep catalog', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Keep catalog', exact: true }).click()
  await expect(confirmation).toHaveCount(0)
  await expect(catalogLinks(page)).toHaveText(['Second catalog', 'First catalog'])

  await page.reload()
  await expect(catalogLinks(page)).toHaveText(['Second catalog', 'First catalog'])
  await expect(page.getByText('2 catalogs', { exact: true })).toBeVisible()
})

test('accepting deletion of one catalog preserves the other after reload', async ({ page }) => {
  const { firstUrl, secondUrl } = await saveTwoCatalogs(page)
  await page.getByRole('button', { name: 'Delete First catalog', exact: true }).click()
  await expect(page.getByRole('heading', { level: 3, name: 'Delete First catalog?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep catalog', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Delete catalog', exact: true }).click()
  const deletionStatus = page.getByRole('status').filter({
    hasText: '1 catalog was deleted from this browser.',
  })
  await expect(deletionStatus).toBeVisible()
  await expect(catalogLinks(page)).toHaveText(['Second catalog'])

  await page.reload()
  await expect(catalogLinks(page)).toHaveText(['Second catalog'])
  await expect(page.getByText('1 catalog', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Second catalog', exact: true }).click()
  await expect(page).toHaveURL(secondUrl)
  await expect(page.getByRole('heading', { level: 1, name: 'Second catalog' })).toBeVisible()
  await page.goto(firstUrl)
  await expect(page.getByRole('heading', { level: 1, name: 'Catalog not found in this browser' })).toBeVisible()
})

test('Start offers an import before the tab has had a catalog', async ({ page }) => {
  await page.goto('/')
  await expect(startHeading(page)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Import your catalog' })).toHaveAttribute('href', '/import')
})

test('Start remains available on return and reload until the tab has had a catalog', async ({ page }) => {
  await page.goto('/')
  await expect(startHeading(page)).toBeVisible()
  await page.getByRole('link', { name: 'Import your catalog', exact: true }).click()
  await page.getByRole('link', { name: 'Catalogs', exact: true }).click()
  await expect(startHeading(page)).toBeVisible()
  await page.getByRole('link', { name: 'Help', exact: true }).click()
  await page.getByRole('link', { name: 'Catalogs', exact: true }).click()
  await expect(startHeading(page)).toBeVisible()
  await page.reload()
  await expect(startHeading(page)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Import your catalog', exact: true })).toBeVisible()
})

test('finding existing catalogs ends onboarding even after the last catalog is deleted', async ({ page }) => {
  await saveSample(page)
  await page.evaluate(() => sessionStorage.clear())
  await page.goto('/')
  await expect(savedCatalogsHeading(page)).toBeVisible()
  await confirmDeleteAll(page)
  await page.reload()
  await expect(savedCatalogsHeading(page)).toBeVisible()
})

test('a direct import records catalog history before the first visit to Saved catalogs', async ({ page }) => {
  await saveSample(page)
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('datagov-inventory:ui-session')!).hasHadCatalog)).toBe(true)
  await page.goto('/')
  await confirmDeleteAll(page)
  await page.reload()
  await expect(savedCatalogsHeading(page)).toBeVisible()
})

test('an unsuccessful import does not dismiss Start', async ({ page }) => {
  await page.goto('/import')
  await page.getByLabel('Paste JSON').fill('not JSON')
  await page.getByRole('button', { name: 'Load pasted JSON' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('link', { name: 'Catalogs', exact: true }).click()
  await expect(startHeading(page)).toBeVisible()
  await expectNoAxeViolations(page)
})

test('returns to saved catalogs and reopens the same catalog', async ({ page }) => {
  await saveSample(page, 'dataset-with-distributions.json')
  const editorUrl = page.url()

  await page.getByRole('link', { name: 'All catalogs', exact: true }).click()

  await expect(savedCatalogsHeading(page)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Add a catalog' })).toHaveAttribute('href', '/import')
  await page.getByRole('link', { name: 'Example Agency Catalog', exact: true }).click()
  await expect(page).toHaveURL(editorUrl)
  await expect(page.getByRole('heading', { level: 1, name: 'Example Agency Catalog' })).toBeVisible()
})


test('canonical catalog addresses restore after reload', async ({ page }) => {
  await saveSample(page)
  const editorUrl = page.url()
  await page.reload()
  await expect(page).toHaveURL(editorUrl)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
})

test('deletes one catalog from the listing after inline confirmation', async ({ page }) => {
  await saveSample(page)
  await page.goto('/')

  await page.getByRole('button', { name: /Delete minimal-catalog/ }).click()
  const confirmation = page.getByRole('heading', { level: 3, name: /Delete minimal-catalog/ })
  await expect(confirmation).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep catalog', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Delete catalog' }).last().click()

  await expect(
    page.getByRole('status').filter({
      hasText: '1 catalog was deleted from this browser.',
    }),
  ).toBeVisible()
  await expect(page.getByText('No catalogs are saved in this browser.')).toBeVisible()
  await expect(savedCatalogsHeading(page)).toBeVisible()
})

test('catalog management reflows and passes automated accessibility checks', async ({ page }) => {
  await saveSample(page, 'dataset-with-distributions.json')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')

  await expect(savedCatalogsHeading(page)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expectNoAxeViolations(page)
})

test('row deletion confirmation wraps a long unbroken title at 320px', async ({ page }) => {
  const title = 'LongUnbrokenTitle'.repeat(10)
  await saveNamedCatalog(page, title)
  await page.setViewportSize({ width: 320, height: 812 })
  await page.goto('/')
  await page.getByRole('button', { name: `Delete ${title}`, exact: true }).click()
  await expect(page.getByRole('heading', { level: 3, name: `Delete ${title}?`, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Keep catalog', exact: true })).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expectNoAxeViolations(page)
})

test('storage-error guidance reflows at 320px without a retry button', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 })
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })
  })
  await page.goto('/')
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Reload the page to try again.')
  await expect(alert.getByRole('button')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Add a catalog', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expectNoAxeViolations(page)
})

test('row delete icon has a 44px touch target on mobile', async ({ page }) => {
  await saveNamedCatalog(page, 'Touch target catalog')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const button = page.getByRole('button', { name: 'Delete Touch target catalog', exact: true })
  await expect(button).toBeVisible()
  const bounds = await button.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.width).toBeGreaterThanOrEqual(44)
  expect(bounds!.height).toBeGreaterThanOrEqual(44)
})
