import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { test, expect, expectCatalogSaved } from './fixtures'

const tree = (page: Page) => page.getByRole('tree', { name: 'Catalog' })
const views = (page: Page) => page.getByRole('list', { name: 'View catalog contents' })

async function loadSample(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
}

test('shows both views under the Catalog contents heading, with the tree first', async ({ page }) => {
  await loadSample(page)
  const nav = page.getByRole('navigation', { name: 'Catalog contents' })
  await expect(nav.getByRole('button', { name: 'By catalog structure' })).toHaveAttribute('aria-pressed', 'true')
  await expect(nav.getByRole('button', { name: 'By type' })).toHaveAttribute('aria-pressed', 'false')
  await expect(tree(page)).toBeVisible()
})

test('puts the views between the heading and the filter', async ({ page }) => {
  await loadSample(page)
  const heading = await page.getByRole('heading', { name: 'Catalog contents' }).boundingBox()
  const switcher = await views(page).boundingBox()
  const filter = await page.getByLabel('Filter by title or name').boundingBox()
  expect(heading!.y).toBeLessThan(switcher!.y)
  expect(switcher!.y + switcher!.height).toBeLessThanOrEqual(filter!.y)
})

test('switches views and back to the tree', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await expect(page.getByRole('button', { name: 'By type' })).toHaveAttribute('aria-pressed', 'true')
  await expect(tree(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'By catalog structure' }).click()
  await expect(tree(page)).toBeVisible()
})

for (const width of [320, 375, 1440]) {
  test(`keeps the view switch usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await loadSample(page)
    await expect(views(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])
  })
}

const createNew = (page: Page) =>
  page.getByRole('navigation', { name: 'Catalog contents' }).getByRole('button', { name: 'Create new', exact: true }).click()

const group = (page: Page, name: RegExp) => page.getByRole('button', { name })

test('lists every object once, grouped by type, with a shared object marked', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await expect(group(page, /^Catalog \(1\)/)).toBeVisible()
  await expect(group(page, /^Dataset \(1\)/)).toBeVisible()
  await expect(group(page, /^Distribution \(/)).toBeVisible()
  await group(page, /^Organization \(1\)/).click()
  await expect(page.getByRole('link', { name: /^Example Agency Shared/ })).toHaveCount(1)
  await expect(page.getByRole('link', { name: /^Example Agency Shared/ })).toContainText('Shared · 2 places')
})

test('opens the open object\'s group, and marks the object as the current page', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('treeitem', { name: /Air quality readings/ }).click()
  await page.getByRole('button', { name: 'By type' }).click()
  await expect(group(page, /^Dataset \(1\)/)).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: 'Air quality readings' })).toHaveAttribute('aria-current', 'page')
  await expect(group(page, /^Organization \(1\)/)).toHaveAttribute('aria-expanded', 'false')
})

test('lists an object that no field links to', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('treeitem', { name: /Air quality readings/ }).click()
  const contacts = page.getByRole('group', { name: /^Contact point/ })
  await contacts.getByRole('button', { name: /^Remove Air Quality Team/ }).click()
  await contacts.getByRole('button', { name: 'Remove from field', exact: true }).click()
  await expect(contacts.getByRole('link', { name: 'Air Quality Team' })).toHaveCount(0)

  await page.getByRole('button', { name: 'By type' }).click()
  await group(page, /^Contact \(1\)/).click()
  await expect(page.getByRole('link', { name: /Air Quality Team/ })).toContainText('Not linked yet')
})

test('opens an object from the list', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await group(page, /^Distribution \(/).click()
  await page.getByRole('link', { name: /Readings as CSV/ }).click()
  await expect(page).toHaveURL(/\/editor\/[\w-]{22}\/distribution\/[\w-]{22}$/)
  await expect(page.getByRole('link', { name: /Readings as CSV/ })).toHaveAttribute('aria-current', 'page')
})

test('filters by title or name', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await page.getByLabel('Filter by title or name').fill('readings')
  await expect(page.getByRole('status').filter({ hasText: /match/ })).toHaveText(/\d+ objects? match/)
  await expect(page.getByRole('link', { name: /Readings as CSV/ })).toBeVisible()
  await expect(group(page, /^Organization/)).toHaveCount(0)
  await page.getByLabel('Filter by title or name').fill('zzzz')
  await expect(page.getByText('No objects match. Try part of a title or name.')).toBeVisible()
})

test('opens a group and an object by keyboard, and has no axe violations', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await group(page, /^Organization \(1\)/).focus()
  await page.keyboard.press('Enter')
  await expect(group(page, /^Organization \(1\)/)).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: /^Example Agency Shared/ })).toBeFocused()
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])
})

test('creates an object with no parent from the By type view', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await page.getByLabel('Object type').selectOption({ label: 'Contact' })
  await createNew(page)
  await expect(page).toHaveURL(/\/editor\/[\w-]{22}\/kind\/[\w-]{22}$/)
  await expect(page.getByText('Not linked to any field yet.')).toBeVisible()
  await expect(group(page, /^Contact \(2\)/)).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: /Untitled Contact Not linked yet/ })).toHaveAttribute('aria-current', 'page')
})

test('keeps a created object after a reload', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await page.getByLabel('Object type').selectOption({ label: 'Organization' })
  await createNew(page)
  await expectCatalogSaved(page)
  await page.reload()
  await page.getByRole('button', { name: 'By type' }).click()
  await expect(group(page, /^Organization \(2\)/)).toBeVisible()
})

test('links an object created on its own to a field afterwards', async ({ page }) => {
  await loadSample(page)
  await page.getByRole('button', { name: 'By type' }).click()
  await page.getByLabel('Object type').selectOption({ label: 'Contact' })
  await createNew(page)
  await page.getByRole('textbox', { name: /^Full name/ }).fill('Prepared Contact')
  await page.getByRole('textbox', { name: /^Full name/ }).blur()
  await expectCatalogSaved(page)

  await page.getByRole('button', { name: 'By catalog structure' }).click()
  await page.getByRole('treeitem', { name: /Air quality readings/ }).click()
  await page.getByRole('combobox', { name: /Add an existing Contact/ }).fill('Prepared')
  await page.getByRole('option', { name: /Prepared Contact/ }).click()
  await page.getByRole('button', { name: 'By type' }).click()
  await expect(page.getByRole('link', { name: /^Prepared Contact/ })).not.toContainText('Not linked yet')
})
