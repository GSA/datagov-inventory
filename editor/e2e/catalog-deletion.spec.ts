import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

async function openSampleCatalog(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await page.getByRole('treeitem', { name: 'Air quality readings Dataset' }).click()
  const form = page.getByRole('form', { name: 'Edit Air quality readings' })
  await expect(form).toBeVisible()
  return form
}

async function deleteCatalogFromList(page: Page, deleteAll: boolean) {
  if (deleteAll) {
    await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
    await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
  } else {
    await page.getByRole('button', { name: 'Delete Example Agency Catalog' }).click()
    await page.getByRole('button', { name: 'Delete catalog', exact: true }).click()
  }
  await expect(page.getByRole('status').filter({ hasText: 'deleted from this browser' })).toBeVisible()
}

for (const deleteAll of [false, true]) {
  test(`deleting ${deleteAll ? 'all catalogs' : 'an open catalog'} in another tab stops editing and validation`, async ({ page }) => {
    await page.addInitScript(() => {
      const state = window as unknown as Window & { validationRequests: number }
      state.validationRequests = 0
      const postMessage = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (
        message: unknown,
        transferOrOptions?: Transferable[] | StructuredSerializeOptions,
      ) {
        if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'validateCatalog') {
          state.validationRequests++
        }
        Reflect.apply(postMessage, this, transferOrOptions === undefined
          ? [message]
          : [message, transferOrOptions])
      }
    })
    const form = await openSampleCatalog(page)
    const deletingTab = await page.context().newPage()
    try {
      await deletingTab.goto('/')
      const issued = form.getByRole('textbox', { name: /^Issued/ })
      await issued.fill('not a date')
      await issued.blur()
      await deleteCatalogFromList(deletingTab, deleteAll)
      const missingHeading = page.getByRole('heading', { name: 'Catalog not found in this browser' })
      await expect(missingHeading).toBeFocused()
      await expect(page.getByRole('form')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Validate catalog' })).toHaveCount(0)
      const validationRequestsOnDeletion = await page.evaluate(
        () => (window as unknown as Window & { validationRequests: number }).validationRequests,
      )
      for (const width of [375, 1440]) {
        await page.setViewportSize({ width, height: 900 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
        await expectNoAxeViolations(page)
      }

      await page.waitForTimeout(2200)
      await expect(missingHeading).toBeVisible()
      await expect(page.getByText('Fix this error')).toHaveCount(0)
      await expect(page.locator('.usa-error-message')).toHaveCount(0)
      await expect.poll(() => page.evaluate(
        () => (window as unknown as Window & { validationRequests: number }).validationRequests,
      )).toBe(validationRequestsOnDeletion)
    } finally {
      await deletingTab.close()
    }
  })
}
