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

  await expect(form.getByRole('button', { name: `Validate ${LONG}`, exact: true })).toHaveCount(0)
  await expect(keywords).toHaveAttribute('aria-expanded', 'true')
  await expect(error).toBeVisible()

  // Folded again, the error stays in view.
  // Editing another field triggers a schema recheck and opens the list.
  await keywords.click()
  await expect(error).toBeVisible()

  const title = form.getByRole('textbox', { name: /^Title/ })
  await title.fill(`${LONG} updated`)
  await title.blur()

  await expect(keywords).toHaveAttribute('aria-expanded', 'true')
  await expect(error).toBeVisible()

  await title.fill(LONG)
  await title.blur()
  await expect(form.locator('.validation-badge--invalid')).toBeVisible()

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

const field = (page: Page, name: string) => page.getByRole('group', { name: new RegExp(`^${name}( \\*)?$`) })

test('folds a long list of linked objects, and keeps the picker and Create new in view', async ({ page }) => {
  await openDataset(page)
  const distributions = field(page, 'Distribution')
  const toggle = distributions.getByRole('button', { name: 'Distribution · 12' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(distributions.getByRole('link', { name: 'File 1', exact: true })).toBeHidden()
  await expect(distributions.getByRole('button', { name: /^Create new Distribution/ })).toBeVisible()

  await toggle.focus()
  await page.keyboard.press('Enter')
  await expect(distributions.getByRole('link', { name: 'File 12' })).toBeVisible()
  await expectNoAxeViolations(page)
})

test('opens a folded list of linked objects to return focus to a row', async ({ page }) => {
  await openDataset(page)
  await field(page, 'Distribution').getByRole('button', { name: /^Create new Distribution/ }).click()
  await page.getByRole('link', { name: `Back to ${LONG}` }).click()

  const distributions = field(page, 'Distribution')
  await expect(distributions.getByRole('button', { name: 'Distribution · 13' })).toHaveAttribute('aria-expanded', 'true')
  await expect(distributions.getByRole('link', { name: 'Untitled Distribution' })).toBeFocused()
})

test('opens a folded list of linked objects to show the object just picked', async ({ page }) => {
  await openDataset(
    page,
    LONG,
    catalog({
      contributor: range(11).map((i) => ({ '@type': 'Organization', name: `Org ${i}` })),
      publisher: { '@type': 'Organization', name: 'Example Agency' },
    }),
  )
  const contributors = field(page, 'Contributor')
  await expect(contributors.getByRole('button', { name: 'Contributor · 11' })).toHaveAttribute('aria-expanded', 'false')
  await contributors.getByRole('combobox').fill('Example')
  await page.getByRole('option', { name: /^Example Agency/ }).click()

  await expect(contributors.getByRole('button', { name: 'Contributor · 12' })).toHaveAttribute('aria-expanded', 'true')
  await expect(contributors.getByRole('link', { name: 'Example Agency' })).toBeFocused()
})

test('folds the places of an object shared by many, when asked to delete it', async ({ page }) => {
  const shared = { '@type': 'Kind', fn: 'Shared team', hasEmail: 'mailto:team@example.gov' }
  await page.goto('/import')
  await page.getByLabel('Paste JSON').fill(
    JSON.stringify({
      '@type': 'Catalog',
      title: 'Shared',
      dataset: range(11).map((i) => ({ '@type': 'Dataset', title: `D${i}`, contactPoint: shared })),
    }),
  )
  await page.getByRole('button', { name: 'Load pasted JSON' }).click()
  await page.getByRole('treeitem', { name: 'D1 Dataset' }).click()
  await field(page, 'Contact point').getByRole('link', { name: 'Shared team' }).click()
  await page.getByRole('button', { name: 'Delete object' }).click()

  await expect(page.getByRole('heading', { name: 'Delete this shared object?' })).toBeFocused()
  const question = page.locator('.usa-alert').filter({ hasText: 'Delete this shared object?' })
  await expect(question).toContainText('is used in 11 places')
  const places = question.getByRole('button', { name: 'Places', exact: true })
  await expect(places).toHaveAttribute('aria-expanded', 'false')
  await places.click()
  await expect(question.locator('#delete-places').getByRole('listitem')).toHaveCount(11)
  await expectNoAxeViolations(page)
})
