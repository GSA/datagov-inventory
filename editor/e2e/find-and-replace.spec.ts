// Find and replace across the catalog: preview each match, uncheck some, confirm, and the rest change as one autosave.
import { test, expect, expectCatalogSaved, expectNoAxeViolations } from './fixtures'

const PANE = 'section[aria-labelledby="replace-heading"]'

const catalog = {
  '@type': 'Catalog',
  title: 'Find and replace catalog',
  dataset: [
    {
      '@type': 'Dataset',
      title: 'Water use',
      description: 'Water use by county.',
      keyword: ['water', 'rivers'],
      distribution: Array.from({ length: 40 }, (_, i) => ({
        '@type': 'Distribution',
        title: `File ${i + 1}`,
        downloadURL: `https://old.agency.gov/${i + 1}.csv`,
        accessURL: 'https://old.agency.gov/data',
      })),
    },
  ],
}

test('replaces a value in 40 Download URLs with the keyboard, leaves two unchecked, and saves once', async ({ page }) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { writes: number }
    counter.writes = 0
    const transaction = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, stores: string | string[], mode?: IDBTransactionMode) {
      if (mode === 'readwrite') counter.writes++
      return transaction.call(this, stores, mode)
    } as typeof IDBDatabase.prototype.transaction
  })
  const writes = () => page.evaluate(() => (window as unknown as { writes: number }).writes)

  await page.goto('/import')
  await page.getByLabel('Choose a DCAT-US 3.0 JSON file').setInputFiles({
    name: 'find-and-replace.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(catalog)),
  })
  await expect(page.getByRole('tree', { name: 'Catalog' })).toBeVisible()

  await page.getByRole('button', { name: 'Find and replace' }).press('Enter')
  const pane = page.getByRole('region', { name: 'Find and replace' })
  await expect(pane.getByRole('heading', { name: 'Find and replace' })).toBeFocused()

  await page.keyboard.press('Tab')
  await page.keyboard.type('https://old.agency.gov/')
  await page.keyboard.press('Tab')
  await page.keyboard.type('https://data.agency.gov/')
  await pane.getByLabel('In field').selectOption({ label: 'Download URL' })
  await pane.getByRole('button', { name: 'Find', exact: true }).press('Enter')
  await expect(pane.getByRole('status')).toHaveText('40 matches in 1 field')
  await expectNoAxeViolations(page, PANE)

  for (const file of ['File 1', 'File 2']) {
    const match = pane.getByRole('checkbox', { name: `${file} › Download URL`, exact: true })
    await match.focus()
    await page.keyboard.press('Space')
    await expect(match).not.toBeChecked()
  }

  await pane.getByRole('button', { name: 'Replace', exact: true }).press('Enter')
  await expect(pane.getByRole('heading', { name: 'Replace 38 values in 38 objects?' })).toBeFocused()
  await expectNoAxeViolations(page, PANE)
  const before = await writes()
  await pane.getByRole('button', { name: 'Replace 38 values' }).press('Enter')
  await expect(pane.getByRole('status')).toHaveText('Replaced 38 values in 38 objects.')
  await expectCatalogSaved(page)
  await expect.poll(async () => (await writes()) - before).toBe(1)

  const find = async (text: string, field: string) => {
    await pane.getByLabel('Find', { exact: true }).fill(text)
    await pane.getByLabel('In field').selectOption({ label: field })
    await pane.getByRole('button', { name: 'Find', exact: true }).press('Enter')
  }
  await find('old.agency.gov', 'All fields')
  // The two unchecked Download URLs, and every Access URL: no other field changed.
  await expect(pane.getByRole('status')).toHaveText('42 matches in 2 fields')
  await find('data.agency.gov', 'All fields')
  await expect(pane.getByRole('status')).toHaveText('38 matches in 1 field')

  await find('zzzz', 'All fields')
  await expect(pane.getByRole('status')).toHaveText('No matches')
  await expect(pane.getByRole('button', { name: 'Replace', exact: true })).toHaveCount(0)
})
