import { test, expect, expectCatalogSaved } from './fixtures'
import type { Page } from '@playwright/test'

async function loadSample(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
}

async function checkConfirmationLayout(page: Page, screenshotPath: (name: string) => string) {
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    if (width !== 320) await page.locator('.usa-alert--warning').last().screenshot({ path: screenshotPath(`confirmation-${width}.png`) })
  }
}

test.describe('Delete object', () => {
  test('shows delete button for objects', async ({ page }) => {
    await loadSample(page)

    await page.getByRole('treeitem', { name: /Air quality/ }).click()
    await expect(page.getByRole('button', { name: 'Delete object' })).toBeVisible()
  })

  test('the catalog root has no delete button and says where to delete the catalog', async ({ page }) => {
    await loadSample(page)
    await expect(page.locator('#detail-heading')).toHaveText('Example Agency Catalog')

    await expect(page.getByRole('button', { name: 'Delete object' })).toHaveCount(0)
    await expect(page.getByText('To delete this whole catalog, go to Saved catalogs.')).toBeVisible()
    const AxeBuilder = (await import('@axe-core/playwright')).default
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([])

    await page.getByText('To delete this whole catalog').getByRole('link', { name: 'Saved catalogs' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Saved catalogs' })).toBeVisible()
  })

  test('the catalog root hides the delete help when browser storage fails', async ({ page }) => {
    await loadSample(page)
    await page.evaluate(() => {
      IDBDatabase.prototype.transaction = () => {
        throw new DOMException('Storage failed', 'UnknownError')
      }
    })

    await page.getByRole('textbox', { name: /^Title/ }).fill('Updated catalog')
    await page.getByRole('textbox', { name: /^Title/ }).blur()

    await expect(page.locator('.save-status')).toHaveText('Save failed')
    await expect(page.getByText('To delete this whole catalog')).toHaveCount(0)
  })

  test('deletes object', async ({ page }) => {
    await loadSample(page)
    await page.getByRole('treeitem', { name: /Air quality readings/ }).click()

    await page.getByRole('button', { name: 'Delete object' }).click()
    await expect(page.getByRole('heading', { name: 'Delete this object?' })).toBeFocused()
    await expect(page.locator('.usa-alert--warning').getByRole('button')).toHaveText(['Keep object', 'Delete object'])
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Keep object', exact: true })).toBeFocused()
    await expect(page.getByText('Air quality readings is not used anywhere else in this catalog.')).toBeVisible()
    await expect(page.getByRole('treeitem', { name: /Air quality readings/ })).toBeVisible()
    await page.getByRole('button', { name: 'Delete object' }).click()

    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await expect(page.getByRole('treeitem', { name: /Air quality readings/ })).not.toBeVisible()
    await expectCatalogSaved(page)

    await page.reload()

    await expect(page.getByRole('treeitem', { name: /Air quality readings/ })).toHaveCount(0)
  })

  test('cancels object deletion without changing data', async ({ page }, testInfo) => {
    await loadSample(page)
    await page.getByRole('treeitem', { name: /Air quality readings/ }).click()

    await page.getByRole('button', { name: 'Delete object' }).click()
    await checkConfirmationLayout(page, (name) => testInfo.outputPath(name))
    const AxeBuilder = (await import('@axe-core/playwright')).default
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([])
    await page.getByRole('button', { name: 'Keep object' }).click()
    await expect(page.getByRole('button', { name: 'Delete object' })).toBeFocused()

    await expect(page.getByRole('treeitem', { name: /Air quality readings/ })).toBeVisible()
    await expectCatalogSaved(page)

    await page.reload()

    await expect(page.getByRole('treeitem', { name: /Air quality readings/ })).toBeVisible()
  })

  test('deleting an unshared distribution returns to its dataset', async ({ page }) => {
    await loadSample(page)
    await page.getByRole('treeitem', { name: /Air quality readings/ }).click()
    const datasetUrl = page.url()
    const distributions = page.getByRole('group', { name: /^Distribution( \*)?$/ })
    const originalLabels = await distributions.getByRole('link').allTextContents()
    await distributions.getByRole('link', { name: 'Readings API', exact: true }).click()
    await page.getByRole('button', { name: 'Delete object', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Delete this object?' })).toBeFocused()
    await page.getByRole('button', { name: 'Delete object', exact: true }).click()
    await expect(page).toHaveURL(datasetUrl)
    await expect(page.getByRole('heading', { level: 2, name: 'Air quality readings', exact: true })).toBeFocused()
    await expect(distributions.getByRole('link')).toHaveText(originalLabels.filter((label) => label !== 'Readings API'))
    await expectCatalogSaved(page)
    await page.reload()
    await expect(distributions.getByRole('link', { name: 'Readings API', exact: true })).toHaveCount(0)
  })

  test('delete object button has accessible label', async ({ page }) => {
    await loadSample(page)
    await page.getByRole('treeitem', { name: /Air quality/ }).click()

    const deleteButton = page.getByRole('button', { name: 'Delete object' })
    await expect(deleteButton).toBeVisible()
    await expect(deleteButton).toHaveAccessibleName('Delete object')
  })

  test('asks in place, with no dialog, before deleting an object used in several places', async ({ page }, testInfo) => {
    await loadSample(page)
    // The catalog and the dataset share the dataset's contact.
    const contacts = page.getByRole('group', { name: 'Contact point' })
    await contacts.getByRole('combobox').fill('air')
    await page.getByRole('option', { name: /Air Quality Team/ }).click()
    await contacts.getByRole('link', { name: 'Air Quality Team' }).click()

    await page.getByRole('button', { name: 'Delete object' }).click()
    const question = page.getByRole('heading', { name: 'Delete this shared object?' })
    await expect(question).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Keep object', exact: true })).toBeFocused()
    await expect(page.locator('.usa-alert--warning').getByRole('button')).toHaveText(['Keep object', 'Delete from all 2 places'])
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await checkConfirmationLayout(page, (name) => testInfo.outputPath(name))
    await expect(page.locator('.usa-alert--warning .usa-list > li')).toHaveText([
      'Example Agency Catalog › Contact point',
      'Air quality readings › Contact point',
    ])
    const AxeBuilder = (await import('@axe-core/playwright')).default
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(results.violations).toEqual([])

    // Keep object leaves it unchanged, and focus returns to Delete.
    await page.getByRole('button', { name: 'Keep object' }).click()
    await expect(question).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Delete object' })).toBeFocused()

    await page.getByRole('button', { name: 'Delete object' }).click()
    await page.getByRole('button', { name: 'Delete from all 2 places' }).click()
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await expect(page.getByRole('treeitem', { name: /^Air Quality Team/ })).toHaveCount(0)
  })

  for (const directUrl of [false, true]) {
    test(`shared deletion returns to the catalog root ${directUrl ? 'from a direct URL' : 'when opened from a dataset'}`, async ({ page }) => {
      await loadSample(page)
      const catalogUrl = page.url()
      const catalogContacts = page.getByRole('group', { name: 'Contact point' })
      await catalogContacts.getByRole('combobox').fill('air')
      await page.getByRole('option', { name: /Air Quality Team/ }).click()
      await page.getByRole('treeitem', { name: /^Air quality readings/ }).click()
      await page.getByRole('group', { name: /^Contact point/ }).getByRole('link', { name: 'Air Quality Team' }).click()
      await expect(page.getByRole('heading', { level: 2, name: 'Air Quality Team' })).toBeVisible()
      if (directUrl) {
        const objectUrl = page.url()
        await page.goto('/')
        await expect(page.getByRole('heading', { level: 1, name: 'Saved catalogs' })).toBeVisible()
        await page.goto(objectUrl)
        await expect(page.getByRole('heading', { level: 2, name: 'Air Quality Team' })).toBeVisible()
      }
      await page.getByRole('button', { name: 'Delete object' }).click()
      await page.getByRole('button', { name: 'Delete from all 2 places' }).click()
      await expect(page).toHaveURL(catalogUrl)
      await expect(page.getByRole('heading', {
        level: 2,
        name: 'Example Agency Catalog',
        exact: true,
      })).toBeFocused()
      await expect(page.getByRole('group', { name: /^Contact point/ }).getByRole('link', { name: 'Air Quality Team' })).toHaveCount(0)
      await expectCatalogSaved(page)
    })
  }
})

test.describe('Remove link', () => {
  test('persists a removed link and reattaches the contact with its original data', async ({ page }) => {
    await loadSample(page)
    await page.getByRole('treeitem', { name: /Air quality readings/ }).click()
    const contacts = page.getByRole('group', { name: /^Contact point/ })
    const contactLink = contacts.getByRole('link', { name: 'Air Quality Team', exact: true })
    const originalContactPath = await contactLink.getAttribute('href')
    await contactLink.click()
    await expect(page.getByRole('form', { name: 'Edit Air Quality Team' })).toBeVisible()
    const originalValues = await page.getByRole('form', { name: 'Edit Air Quality Team' }).locator('input, textarea, select')
      .evaluateAll((inputs) => inputs.map((input) => ({ id: input.id, value: (input as HTMLInputElement).value })))
    await page.getByRole('treeitem', { name: /Air quality readings/ }).click()

    await contacts.getByRole('button', { name: /^Remove Air Quality Team/ }).click()
    await expect(contacts.getByRole('heading', { name: 'Remove this object from the field?' })).toBeFocused()
    await expect(contacts.getByRole('link', { name: 'Air Quality Team' })).toBeVisible()
    await contacts.getByRole('button', { name: 'Keep in field', exact: true }).click()
    await expect(contacts.getByRole('button', { name: /^Remove Air Quality Team/ })).toBeFocused()
    await contacts.getByRole('button', { name: /^Remove Air Quality Team/ }).click()
    await contacts.getByRole('button', { name: 'Remove from field', exact: true }).click()
    await expectCatalogSaved(page)
    await page.reload()

    await expect(contacts.getByRole('link', { name: 'Air Quality Team' })).toHaveCount(0)
    await expect(contacts.getByRole('button', { name: /^Create new Contact/ })).toBeVisible()
    await contacts.getByRole('combobox').fill('Air Quality Team')
    await page.getByRole('option', { name: /Air Quality Team/ }).click()
    await expect(contactLink).toHaveAttribute('href', originalContactPath!)
    await contactLink.click()
    await expect(page.getByRole('form', { name: 'Edit Air Quality Team' })).toBeVisible()
    const restoredValues = await page.getByRole('form', { name: 'Edit Air Quality Team' }).locator('input, textarea, select')
      .evaluateAll((inputs) => inputs.map((input) => ({ id: input.id, value: (input as HTMLInputElement).value })))
    expect(restoredValues).toEqual(originalValues)
    await expectCatalogSaved(page)
    await page.reload()
    await expect(page.getByRole('heading', { level: 2, name: 'Air Quality Team', exact: true })).toBeVisible()
  })

  for (const position of ['first', 'middle', 'last'] as const) {
    test(`removing the ${position} link preserves order and focuses a remaining row`, async ({ page }) => {
      await page.goto('/import')
      const labels = ['First distribution', 'Middle distribution', 'Last distribution']
      await page.getByLabel('Paste JSON').fill(JSON.stringify({ '@type': 'Catalog', title: 'Ordered catalog', dataset: [
        { '@type': 'Dataset', title: 'Ordered dataset', distribution: labels.map((title) => ({ '@type': 'Distribution', title })) },
      ] }))
      await page.getByRole('button', { name: 'Load pasted JSON' }).click()
      await page.getByRole('treeitem', { name: /^Ordered dataset Dataset/ }).click()
      const distributions = page.getByRole('group', { name: /^Distribution( \*)?$/ })
      const index = { first: 0, middle: 1, last: 2 }[position]
      const removedLabel = labels[index]
      const remainingLabels = labels.filter((_, i) => i !== index)
      const focusLabel = remainingLabels[Math.min(index, remainingLabels.length - 1)]
      await distributions.getByRole('button', { name: `Remove ${removedLabel} from Distribution`, exact: true }).click()
      await expect(distributions.getByRole('link')).toHaveText(labels)
      await distributions.getByRole('button', { name: 'Remove from field', exact: true }).click()
      await expect(distributions.getByRole('link')).toHaveText(remainingLabels)
      await expect(distributions.getByRole('button', { name: `Remove ${focusLabel} from Distribution`, exact: true })).toBeFocused()
      await expectCatalogSaved(page)
      await page.reload()
      await expect(distributions.getByRole('link')).toHaveText(remainingLabels)
    })
  }

  test('dataset removal confirmation buttons have equal heights on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await loadSample(page)
    const datasets = page.getByRole('group', { name: /^Dataset( \*)?$/ })
    await datasets.getByRole('button', { name: 'Remove Air quality readings from Dataset', exact: true }).click()
    const buttons = datasets.locator('.confirmation-actions').getByRole('button')
    await expect(buttons).toHaveText(['Keep in field', 'Remove from field'])
    await expect(datasets.getByRole('heading', { name: 'Remove this object from the field?' })).toBeFocused()
    await expect(datasets.getByText(/This removes Air quality readings from the Dataset field/)).toBeVisible()
    const heights = await buttons.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height))
    expect(Math.abs(heights[0] - heights[1])).toBeLessThanOrEqual(1)
  })

  test('confirms removing a shared contact and preserves its other reference', async ({ page }) => {
    await loadSample(page)
    const catalogContacts = page.getByRole('group', { name: 'Contact point' })
    await catalogContacts.getByRole('combobox').fill('air')
    await page.getByRole('option', { name: /Air Quality Team/ }).click()
    await catalogContacts.getByRole('button', { name: /^Remove Air Quality Team/ }).click()
    await expect(catalogContacts.getByRole('heading', { name: 'Remove this object from the field?' })).toBeFocused()
    await expect(catalogContacts.getByRole('link', { name: 'Air Quality Team' })).toBeVisible()
    await expect(catalogContacts.getByText(/does not delete the object or its nested data/)).toBeVisible()
    await catalogContacts.getByRole('button', { name: 'Remove from field', exact: true }).click()
    await expect(catalogContacts.getByRole('link', { name: 'Air Quality Team' })).toHaveCount(0)
    await page.getByRole('treeitem', { name: /^Air quality readings/ }).click()
    await expect(page.getByRole('group', { name: /^Contact point/ }).getByRole('link', { name: 'Air Quality Team' })).toBeVisible()
    await expectCatalogSaved(page)
  })

  test('keeps a detached period saved after confirmed removal”', async ({ page }, testInfo) => {
    await page.goto('/import')
    await page.getByLabel('Paste JSON').fill(JSON.stringify({ '@type': 'Catalog', title: 'Periods', dataset: [
      { '@type': 'Dataset', title: 'D', temporal: [{ '@type': 'PeriodOfTime', startDate: '2024-01-01' }] },
    ] }))
    await page.getByRole('button', { name: 'Load pasted JSON' }).click()
    await page.getByRole('treeitem', { name: /^D Dataset/ }).click()
    const distributions = page.getByRole('group', { name: /^Temporal/ }).first()
    const remove = distributions.getByRole('button', { name: /^Remove/ })
    await remove.click()
    await expect(distributions.getByRole('heading', { name: 'Remove this object from the field?' })).toBeFocused()
    await expect(distributions.locator('.usa-alert--warning').getByRole('button')).toHaveText(['Keep in field', 'Remove from field'])
    await page.keyboard.press('Tab')
    await expect(distributions.getByRole('button', { name: 'Keep in field', exact: true })).toBeFocused()
    await expect(distributions.getByRole('link')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await checkConfirmationLayout(page, (name) => testInfo.outputPath(name))
    const AxeBuilder = (await import('@axe-core/playwright')).default
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([])
    await distributions.getByRole('button', { name: 'Keep in field' }).click()
    await expect(remove).toBeFocused()
    await remove.click()
    await distributions.getByRole('button', { name: 'Remove from field', exact: true }).click()
    await expect(distributions.getByRole('link')).toHaveCount(0)
    await expectCatalogSaved(page)
    await page.reload()
    await expect(distributions.getByRole('link')).toHaveCount(0)
    // Removal keeps the real persisted object, not just an in-memory record for Undo.
    const periods = await page.evaluate(() => new Promise<unknown[]>((resolve, reject) => {
      const request = indexedDB.open('datagov-inventory-editor')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        const records = database.transaction('metadataObjects').objectStore('metadataObjects').getAll()
        records.onerror = () => { database.close(); reject(records.error) }
        records.onsuccess = () => { database.close(); resolve(records.result.filter((o) => o.dcatClass === 'PeriodOfTime')) }
      }
    }))
    expect(periods).toHaveLength(1)
    expect(periods[0]).toMatchObject({ properties: { startDate: '2024-01-01' } })
  })

  test('remove buttons have aria labels', async ({ page }) => {
    await loadSample(page)
    await page.getByRole('treeitem', { name: /Air quality readings/ }).click()

    const removeButtons = page.getByRole('button', { name: /Remove/ })
    await expect(removeButtons.first()).toHaveAttribute('aria-label')
  })

})
