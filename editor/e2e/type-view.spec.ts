import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { test, expect } from './fixtures'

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
