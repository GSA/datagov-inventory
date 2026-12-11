import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

const LONG = 'Long dataset'
const SHORT = 'Short dataset'
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

function catalog({ keyword = range(42).map((i) => `keyword ${i}`), ...more }: Record<string, unknown> = {}) {
  return {
    '@type': 'Catalog',
    title: 'Folding',
    dataset: [
      {
        '@type': 'Dataset',
        title: LONG,
        keyword,
        distribution: range(12).map((i) => ({ '@type': 'Distribution', title: `File ${i}` })),
        ...Object.fromEntries(range(11).map((i) => [`extra${i}`, { kept: i }])),
        ...more,
      },
      { '@type': 'Dataset', title: SHORT, keyword: ['air', 'water'] },
    ],
  }
}

async function openDataset(page: Page, title = LONG, json = catalog()) {
  await page.goto('/import')
  await page.getByLabel('Paste JSON').fill(JSON.stringify(json))
  await page.getByRole('button', { name: 'Load pasted JSON' }).click()
  await page.getByRole('treeitem', { name: `${title} Dataset` }).click()
  return page.getByRole('form', { name: `Edit ${title}` })
}

test('folds a long list of values under a toggle with its count, and opens it by keyboard', async ({ page }) => {
  const form = await openDataset(page)
  const keywords = form.getByRole('button', { name: 'Keyword · 42' })
  await expect(keywords).toHaveAttribute('aria-expanded', 'false')
  await expect(form.getByRole('textbox', { name: 'Keyword 1', exact: true })).toBeHidden()
  // The help and the way to add stay in view.
  await expect(form.getByText('List of keywords or tags describing the dataset')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Add keyword' })).toBeVisible()
  await expectNoAxeViolations(page)

  await keywords.focus()
  await page.keyboard.press('Enter')
  await expect(keywords).toHaveAttribute('aria-expanded', 'true')
  await expect(form.getByRole('textbox', { name: 'Keyword 42' })).toBeVisible()
  await expectNoAxeViolations(page)
  await page.keyboard.press('Space')
  await expect(keywords).toHaveAttribute('aria-expanded', 'false')
})

test('folds long Other properties', async ({ page }) => {
  const form = await openDataset(page)
  const other = form.getByRole('button', { name: 'Other properties · 11' })
  await expect(other).toHaveAttribute('aria-expanded', 'false')
  await expect(form.getByText('extra1', { exact: true })).toBeHidden()
  await other.click()
  await expect(form.getByText('extra1', { exact: true })).toBeVisible()
})

test('leaves short lists as they are', async ({ page }) => {
  const form = await openDataset(page, SHORT)
  const keywords = form.getByRole('region', { name: 'Keyword' })
  await expect(keywords.getByRole('heading', { name: 'Keyword', exact: true })).toBeVisible()
  await expect(keywords.locator('[aria-expanded]')).toHaveCount(0)
  await expect(keywords.getByRole('textbox')).toHaveCount(2)
})

test('opens a folded list to add to it', async ({ page }) => {
  const form = await openDataset(page)
  await form.getByRole('button', { name: 'Add keyword' }).click()
  await expect(form.getByRole('button', { name: /^Keyword · / })).toHaveAttribute('aria-expanded', 'true')
  await expect(form.getByRole('textbox', { name: 'Keyword 43' })).toBeVisible()
})

test('opens a list with an error when the form loads or is checked', async ({ page }) => {
  const form = await openDataset(page, LONG, catalog({ keyword: [...range(41).map((i) => `keyword ${i}`), ''] }))
  const keywords = form.getByRole('button', { name: 'Keyword · 42' })
  const error = form.getByRole('region', { name: 'Keyword' }).locator('.usa-error-message')
  await expect(keywords).toHaveAttribute('aria-expanded', 'false')

  await form.getByRole('button', { name: `Validate ${LONG}` }).click()
  await expect(keywords).toHaveAttribute('aria-expanded', 'true')
  await expect(error).toBeVisible()

  // Folded again, the error stays in view, and the next check opens the list.
  await keywords.click()
  await expect(error).toBeVisible()
  await form.getByRole('button', { name: `Validate ${LONG}` }).click()
  await expect(keywords).toHaveAttribute('aria-expanded', 'true')

  // Opened again later, the form loads with the list open.
  await page.getByRole('treeitem', { name: `${SHORT} Dataset` }).click()
  await page.getByRole('treeitem', { name: `${LONG} Dataset` }).click()
  await expect(page.getByRole('button', { name: 'Keyword · 42' })).toHaveAttribute('aria-expanded', 'true')
  await expectNoAxeViolations(page)
})

test('starts each object with its own folds', async ({ page }) => {
  const form = await openDataset(page)
  await form.getByRole('button', { name: 'Keyword · 42' }).click()
  await page.getByRole('treeitem', { name: `${SHORT} Dataset` }).click()
  await page.getByRole('treeitem', { name: `${LONG} Dataset` }).click()
  await expect(page.getByRole('button', { name: 'Keyword · 42' })).toHaveAttribute('aria-expanded', 'false')
})
