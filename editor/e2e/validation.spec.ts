import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations, openGroup } from './fixtures'

const DATASET = 'Air quality readings'

async function openDataset(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await page.getByRole('treeitem', { name: `${DATASET} Dataset` }).click()
  return page.getByRole('form', { name: `Edit ${DATASET}` })
}

async function enterInvalidIssuedDate(page: Page) {
  const form = await openDataset(page)
  const issued = form.getByRole('textbox', { name: /^Issued/ })
  await issued.fill('not a date')
  await issued.blur()
  return form
}

test.describe('Validation', () => {
  test('validates an object and shows inline field errors', async ({ page }) => {
    const form = await enterInvalidIssuedDate(page)

    await expect(form.getByRole('button', { name: `Validate ${DATASET}`, exact: true })).toHaveCount(0)

    await expect(form.getByRole('alert').filter({ hasText: 'Fix this error' })).toContainText(
      'Issued: "not a date" is not in an accepted form',
    )
    await expect(form.locator('.usa-error-message')).toHaveText('"not a date" is not in an accepted form')
    await expect(form.locator('.validation-badge--invalid')).toContainText(/error/i)
  })

  test('marks validation as stale after an edit', async ({ page }) => {
    const form = await openDataset(page)
    // Opening an existing object automatically triggers a schema check.
    const status = form.getByRole('status', { name: /^Schema check status:/ })
    await expect(status).toHaveAccessibleName('Schema check status: No schema errors')
    await expect(status).toBeVisible()

    await expect(form.getByRole('button', { name: `Validate ${DATASET}`, exact: true })).toHaveCount(0)
    await expect(form.locator('.validation-badge--valid')).toHaveText('✓No schema errors')

    const title = form.getByRole('textbox', { name: /^Title/ })
    await title.fill('Updated Title')
    await title.blur()

    await expect(page.locator('.validation-badge--stale')).toHaveText('⚠Schema check pending')
  })

  test('announces validation errors to screen readers', async ({ page }) => {
    const form = await enterInvalidIssuedDate(page)

    await expect(form.getByRole('button', { name: `Validate ${DATASET}`, exact: true })).toHaveCount(0)

    const alert = form.getByRole('alert').filter({ hasText: 'Fix this error' })
    await expect(alert).toHaveAttribute('aria-live', 'polite')
    await expect(alert).toContainText('Issued')
  })

  test('does not rely on color alone for errors', async ({ page }) => {
    const form = await enterInvalidIssuedDate(page)

    await expect(form.getByRole('button', { name: `Validate ${DATASET}`, exact: true })).toHaveCount(0)

    const badge = form.locator('.validation-badge--invalid')
    await expect(badge.locator('.validation-badge__icon')).toHaveText('✕')
    await expect(badge).toContainText(/\d+ schema errors?/)
  })

})

test('marks an empty required link field in the field itself', async ({ page }) => {
  const form = await openDataset(page)
  // An empty required link field.
  const contacts = form.getByRole('group', { name: /^Contact point/ })
  await contacts.getByRole('button', { name: /^Remove Air Quality Team/ }).click()
  await contacts.getByRole('button', { name: 'Remove from field', exact: true }).click()
  await expect(form.getByRole('button', { name: `Validate ${DATASET}`, exact: true })).toHaveCount(0)
  await expect(contacts.locator('.usa-error-message')).toHaveText('Contact point is required')
  await expect(contacts.getByText('This required field has no values')).toHaveCount(0)
})

test('a cleared bad URL is no longer an error after automatic validation', async ({ page }) => {
  const form = await openDataset(page)
  await openGroup(page, 'About')
  await form.getByRole('button', { name: 'Create new Document in Page' }).click()
  const documentForm = page.getByRole('form', { name: /^Edit/ })
  const title = documentForm.getByRole('textbox', { name: /^Title/ })
  await title.fill('User guide')
  await title.blur()
  await openGroup(page, 'Distributions and services')
  const accessUrl = documentForm.getByRole('textbox', { name: /^Access URL/ })
  await accessUrl.fill('not a url')
  await accessUrl.blur()
  await expect(documentForm.locator('.usa-error-message')).toContainText('is not in an accepted form')

  await accessUrl.fill('')
  await accessUrl.blur()
  await expect(documentForm.locator('.validation-badge--valid')).toBeVisible()
  await expect(documentForm.locator('.usa-error-message')).toHaveCount(0)
})

test('automatic validation reports a cleared title or organization name as required', async ({ page }) => {
  const form = await openDataset(page)
  const title = form.getByRole('textbox', { name: /^Title/ })
  await title.fill('')
  await title.blur()
  await expect(page.getByRole('form').locator('.usa-error-message')).toHaveText('Title is required')

  await page.getByRole('treeitem', { name: /^Example Agency Publisher · Organization/ }).click()
  const name = page.getByRole('form').getByRole('textbox', { name: /^Name/ })
  await name.fill('')
  await name.blur()
  await expect(page.getByRole('form').locator('.usa-error-message')).toHaveText('Name is required')
})

test.describe('Missing required fields', () => {
  test('lists a required field left empty, with a link to its object', async ({ page }) => {
    const form = await openDataset(page)
    const description = form.getByRole('textbox', { name: /^Description/ })
    await description.fill('')
    await description.blur()

    await page.getByRole('button', { name: 'Show missing required fields' }).click()

    const results = page.getByRole('region', { name: 'Fill in this required field' })
    await expect(results).toContainText(`${DATASET}: Description`)
    await expect(page.getByRole('status').filter({ hasText: 'required field is missing' })).toHaveText('1 required field is missing.')
    await expectNoAxeViolations(page, '#required-fields')

    await page.getByRole('treeitem', { name: 'Example Agency Catalog', exact: true }).click()
    await results.getByRole('button', { name: DATASET }).click()
    await expect(page.getByRole('form', { name: `Edit ${DATASET}` })).toBeVisible()
  })

  test('says when no required field is missing', async ({ page }) => {
    await openDataset(page)

    await page.getByRole('button', { name: 'Show missing required fields' }).click()

    await expect(page.getByRole('region', { name: 'No required fields missing' })).toBeVisible()
  })

  test('hides the list again', async ({ page }) => {
    await openDataset(page)

    await page.getByRole('button', { name: 'Show missing required fields' }).click()
    await expect(page.getByRole('region', { name: 'No required fields missing' })).toBeVisible()
    const hide = page.getByRole('button', { name: 'Hide missing required fields' })
    await hide.click()

    await expect(page.getByRole('region', { name: 'No required fields missing' })).toBeHidden()
    await expect(page.getByRole('button', { name: 'Show missing required fields' })).toHaveAttribute('aria-expanded', 'false')
  })

  test('says when the catalog has changed since the check', async ({ page }) => {
    const form = await openDataset(page)
    await page.getByRole('button', { name: 'Show missing required fields' }).click()
    await expect(page.getByRole('region', { name: 'No required fields missing' })).toBeVisible()

    const title = form.getByRole('textbox', { name: /^Title/ })
    await title.fill('Updated title')
    await title.blur()

    await expect(page.getByRole('region', { name: 'The catalog has changed since this check' })).toBeVisible()
  })

  test('does not show the full error list', async ({ page }) => {
    await enterInvalidIssuedDate(page)

    await page.getByRole('button', { name: 'Show missing required fields' }).click()

    await expect(page.getByRole('region', { name: 'No required fields missing' })).toBeVisible()
    await expect(page.getByRole('region', { name: /in the catalog$/ })).toHaveCount(0)
  })
})

test('113: removes Validate catalog and preserves remaining checks', async ({ page }) => {
  await openDataset(page)

  await expect(
    page.getByRole('button', { name: 'Validate catalog', exact: true })
  ).toHaveCount(0)

  await expect(
    page.getByRole('button', { name: 'Check with Data.gov' })
  ).toBeVisible()

  await expect(
    page.getByRole('button', { name: 'Show missing required fields' })
  ).toBeVisible()

  await expect(
    page.getByRole('form', { name: `Edit ${DATASET}` })
      .locator('.validation-badge--valid')
  ).toBeVisible()
})
