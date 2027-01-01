import type { Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { test, expect, expectNoAxeViolations, expectCatalogSaved, openGroup, savedCatalogsBackLink } from './fixtures'
import { largeCatalog } from '../fixtures/largeCatalog'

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

  test('navigates to an object with errors from the summary', async ({ page }) => {
    await enterInvalidIssuedDate(page)
    await page.getByRole('treeitem', { name: 'Example Agency Catalog', exact: true }).click()

    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await page.getByRole('button', { name: /^Air quality readings \(\d+ errors?\)$/ }).click()

    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}\/dataset\/[A-Za-z0-9_-]{22}$/)
    await expect(page.getByRole('form', { name: `Edit ${DATASET}` })).toBeVisible()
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
  await expect(form.getByRole('button', { name: `Validate ${DATASET}`, exact: true })).toHaveCount(0)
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
  await savedCatalogsBackLink(page).click()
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
  await savedCatalogsBackLink(page).click()

  const otherTab = await page.context().newPage()
  try {
    await otherTab.goto(catalogUrl)
    const form = otherTab.getByRole('form', { name: `Edit ${DATASET}` })
    await expect(form).toBeVisible()
    const title = form.getByRole('textbox', { name: /^Title/ })
    await title.fill('Edited in another tab')
    await title.blur()
    await expectCatalogSaved(otherTab)
    await savedCatalogsBackLink(otherTab).click()

    await page.getByRole('link', { name: 'Example Agency Catalog' }).click()
    await expect(checkText(page)).toContainText('Changed since last check')
  } finally {
    await otherTab.close()
  }
})

test.describe('Validation results filter', () => {
  const show = (page: Page) => page.getByRole('group', { name: 'Show' })
  const allErrors = (page: Page) => show(page).getByRole('radio', { name: /^All errors/ })
  const missingRequired = (page: Page) => show(page).getByRole('radio', { name: /^Missing required fields/ })
  /** USWDS hides the input and draws the choice on its label, so a person clicks the label. */
  const pick = (page: Page, choice: 'all' | 'required') =>
    show(page).locator('label', { hasText: choice === 'all' ? /^All errors/ : /^Missing required fields/ }).click()

  async function clearDescription(page: Page) {
    const form = await openDataset(page)
    const description = form.getByRole('textbox', { name: /^Description/ })
    await description.fill('')
    await description.blur()
  }

  test('has no Show missing required fields button, and no filter before a check', async ({ page }) => {
    await openDataset(page)

    await expect(page.getByRole('button', { name: /missing required fields/ })).toHaveCount(0)
    await expect(show(page)).toHaveCount(0)
  })

  test('starts on all errors, then lists a missing required field with a link to its object', async ({ page }) => {
    await clearDescription(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()

    await expect(allErrors(page)).toBeChecked()
    await expect(page.getByRole('heading', { level: 2, name: 'Catalog validation results' })).toBeFocused()

    await pick(page, 'required')

    const results = page.getByRole('region', { name: 'Fill in this required field' })
    await expect(results).toContainText(`${DATASET}: Description`)
    await expect(missingRequired(page)).toBeFocused()
    await expect(page.getByRole('status').filter({ hasText: 'missing required field shown' })).toHaveText('1 missing required field shown')
    await expectNoAxeViolations(page, '#validation-results')

    await page.getByRole('treeitem', { name: 'Example Agency Catalog', exact: true }).click()
    await results.getByRole('button', { name: DATASET }).click()
    await expect(page.getByRole('form', { name: `Edit ${DATASET}` })).toBeVisible()
  })

  test('switches views without checking again or changing the time', async ({ page }) => {
    await clearDescription(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()
    const before = await checkText(page).textContent()

    await pick(page, 'required')
    await pick(page, 'all')

    await expect(page.getByRole('region', { name: /in the catalog$/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Validating…' })).toHaveCount(0)
    await expect(checkText(page)).toHaveText(before!)
  })

  test('keeps the choice across a new check, and hiding and showing the results', async ({ page }) => {
    await clearDescription(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await pick(page, 'required')

    await page.getByRole('button', { name: 'Hide results' }).click()
    await expect(show(page)).toBeHidden()
    await page.getByRole('button', { name: 'Show results' }).click()
    await expect(missingRequired(page)).toBeChecked()

    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await expect(missingRequired(page)).toBeChecked()
  })

  test('says no required field is missing, and keeps the error count', async ({ page }) => {
    await enterInvalidIssuedDate(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()

    await pick(page, 'required')

    await expect(page.getByRole('region', { name: 'No required fields missing' })).toBeVisible()
    await expect(allErrors(page)).toHaveAccessibleName('All errors (1)')
    await expect(page.getByRole('region', { name: /in the catalog$/ })).toHaveCount(0)
  })

  test('shows no filter when there are no errors', async ({ page }) => {
    await openDataset(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()

    await expect(checkText(page)).toContainText('No errors found')
    await expect(show(page)).toHaveCount(0)
  })

  test('says the catalog has changed in both views', async ({ page }) => {
    await clearDescription(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await pick(page, 'required')
    await editDescription(page, 'Hourly readings, edited')

    await expect(page.getByRole('region', { name: 'The catalog has changed since this check' })).toBeVisible()
    await pick(page, 'all')

    await expect(page.getByRole('region', { name: 'The catalog has changed since this check' })).toBeVisible()
  })

  test('moves between the choices with the arrow keys', async ({ page }) => {
    await clearDescription(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await allErrors(page).focus()

    await page.keyboard.press('ArrowDown')

    await expect(missingRequired(page)).toBeChecked()
    await expect(missingRequired(page)).toBeFocused()
  })

  test('reports a failed check, and hides the results of the one before', async ({ page }) => {
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (this: Worker, message: { id: string }, ...rest: never[]) {
        if ((window as unknown as { failValidation?: boolean }).failValidation) {
          this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, type: 'error', payload: { message: 'failed' } } }))
          return
        }
        post.call(this, message, ...rest)
      } as typeof Worker.prototype.postMessage
    })
    await clearDescription(page)
    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await expect(show(page)).toBeVisible()

    await page.evaluate(() => ((window as unknown as { failValidation: boolean }).failValidation = true))
    await page.getByRole('button', { name: 'Validate catalog' }).click()

    await expect(page.locator('.usa-alert--error', { hasText: 'Validation could not finish. Try again.' })).toBeVisible()
    await expect(show(page)).toHaveCount(0)
    await expect(page.locator('.catalog-check')).toHaveCount(0)
  })

  for (const width of [375, 320]) {
    test(`does not scroll sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await clearDescription(page)
      await page.getByRole('button', { name: 'Validate catalog' }).click()

      for (const choice of ['all', 'required'] as const) {
        await pick(page, choice)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
        await expectNoAxeViolations(page, '#validation-results')
      }
    })
  }
})

test.describe('Duplicate identifiers', () => {
  const duplicateCatalog = fileURLToPath(
    new URL('../fixtures/catalogs/duplicates/duplicate-dataset-identifiers.json', import.meta.url),
  )

  async function openDuplicateCatalog(page: Page) {
    await page.goto('/import')
    await page.getByLabel('Choose a DCAT-US 3.0 JSON file').setInputFiles(duplicateCatalog)
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  }

  test('lists both datasets, each naming and linking the other, and clears when one is changed', async ({ page }) => {
    await openDuplicateCatalog(page)
    await validateCatalog(page, 'Validation finished: 2 errors found.')

    const summary = page.getByRole('region', { name: 'Fix these 2 errors in the catalog' })
    await expect(summary.getByRole('button', { name: /^Air quality readings/ })).toBeVisible()
    await expect(summary.getByRole('button', { name: /^Water quality readings/ })).toBeVisible()

    await summary.getByRole('button', { name: /^Air quality readings/ }).click()
    const air = page.getByRole('form', { name: 'Edit Air quality readings' })
    await expect(air.getByRole('alert').filter({ hasText: 'Fix this error' })).toContainText(
      'Identifier: Identifier is also used by 1 other dataset: Water quality readings',
    )
    await expect(air.locator('.usa-error-message')).toHaveText('Identifier is also used by 1 other dataset: Water quality readings')

    await air.getByRole('alert').getByRole('link', { name: 'Water quality readings' }).click()
    const water = page.getByRole('form', { name: 'Edit Water quality readings' })
    await expect(water.getByRole('alert').filter({ hasText: 'Fix this error' })).toContainText(
      'Identifier is also used by 1 other dataset: Air quality readings',
    )

    const identifier = water.getByRole('textbox', { name: /^Identifier/ })
    await identifier.fill('abc-456')
    await identifier.blur()
    await validateCatalog(page, 'Validation finished: no errors found.')
    await expect(page.getByRole('region', { name: /in the catalog$/ })).toHaveCount(0)
  })

  test('counts the duplicate errors in the export warning', async ({ page }) => {
    await openDuplicateCatalog(page)
    await validateCatalog(page, 'Validation finished: 2 errors found.')
    await page.getByRole('button', { name: 'Export catalog' }).click()

    const dialog = page.getByRole('dialog', { name: 'Validation Errors Detected' })
    await expect(dialog).toContainText('The catalog has 2 validation errors')
    await expect(dialog).toContainText('2 Dataset errors')
  })
})
