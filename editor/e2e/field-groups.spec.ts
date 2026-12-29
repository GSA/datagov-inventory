import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

const GROUPED = 'Grouped dataset'
const OTHER = 'Other dataset'
const contact = { '@type': 'Kind', fn: 'Data team', hasEmail: 'mailto:team@example.gov' }

async function openDataset(page: Page, more: Record<string, unknown> = {}, title = GROUPED) {
  await page.goto('/import')
  await page.getByLabel('Paste JSON').fill(
    JSON.stringify({
      '@type': 'Catalog',
      title: 'Groups',
      dataset: [
        { '@type': 'Dataset', title: GROUPED, description: 'D', identifier: 'id-1', contactPoint: contact, ...more },
        { '@type': 'Dataset', title: OTHER, description: 'D', identifier: 'id-2' },
      ],
    }),
  )
  await page.getByRole('button', { name: 'Load pasted JSON' }).click()
  await page.getByRole('treeitem', { name: `${title} Dataset` }).click()
  return page.getByRole('form', { name: `Edit ${title}` })
}

const group = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name} · \\d+$`) })

test('folds a long form’s empty optional fields into groups, with the required fields in view', async ({ page }) => {
  const form = await openDataset(page)
  await expect(form.getByRole('textbox', { name: /^Title/ })).toBeVisible()
  await expect(form.getByRole('textbox', { name: /^Identifier/ })).toBeVisible()
  for (const name of ['About', 'Dates and versions', 'Place and time covered', 'Access and rights', 'Related resources']) {
    await expect(group(page, name)).toHaveAttribute('aria-expanded', 'false')
  }
  await expect(form.getByRole('textbox', { name: /^Issued/ })).toBeHidden()
  await expectNoAxeViolations(page)
})

test('opens and closes a group by keyboard, with its fields under it', async ({ page }) => {
  const form = await openDataset(page)
  const dates = group(page, 'Dates and versions')
  await dates.focus()
  await page.keyboard.press('Enter')
  await expect(dates).toHaveAttribute('aria-expanded', 'true')
  await expect(form.getByRole('textbox', { name: /^Issued/ })).toBeVisible()
  await expectNoAxeViolations(page)
  await page.keyboard.press('Space')
  await expect(dates).toHaveAttribute('aria-expanded', 'false')
})

test('opens a group that holds a value', async ({ page }) => {
  const form = await openDataset(page, { issued: '2026-01-01' })
  await expect(group(page, 'Dates and versions')).toHaveAttribute('aria-expanded', 'true')
  await expect(form.getByRole('textbox', { name: /^Issued/ })).toHaveValue('2026-01-01')
  await expect(group(page, 'Access and rights')).toHaveAttribute('aria-expanded', 'false')
})

test('opens a folded group when a check finds an error in it', async ({ page }) => {
  const form = await openDataset(page, { image: 'not a link' })
  const about = group(page, 'About')
  await about.click()
  await expect(about).toHaveAttribute('aria-expanded', 'false')

  await expect(form.getByRole('button', { name: `Validate ${GROUPED}`, exact: true })).toHaveCount(0)
  await expect(about).toHaveAttribute('aria-expanded', 'true')
  await expect(form.getByRole('textbox', { name: /^Image/ })).toBeVisible()
  await expect(form.locator('#field-image').locator('xpath=..').locator('.usa-error-message')).toBeVisible()
})

test('starts each object with its own groups', async ({ page }) => {
  await openDataset(page)
  await group(page, 'Dates and versions').click()
  await page.getByRole('treeitem', { name: `${OTHER} Dataset` }).click()
  await expect(group(page, 'Dates and versions')).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('treeitem', { name: `${GROUPED} Dataset` }).click()
  await expect(group(page, 'Dates and versions')).toHaveAttribute('aria-expanded', 'false')
})

test('puts the headings of fields in a group a level under the group’s', async ({ page }) => {
  const form = await openDataset(page, { language: ['en'] })
  await expect(form.getByRole('heading', { level: 4, name: /^About · / })).toBeVisible()
  await expect(form.getByRole('heading', { level: 5, name: 'Language' })).toBeVisible()
})

test('leaves a short form ungrouped', async ({ page }) => {
  const form = await openDataset(page)
  await form.getByRole('link', { name: 'Data team' }).click()
  const contactForm = page.getByRole('form', { name: 'Edit Data team' })
  await expect(contactForm.getByRole('textbox', { name: /^Email/ })).toBeVisible()
  await expect(contactForm.getByRole('button', { name: / · \d+$/ })).toHaveCount(0)
})
