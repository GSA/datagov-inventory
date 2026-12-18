import type { Page } from '@playwright/test'
import { test, expect, expectCatalogSaved, expectNoAxeViolations } from './fixtures'

async function openSampleCatalog(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await expect(page.getByRole('form', { name: 'Edit Example Agency Catalog' })).toBeVisible()
  return page.url()
}

test('blocks a second tab from editing the same catalog and lets it retry after the owner closes', async ({ page }) => {
  const catalogUrl = await openSampleCatalog(page)
  await page.getByRole('textbox', { name: /^Title/ }).fill('Saved before closing the editor')
  await page.getByRole('textbox', { name: /^Title/ }).blur()
  await expectCatalogSaved(page)
  const secondTab = await page.context().newPage()

  try {
    await secondTab.goto(catalogUrl)
    await expect(secondTab.getByText(
      'This catalog is already being edited in another tab. Close that editor before editing here.',
    )).toBeVisible()
    await expect(secondTab.getByRole('heading', { name: 'Catalog already being edited' })).toBeFocused()
    await expect(secondTab.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(secondTab.getByRole('link', { name: 'All catalogs' })).toBeVisible()
    await expect(secondTab.getByRole('form')).toHaveCount(0)
    await expect(secondTab.getByRole('tree')).toHaveCount(0)
    for (const width of [375, 1440]) {
      await secondTab.setViewportSize({ width, height: 900 })
      expect(await secondTab.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await expectNoAxeViolations(secondTab)
    }

    await secondTab.getByRole('button', { name: 'Try again' }).click()
    await expect(secondTab.getByText(
      'This catalog is already being edited in another tab. Close that editor before editing here.',
    )).toBeVisible()
    await expect(secondTab.getByRole('form')).toHaveCount(0)

    await page.close()
    await secondTab.getByRole('button', { name: 'Try again' }).click()
    const restoredForm = secondTab.getByRole('form', { name: 'Edit Saved before closing the editor' })
    await expect(restoredForm).toBeVisible()
    await expect(restoredForm.getByRole('textbox', { name: /^Title/ })).toHaveValue('Saved before closing the editor')
  } finally {
    if (!secondTab.isClosed()) await secondTab.close()
  }
})

test('opens a catalog from Saved catalogs after its previous owner closes', async ({ page }) => {
  const ownerTab = await page.context().newPage()
  await openSampleCatalog(ownerTab)
  await page.goto('/')

  try {
    await page.getByRole('link', { name: 'Example Agency Catalog' }).click()
    await expect(page.getByRole('heading', { name: 'Catalog already being edited' })).toBeVisible()

    await ownerTab.close()
    await page.getByRole('link', { name: 'All catalogs' }).click()
    await page.getByRole('link', { name: 'Example Agency Catalog' }).click()
    await expect(page.getByRole('form', { name: 'Edit Example Agency Catalog' })).toBeVisible()
  } finally {
    if (!ownerTab.isClosed()) await ownerTab.close()
  }
})

test('releases ownership after saving when the owner navigates to Saved catalogs', async ({ page }) => {
  const catalogUrl = await openSampleCatalog(page)
  await page.getByRole('textbox', { name: /^Title/ }).fill('Saved before leaving editor')
  await page.getByRole('textbox', { name: /^Title/ }).blur()

  const secondTab = await page.context().newPage()
  try {
    await secondTab.goto(catalogUrl)
    await expect(secondTab.getByRole('heading', { name: 'Catalog already being edited' })).toBeVisible()

    await page.getByRole('link', { name: 'All catalogs' }).click()
    await expect(page.getByRole('heading', { name: 'Saved catalogs' })).toBeVisible()
    await secondTab.getByRole('button', { name: 'Try again' }).click()

    const restoredForm = secondTab.getByRole('form', { name: 'Edit Saved before leaving editor' })
    await expect(restoredForm).toBeVisible()
    await expect(restoredForm.getByRole('textbox', { name: /^Title/ })).toHaveValue('Saved before leaving editor')
  } finally {
    await secondTab.close()
  }
})

test('keeps the editor and ownership when leaving would discard a failed autosave', async ({ page }) => {
  const catalogUrl = await openSampleCatalog(page)
  await page.evaluate(() => {
    const state = window as unknown as { failCatalogSave: boolean }
    state.failCatalogSave = true
    const put = IDBObjectStore.prototype.put
    Object.defineProperty(IDBObjectStore.prototype, 'put', {
      configurable: true,
      value: function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
        if (state.failCatalogSave && this.name === 'catalogs') {
          throw new DOMException('Browser storage is full.', 'QuotaExceededError')
        }
        return key === undefined ? put.call(this, value) : put.call(this, value, key)
      },
    })
  })

  const title = page.getByRole('textbox', { name: /^Title/ })
  await title.fill('Unsaved catalog title')
  await title.blur()
  await expect(page.locator('.save-status')).toHaveText('Save failed')
  const saveError = page.getByRole('alert').filter({ hasText: 'Your latest changes could not be saved in this browser.' })
  await expect(saveError).toBeVisible()
  await expectNoAxeViolations(page)

  const secondTab = await page.context().newPage()
  try {
    await page.getByRole('link', { name: 'All catalogs' }).click()
    await expect(page).toHaveURL(catalogUrl)
    await expect(saveError).toBeVisible()

    await secondTab.goto(catalogUrl)
    await expect(secondTab.getByRole('heading', { name: 'Catalog already being edited' })).toBeVisible()

    await page.evaluate(() => {
      ;(window as unknown as Window & { failCatalogSave: boolean }).failCatalogSave = false
    })
    await title.fill('Saved after retry')
    await title.blur()
    await expectCatalogSaved(page)
    await page.getByRole('link', { name: 'All catalogs' }).click()
    await expect(page.getByRole('heading', { name: 'Saved catalogs' })).toBeVisible()

    await secondTab.getByRole('button', { name: 'Try again' }).click()
    await expect(secondTab.getByRole('form', { name: 'Edit Saved after retry' })).toBeVisible()
  } finally {
    await secondTab.close()
  }
})

test('allows different catalogs to be edited in separate tabs', async ({ page }) => {
  await openSampleCatalog(page)
  const secondTab = await page.context().newPage()

  try {
    await openSampleCatalog(secondTab)
    await expect(page.getByRole('form', { name: 'Edit Example Agency Catalog' })).toBeVisible()
    await expect(secondTab.getByRole('form', { name: 'Edit Example Agency Catalog' })).toBeVisible()
  } finally {
    await secondTab.close()
  }
})

test('fails closed when the browser does not support Web Locks', async ({ page }) => {
  const catalogUrl = await openSampleCatalog(page)
  const unsupportedTab = await page.context().newPage()

  try {
    await unsupportedTab.addInitScript(() => {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
    })
    await unsupportedTab.goto(catalogUrl)
    await expect(unsupportedTab.getByRole('heading', { name: 'Catalog editing unavailable' })).toBeFocused()
    await expect(unsupportedTab.getByRole('alert')).toContainText(
      'To edit a catalog, open this editor in an up-to-date version of Chrome at its https:// address, then try again.',
    )
    await expect(unsupportedTab.getByRole('form')).toHaveCount(0)
    await expect(unsupportedTab.getByRole('tree')).toHaveCount(0)
    await expectNoAxeViolations(unsupportedTab)
  } finally {
    await unsupportedTab.close()
  }
})
