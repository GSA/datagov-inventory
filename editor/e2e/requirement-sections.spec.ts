import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

const DATASET = 'Sectioned dataset'
const contact = { '@type': 'Kind', fn: 'Data team', hasEmail: 'mailto:team@example.gov' }
const checksum = { '@type': 'Checksum', algorithm: { '@type': 'Concept', prefLabel: 'SHA-256' }, checksumValue: 'abc123' }

async function importCatalog(page: Page, more: Record<string, unknown> = {}) {
  await page.goto('/import')
  await page.getByLabel('Paste JSON').fill(
    JSON.stringify({
      '@type': 'Catalog',
      title: 'Sections',
      dataset: [
        {
          '@type': 'Dataset',
          title: DATASET,
          description: 'D',
          identifier: 'id-1',
          contactPoint: contact,
          distribution: [{ '@type': 'Distribution', title: 'The file', checksum }],
          ...more,
        },
      ],
    }),
  )
  await page.getByRole('button', { name: 'Load pasted JSON' }).click()
}

async function openDataset(page: Page) {
  await importCatalog(page)
  await page.getByRole('treeitem', { name: `${DATASET} Dataset` }).click()
  return page.getByRole('form', { name: `Edit ${DATASET}` })
}

const section = (form: ReturnType<Page['getByRole']>, name: string) => form.getByRole('region', { name })

/** The names of a section's fields, in order: a text field's label or a list field's heading, without its star or count. */
async function fieldNames(region: ReturnType<typeof section>) {
  await expect(region).toBeVisible()
  const texts = await region.locator('label.usa-label, h4').allTextContents()
  return texts
    .filter((text) => !text.startsWith('Add an existing'))
    .map((text) => text.replace(/\s*·.*$/, '').replace(/\s*\*$/, '').trim())
}

test('shows required, recommended and optional fields in sections, in that order', async ({ page }) => {
  const form = await openDataset(page)
  await expect(form.getByRole('heading', { level: 3 })).toHaveText(['Required fields', 'Recommended fields', 'Optional fields'])
  await expect(form.getByText('DCAT-US 3.0 requires these.')).toBeVisible()
  await expect(form.getByText('DCAT-US 3.0 recommends these.')).toBeVisible()
  await expect(form.getByText('DCAT-US 3.0 leaves these up to you.')).toBeVisible()
})

test('lists the required fields with the title and description first, then alphabetically', async ({ page }) => {
  const form = await openDataset(page)
  expect(await fieldNames(section(form, 'Required fields'))).toEqual(['Title', 'Description', 'Contact point', 'Identifier'])
})

test('lists the recommended fields alphabetically', async ({ page }) => {
  const form = await openDataset(page)
  const labels = await fieldNames(section(form, 'Recommended fields'))
  expect(labels.length).toBeGreaterThan(5)
  expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })))
})

test('lists a catalog’s recommended fields in the DCAT-US 3 order', async ({ page }) => {
  await importCatalog(page)
  const form = page.getByRole('form', { name: 'Edit Sections' })
  expect(await fieldNames(section(form, 'Required fields'))).toEqual(['Dataset'])
  expect(await fieldNames(section(form, 'Recommended fields'))).toEqual([
    'Conforms to',
    'Homepage',
    'Issued',
    'Language',
    'Modified',
    'Rights',
    'Spatial',
    'Theme taxonomy',
  ])
  expect((await fieldNames(section(form, 'Optional fields'))).slice(0, 2)).toEqual(['Title', 'Description'])
})

test('keeps recommended fields open and folds only the optional groups', async ({ page }) => {
  const form = await openDataset(page)
  await expect(section(form, 'Recommended fields').getByRole('button', { name: / · \d+$/ })).toHaveCount(0)
  await expect(section(form, 'Recommended fields').getByRole('region', { name: 'Keyword' })).toBeVisible()
  const about = section(form, 'Optional fields').getByRole('button', { name: /^About · \d+$/ })
  await expect(about).toHaveAttribute('aria-expanded', 'false')
})

test('shows no section headings on a form with one section', async ({ page }) => {
  const form = await openDataset(page)
  await form.getByRole('link', { name: 'The file' }).click()
  await page.getByRole('form', { name: 'Edit The file' }).getByRole('link', { name: /SHA-256|abc123|Checksum/ }).first().click()
  const checksumForm = page.getByRole('form').first()
  await expect(checksumForm.getByRole('textbox', { name: /^Checksum value/ })).toHaveValue('abc123')
  await expect(checksumForm.getByRole('heading', { level: 3 })).toHaveCount(0)
})

test('has no axe violations with the sections shown', async ({ page }) => {
  await openDataset(page)
  await expectNoAxeViolations(page)
})
