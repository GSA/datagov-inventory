import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations, expectCatalogSaved, openGroup } from './fixtures'
import { largeCatalog } from '../fixtures/largeCatalog'

declare const Buffer: {
  from(value: string): Uint8Array
}

const DATASET = 'Air quality readings'

async function openDataset(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await page.getByRole('treeitem', { name: `${DATASET} Dataset` }).click()
  return page.getByRole('form', { name: `Edit ${DATASET}` })
}

async function createContact(page: Page) {
  const dataset = await openDataset(page)
  await dataset.getByRole('group', { name: /^Contact point/ })
    .getByRole('button', { name: 'Create new Contact' }).click()
  return page.locator('form.object-form')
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

    await form.getByRole('button', { name: `Validate ${DATASET}` }).click()

    await expect(form.getByRole('alert').filter({ hasText: 'Fix this error' })).toContainText(
      'Issued: "not a date" is not in an accepted form',
    )
    await expect(form.locator('.usa-error-message')).toHaveText('"not a date" is not in an accepted form')
    await expect(form.locator('.validation-badge--invalid')).toContainText(/error/i)
  })


  test('marks validation as stale after an edit', async ({ page }) => {
    const form = await openDataset(page)
    // Before a check, only Validate shows; the status is there for screen readers.
    const status = form.getByRole('status', { name: /^Validation status:/ })
    await expect(status).toHaveAccessibleName('Validation status: Not validated')
    await expect(status).toHaveClass('usa-sr-only')

    await form.getByRole('button', { name: `Validate ${DATASET}` }).click()
    await expect(form.locator('.validation-badge--valid')).toHaveText('✓No errors found')

    const title = form.getByRole('textbox', { name: /^Title/ })
    await title.fill('Updated Title')
    await title.blur()

    await expect(page.locator('.validation-badge--stale')).toHaveText('⚠Changed since last check')
  })

  test('warns before exporting a catalog with errors', async ({ page }) => {
    await enterInvalidIssuedDate(page)

    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await expect(page.getByRole('region', { name: 'Fix this error in the catalog' })).toBeVisible()

    await page.getByRole('button', { name: 'Export catalog' }).click()

    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Validation Errors Detected')
    await expect(dialog).toContainText('did not pass')
    await expect(dialog.getByRole('button', { name: 'Download Anyway' })).toBeVisible()
  })

  test('announces validation errors to screen readers', async ({ page }) => {
    const form = await enterInvalidIssuedDate(page)

    await form.getByRole('button', { name: `Validate ${DATASET}` }).click()

    const alert = form.getByRole('alert').filter({ hasText: 'Fix this error' })
    await expect(alert).toHaveAttribute('aria-live', 'polite')
    await expect(alert).toContainText('Issued')
  })

  test('does not rely on color alone for errors', async ({ page }) => {
    const form = await enterInvalidIssuedDate(page)

    await form.getByRole('button', { name: `Validate ${DATASET}` }).click()

    const badge = form.locator('.validation-badge--invalid')
    await expect(badge.locator('.validation-badge__icon')).toHaveText('✕')
    await expect(badge).toContainText(/\d+ errors?/)
  })

  test('navigates to an object with errors from the summary', async ({ page }) => {
    await enterInvalidIssuedDate(page)
    await page.getByRole('treeitem', { name: 'Example Agency Catalog', exact: true }).click()

    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await page.getByRole('button', { name: /^Air quality readings \(\d+ errors?\)$/ }).click()

    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/dataset\/[A-Za-z0-9_-]{22}$/)
    await expect(page.getByRole('form', { name: `Edit ${DATASET}` })).toBeVisible()
    await expect(page.locator('#field-issued-error')).toHaveText('"not a date" is not in an accepted form')
  })
})

test('marks an empty required link field in the field itself', async ({ page }) => {
  const form = await openDataset(page)
  // An empty required link field.
  const contacts = form.getByRole('group', { name: /^Contact point/ })
  await contacts.getByRole('button', { name: /^Remove Air Quality Team/ }).click()
  await contacts.getByRole('button', { name: 'Remove from field', exact: true }).click()
  await form.getByRole('button', { name: `Validate ${DATASET}` }).click()
  await expect(contacts.locator('.usa-error-message')).toHaveText('Contact point is required')
  await expect(contacts.getByText('This required field has no values')).toHaveCount(0)
})

test('shows auto-validation errors only after their fields are visited', async ({ page }) => {
  const form = await createContact(page)
  await page.setViewportSize({ width: 375, height: 812 })
  const status = form.getByRole('status', { name: /^Validation status:/ })
  const fullName = form.getByRole('textbox', { name: /^Full name/ })
  await fullName.fill('New contact')
  await fullName.blur()

  await expect(status).toHaveAccessibleName('Validation status: Changed since last check')
  await expect(status).toHaveAccessibleName('Validation status: No errors found')
  await expect(form.locator('.validation-badge--valid')).toContainText('No errors found')
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)
  await expect(form.getByRole('alert')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await expectNoAxeViolations(page)

  const email = form.getByRole('textbox', { name: /^Email/ })
  await email.focus()
  await email.blur()
  await expect(form.locator('#field-hasEmail-error')).toHaveText('Email is required')
  await expect(form.getByRole('alert').filter({ hasText: 'Fix this error' })).toContainText('Email is required')
  await expect(status).toHaveAccessibleName('Validation status: 1 error')
  await expectNoAxeViolations(page)
})

test('does not carry visited fields or explicit validation to another object', async ({ page }) => {
  const firstContact = await createContact(page)
  await firstContact.getByRole('textbox', { name: /^Full name/ }).fill('First contact')
  await firstContact.getByRole('textbox', { name: /^Full name/ }).blur()
  await firstContact.getByRole('button', { name: /^Validate/ }).click()
  await expect(firstContact.locator('#field-hasEmail-error')).toHaveText('Email is required')

  await page.getByRole('treeitem', { name: `${DATASET} Dataset` }).click()
  await page.getByRole('form', { name: `Edit ${DATASET}` })
    .getByRole('group', { name: /^Contact point/ })
    .getByRole('button', { name: 'Create new Contact' }).click()
  const secondContact = page.locator('form.object-form')
  await expect(secondContact.getByRole('textbox', { name: /^Email/ })).toBeVisible()
  await expect(secondContact.locator('#field-hasEmail-error')).toHaveCount(0)
})

test('revalidates a saved field when returning to the editor', async ({ page }) => {
  const datasetForm = await openDataset(page)
  await datasetForm.getByRole('group', { name: /^Contact point/ })
    .getByRole('link', { name: 'Air Quality Team' }).click()
  await page.clock.install()

  const email = page.getByRole('textbox', { name: /^Email/ })
  await email.fill('mailto:air@example')
  await email.blur()
  await expect(page.getByRole('status', { name: 'Validation status: Changed since last check' })).toBeVisible()

  await page.getByRole('treeitem', { name: `${DATASET} Dataset` }).click()
  await page.getByRole('treeitem', { name: 'Air Quality Team Contact point · Contact' }).click()
  const restoredEmail = page.getByRole('textbox', { name: /^Email/ })
  await expect(restoredEmail).toHaveValue('mailto:air@example')

  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.locator('#field-hasEmail-error')).toHaveText('"mailto:air@example" must match the expected format')
  await expectNoAxeViolations(page)
})

test('waits for validation results before showing or clearing required errors', async ({ page }) => {
  await page.addInitScript(holdValidationResults)
  const form = await createContact(page)
  const status = form.getByRole('status', { name: /^Validation status:/ })
  const email = form.getByRole('textbox', { name: /^Email/ })
  await email.fill('mailto:support@example.gov')
  await email.blur()

  await expect(status).toHaveAccessibleName('Validation status: No errors found')
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)

  await email.fill('   ')
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)
  await email.blur()
  await expect(form.locator('#field-hasEmail-error')).toHaveText('Email is required')

  await page.evaluate(() => Object.assign(window, { holdValidation: true }))
  await email.fill('mailto:support@example.gov')
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)
  await email.blur()
  await expect.poll(() => page.evaluate(() => (window as unknown as { held: unknown[] }).held.length)).toBe(1)
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)
  await page.evaluate(() => (window as unknown as { releaseValidation: () => void }).releaseValidation())
  await expect(status).toHaveAccessibleName('Validation status: No errors found')

  await page.evaluate(() => Object.assign(window, { holdValidation: true }))
  await email.fill('   ')
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)
  await email.blur()
  await expect.poll(() => page.evaluate(() => (window as unknown as { held: unknown[] }).held.length)).toBe(1)
  await expect(form.locator('#field-hasEmail-error')).toHaveCount(0)
  await page.evaluate(() => (window as unknown as { releaseValidation: () => void }).releaseValidation())
  await expect(form.locator('#field-hasEmail-error')).toHaveText('Email is required')
})

test('Validate reveals required errors for fields not yet visited', async ({ page }) => {
  const form = await createContact(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await form.getByRole('button', { name: 'Validate Untitled Contact' }).click()

  await expect(form.locator('#field-hasEmail-error')).toHaveText('Email is required')
  await expect(form.locator('#field-fn-error')).toHaveText('Full name is required')
  await expectNoAxeViolations(page)
})

/** Holds the validation worker's results until `releaseValidation()`, so a check runs as long as a test needs. */
function holdValidationResults() {
  const w = window as unknown as { holdValidation: boolean; releaseValidation: () => void; held: (() => void)[] }
  Object.assign(w, { holdValidation: false, held: [] })
  w.releaseValidation = () => {
    w.holdValidation = false
    w.held.splice(0).forEach((deliver) => deliver())
  }
  window.Worker = class extends window.Worker {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
      const deliver = (event: Event) =>
        typeof listener === 'function' ? listener.call(this, event) : listener.handleEvent(event)
      super.addEventListener(
        type,
        (event) => {
          if (w.holdValidation && (event as MessageEvent).data?.type === 'result') w.held.push(() => deliver(event))
          else deliver(event)
        },
        options,
      )
    }
  }
}

/**
 * Records, after every change to the page, where the heading, the catalog's actions, the tree and the object form are,
 * whether there is a progress bar, whether the Validate button is busy, and whether the results are shown. Returns a
 * check that nothing above the results moved, and nothing below them either until they appeared.
 */
async function recordLayout(page: Page) {
  await page.evaluate(() => {
    const box = (element: Element | null) => {
      const r = element!.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height].map(Math.round).join(',')
    }
    // Where it starts: its contents (the form's status badge, say) may change its height without moving anything.
    const position = (element: Element | null) => box(element).split(',').slice(0, 2).join(',')
    const snapshot = () => ({
      above: [box(document.querySelector('h1')), ...[...document.querySelectorAll('.catalog-actions .usa-button')].map(box)],
      below: [position(document.querySelector('.editor-nav')), position(document.querySelector('form.object-form'))],
      progressBars: document.querySelectorAll('[role="progressbar"], progress').length,
      busy: !!document.querySelector('.catalog-actions [aria-disabled="true"]'),
      results: !!document.querySelector('.catalog-check'),
    })
    const w = window as unknown as { layouts: ReturnType<typeof snapshot>[] }
    w.layouts = [snapshot()]
    new MutationObserver(() => w.layouts.push(snapshot())).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    })
  })
  return async () => {
    const [before, ...after] = await page.evaluate(
      () =>
        (window as unknown as { layouts: { above: string[]; below: string[]; progressBars: number; busy: boolean; results: boolean }[] })
          .layouts,
    )
    expect(after.length).toBeGreaterThan(0)
    for (const layout of after) {
      expect(layout.progressBars).toBe(0)
      // Nothing above the results ever moves; what is below moves only once the results are there to push it.
      expect(layout.above).toEqual(before.above)
      if (!layout.results || before.results) expect(layout.below).toEqual(before.below)
    }
    return after
  }
}

test.describe('Validate catalog feedback', () => {
  test('a quick check shows no progress bar and moves nothing but the results', async ({ page }) => {
    await openDataset(page)
    const button = page.getByRole('button', { name: 'Validate catalog' })
    const status = page.getByRole('status').filter({ hasText: /^Validat/ })

    let check = await recordLayout(page)
    await button.click()
    await expect(page.locator('.catalog-check')).toContainText('No errors found')
    // The button never changed: a quick check is over before "Validating…" would show.
    expect((await check()).some((layout) => layout.busy)).toBe(false)
    await expect(status).toHaveText('Validation finished: no errors found.')
    await expect(button).toBeFocused()

    // Checking again, with the results already shown, moves nothing at all.
    check = await recordLayout(page)
    await button.click()
    await expect(status).toHaveText('Validation finished: no errors found.')
    expect((await check()).some((layout) => layout.busy)).toBe(false)
    await expectNoAxeViolations(page)
  })

  test('a long check on 3,000 datasets says so in the button, without moving the page', async ({ page }, testInfo) => {
    testInfo.setTimeout(60_000)
    await page.addInitScript(holdValidationResults)
    await page.goto('/import')
    await page.getByLabel('Choose a DCAT-US 3.0 JSON file').setInputFiles({
      name: 'large.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(largeCatalog())),
    })
    // Slow here only: Playwright's context keeps IndexedDB in memory, where storing 3,000 datasets takes about 10 s; on a
    // profile on disk it takes about 1.5 s (#29, docs/performance.md).
    await expect(page.getByRole('tree').getByRole('treeitem')).toHaveCount(1 + 3_000, { timeout: 30_000 })
    const button = page.locator('.catalog-actions .usa-button').nth(1)
    await expect(button).toHaveAccessibleName('Validate catalog')
    const status = page.getByRole('status').filter({ hasText: /^Validat/ })

    const check = await recordLayout(page)
    await page.evaluate(() => Object.assign(window, { holdValidation: true }))
    await button.click()
    // Past the delay, the button says it is busy, a click on it does nothing, and focus stays on it.
    await expect(button).toHaveAccessibleName('Validating…')
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(button).toBeFocused()
    await expect(status).toHaveText('Validating catalog…')
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => (window as unknown as { held: unknown[] }).held.length)).toBe(1)
    await expectNoAxeViolations(page, '.catalog-actions')

    await page.evaluate(() => (window as unknown as { releaseValidation: () => void }).releaseValidation())
    await expect(status).toHaveText(/^Validation finished: (no errors|[\d,]+ errors?) found\.$/)
    await expect(page.locator('.catalog-check')).toBeVisible()
    await expect(button).toHaveAccessibleName('Validate catalog')
    await expect(button).not.toHaveAttribute('aria-disabled')
    await expect(button).toBeFocused()
    expect((await check()).some((layout) => layout.busy)).toBe(true)
  })
})

/** The last catalog check's line beside the catalog's actions, and the text it shows (the other only holds its space). */
const checkLine = (page: Page) => page.locator('.catalog-check')
const checkText = (page: Page) => page.locator('.catalog-check > .stacked-labels > :not(.stacked-labels__off)')
/** The catalog's announcement, made once when a check ends. */
const announcement = (page: Page) => page.locator('p[role="status"].usa-sr-only')
const TIME = '\\d{1,2}:\\d{2}\\s?[AP]M'

async function validateCatalog(page: Page, result: string) {
  await page.getByRole('button', { name: 'Validate catalog' }).click()
  await expect(announcement(page)).toHaveText(result)
}

async function editDescription(page: Page, text = 'Hourly readings, edited') {
  const description = page.getByRole('form', { name: `Edit ${DATASET}` }).getByRole('textbox', { name: /^Description/ })
  await description.fill(text)
  await description.blur()
}

/** Where an element is on the page, wherever it is scrolled to. */
const box = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return { x, y: y + scrollY, width, height }
  })

for (const width of [375, 1440]) {
  test.describe(`Catalog check status at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })

    test('no errors: one line with the time, out of date once the catalog changes, in the same space', async ({ page }) => {
      await openDataset(page)
      // Before a check: no result at all.
      await expect(checkLine(page)).toHaveCount(0)

      await validateCatalog(page, 'Validation finished: no errors found.')
      await expect(checkText(page)).toHaveText(new RegExp(`^✓ No errors found · advisory check at ${TIME}$`))
      await expect(page.locator('#validation-results')).toHaveCount(0)
      await expect(page.getByRole('button', { name: /results$/ })).toHaveCount(0)
      await expectNoAxeViolations(page)
      const line = await box(page, '.catalog-check')
      const tree = await box(page, '.editor-nav')

      // Leaving a field without typing changes nothing.
      const form = page.getByRole('form', { name: `Edit ${DATASET}` })
      const title = form.getByRole('textbox', { name: /^Title/ })
      await expect(form.locator('.validation-badge--valid')).toBeVisible()
      await title.focus()
      await page.keyboard.press('Tab')
      await expect(checkText(page)).toContainText('✓ No errors found')
      await expect(form.locator('.validation-badge--valid')).toBeVisible()

      await editDescription(page)
      await expect(checkText(page)).toHaveText(new RegExp(`^Changed since last check \\(${TIME}\\)$`))
      // The change is in the text only: nothing moves, and nothing is announced (the old result is cleared silently).
      expect(await box(page, '.catalog-check')).toEqual(line)
      expect(await box(page, '.editor-nav')).toEqual(tree)
      await expect(page.locator('.catalog-check [role="status"], .catalog-check[aria-live]')).toHaveCount(0)
      await expect(announcement(page)).toHaveText('')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await expectNoAxeViolations(page)

      // Checking again makes it current.
      await validateCatalog(page, 'Validation finished: no errors found.')
      await expect(checkText(page)).toContainText('✓ No errors found')
    })

    test('errors: the list stays, says when it is out of date, and hides and shows', async ({ page }) => {
      await enterInvalidIssuedDate(page)
      await validateCatalog(page, 'Validation finished: 1 error found.')
      const results = page.locator('#validation-results')
      await expect(page.getByRole('region', { name: 'Fix this error in the catalog' })).toBeVisible()
      await expect(results).toContainText('1 Dataset error')
      await expect(results.getByRole('note')).toContainText('not the official Data.gov validator')
      await expect(checkText(page)).toHaveText(new RegExp(`^✕ 1 error found · advisory check at ${TIME}$`))
      const toggle = page.getByRole('button', { name: 'Hide results' })
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(toggle).toHaveAttribute('aria-controls', 'validation-results')
      await expectNoAxeViolations(page)
      const list = await box(page, '#validation-results ul')

      await editDescription(page)
      // The list's heading says so, in the same space, so the list doesn't move.
      await expect(page.getByRole('region', { name: 'The catalog has changed since this check' })).toBeVisible()
      expect(await box(page, '#validation-results ul')).toEqual(list)
      await expect(checkText(page)).toHaveText(new RegExp(`^Changed since last check \\(${TIME}, 1 error\\)$`))
      await expect(announcement(page)).toHaveText('')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await expectNoAxeViolations(page)

      // Hidden, and shown again, by the same button, which stays put and keeps focus.
      const at = await box(page, '.catalog-check__toggle')
      await toggle.click()
      await expect(results).toHaveCount(0)
      const shower = page.getByRole('button', { name: 'Show results' })
      await expect(shower).toHaveAttribute('aria-expanded', 'false')
      await expect(shower).toBeFocused()
      expect(await box(page, '.catalog-check__toggle')).toEqual(at)
      await expectNoAxeViolations(page)

      await page.keyboard.press('Enter')
      await expect(results).toContainText('The catalog has changed since this check')
      await expect(page.getByRole('button', { name: 'Hide results' })).toBeFocused()

      // Hidden, then checked again: they stay hidden, as the user left them, and the line has the new result.
      await page.keyboard.press('Enter')
      await validateCatalog(page, 'Validation finished: 1 error found.')
      await expect(results).toHaveCount(0)
      await expect(checkText(page)).toContainText('✕ 1 error found')
      await page.getByRole('button', { name: 'Show results' }).click()
      await expect(page.getByRole('region', { name: 'Fix this error in the catalog' })).toBeVisible()
    })
  })
}

test('removing and reattaching an object makes the catalog check out of date', async ({ page }) => {
  const form = await openDataset(page)
  await validateCatalog(page, 'Validation finished: no errors found.')

  await form.getByRole('group', { name: /^Contact point/ }).getByRole('button', { name: /^Remove Air Quality Team/ }).click()
  await form.getByRole('group', { name: /^Contact point/ }).getByRole('button', { name: 'Remove from field', exact: true }).click()
  await expect(checkText(page)).toContainText('Changed since last check')
  await validateCatalog(page, 'Validation finished: 1 error found.')
  await expect(checkText(page)).toContainText('✕ 1 error found')

  await form.getByRole('group', { name: /^Contact point/ }).getByRole('combobox').fill('air')
  await page.getByRole('option', { name: /Air Quality Team/ }).click()
  await expect(checkText(page)).toContainText('Changed since last check')
  await expect(page.getByRole('region', { name: 'The catalog has changed since this check' })).toBeVisible()
})

test("the list stays the check's own after an object is fixed and checked on its own", async ({ page }) => {
  const form = await enterInvalidIssuedDate(page)
  await validateCatalog(page, 'Validation finished: 1 error found.')

  const issued = form.getByRole('textbox', { name: /^Issued/ })
  await issued.fill('2024-01-01')
  await issued.blur()
  await form.getByRole('button', { name: `Validate ${DATASET}` }).click()
  await expect(form.locator('.validation-badge--valid')).toBeVisible()

  // The catalog's list still matches its counts, under a heading that says the catalog has changed.
  const results = page.getByRole('region', { name: 'The catalog has changed since this check' })
  await expect(results).toContainText('1 Dataset error')
  await expect(results.getByRole('button', { name: `${DATASET} (1 error)` })).toBeVisible()
})

test('a cleared bad URL is no longer an error when the catalog is checked again', async ({ page }) => {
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
  await validateCatalog(page, 'Validation finished: 1 error found.')
  await expect(documentForm.locator('.usa-error-message')).toContainText('is not in an accepted form')

  await accessUrl.fill('')
  await accessUrl.blur()
  await validateCatalog(page, 'Validation finished: no errors found.')
  await expect(checkText(page)).toContainText('✓ No errors found')
  await expect(documentForm.locator('.usa-error-message')).toHaveCount(0)
})

test('a cleared title or organization name is reported as required when the catalog is checked', async ({ page }) => {
  const form = await openDataset(page)
  const title = form.getByRole('textbox', { name: /^Title/ })
  await title.fill('')
  await title.blur()
  await validateCatalog(page, 'Validation finished: 1 error found.')
  await expect(page.getByRole('form').locator('.usa-error-message')).toHaveText('Title is required')

  await page.getByRole('treeitem', { name: /^Example Agency Publisher · Organization/ }).click()
  const name = page.getByRole('form').getByRole('textbox', { name: /^Name/ })
  await name.fill('')
  await name.blur()
  await page.getByRole('button', { name: 'Validate catalog' }).click()
  await expect(page.getByRole('form').locator('.usa-error-message')).toHaveText('Name is required')
})

test('the check stays with its catalog when the user leaves the editor and comes back', async ({ page }) => {
  await openDataset(page)
  await validateCatalog(page, 'Validation finished: no errors found.')
  await page.getByRole('link', { name: 'All catalogs' }).click()
  await page.getByRole('link', { name: 'Example Agency Catalog' }).click()
  await expect(checkText(page)).toContainText('✓ No errors found')

  // Another catalog starts with no check.
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page.getByRole('tree')).toBeVisible()
  await expect(checkLine(page)).toHaveCount(0)
})

test('the previous check is stale when another tab edits the catalog while this tab is away', async ({ page }) => {
  await openDataset(page)
  const catalogUrl = page.url()
  await validateCatalog(page, 'Validation finished: no errors found.')
  await page.getByRole('link', { name: 'All catalogs' }).click()

  const otherTab = await page.context().newPage()
  try {
    await otherTab.goto(catalogUrl)
    const form = otherTab.getByRole('form', { name: `Edit ${DATASET}` })
    await expect(form).toBeVisible()
    const title = form.getByRole('textbox', { name: /^Title/ })
    await title.fill('Edited in another tab')
    await title.blur()
    await expectCatalogSaved(otherTab)
    await otherTab.getByRole('link', { name: 'All catalogs' }).click()

    await page.getByRole('link', { name: 'Example Agency Catalog' }).click()
    await expect(checkText(page)).toContainText('Changed since last check')
  } finally {
    await otherTab.close()
  }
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
