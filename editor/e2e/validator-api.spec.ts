import type { Page, Route } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

const VALIDATOR = 'https://harvest.data.gov/api/v1/validate/document?*'
const CORS = { 'Access-Control-Allow-Origin': '*' }
const NO_ERRORS = { validation_errors: [], validation_warnings: [], issue_summary: [] }
const TITLE_MISSING = {
  validation_errors: [['', "$.dataset[0], 'title' is a required property"]],
  validation_warnings: [],
  issue_summary: [],
}
const WAF_BLOCK = { error: 'Unusual activity detected from your network. Please wait a few minutes and try again.' }

async function openSample(page: Page) {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('dataset-with-distributions.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
}

function answer(status: number, body: object) {
  return (route: Route) => route.fulfill({ status, json: body, headers: CORS })
}

const results = (page: Page) => page.getByRole('region', { name: 'Data.gov validator results' })
const checkWithDataGov = (page: Page) => page.getByRole('button', { name: 'Check with Data.gov' }).click()

test.describe('Check with Data.gov', () => {
  test('sends the assembled catalog to the validator and shows no errors', async ({ page }) => {
    let sent: unknown
    await page.route(VALIDATOR, (route) => {
      sent = route.request().postDataJSON()
      return answer(200, NO_ERRORS)(route)
    })
    await openSample(page)

    await expect(page.getByText('sends this catalog to the Data.gov validator')).toBeVisible()
    await checkWithDataGov(page)

    await expect(results(page)).toContainText('No errors found')
    expect(sent).toMatchObject({ '@type': 'Catalog' })
    await expectNoAxeViolations(page)
  })

  test("lists the validator's errors", async ({ page }) => {
    await page.route(VALIDATOR, answer(200, TITLE_MISSING))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page).getByRole('heading', { name: 'Fix this error' })).toBeVisible()
    await expect(results(page)).toContainText("$.dataset[0]: 'title' is a required property")
    await expectNoAxeViolations(page)
  })

  test('reports an unreachable validator as unavailable, not valid', async ({ page }) => {
    await page.route(VALIDATOR, (route) => route.abort('failed'))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page)).toContainText('Validation unavailable')
    await expect(results(page)).not.toContainText('No errors found')
    await expectNoAxeViolations(page)
  })

  test('reports rate limiting as unavailable', async ({ page }) => {
    await page.route(VALIDATOR, (route) => route.fulfill({ status: 429, body: '', headers: CORS }))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page)).toContainText('too many requests')
  })

  test('reports a rate-limited check without a pass, and the in-browser check still works', async ({ page }) => {
    await page.route(VALIDATOR, answer(429, WAF_BLOCK))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page)).toContainText(
      'The Data.gov validator is getting too many requests. Try again in a minute.',
    )
    await expect(results(page)).not.toContainText('could not be reached')
    await expect(results(page)).not.toContainText('No errors found')

    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await expect(page.locator('.catalog-check')).toContainText('No errors found')
    await page.getByRole('treeitem', { name: 'Air quality readings Dataset' }).click()
    await expect(page.getByRole('textbox', { name: /^Title/ })).toBeEditable()
    await expectNoAxeViolations(page)
  })

  test('waits a minute after rate limiting before it checks again, then checks normally', async ({ page }) => {
    await page.clock.install()
    let requests = 0
    await page.route(VALIDATOR, (route) => {
      requests += 1
      return requests === 1 ? answer(429, WAF_BLOCK)(route) : answer(200, NO_ERRORS)(route)
    })
    await openSample(page)
    const button = page.getByRole('button', { name: 'Check with Data.gov' })

    await button.click()
    await expect(results(page)).toContainText('too many requests')
    await expect(button).toHaveAttribute('aria-disabled', 'true')
    await expect(button).toHaveAccessibleDescription(/wait a minute/i)
    await expectNoAxeViolations(page)

    await button.click({ force: true })
    expect(requests).toBe(1)

    await page.clock.fastForward(60_000)
    await expect(button).not.toHaveAttribute('aria-disabled')
    await button.click()
    await expect(results(page)).toContainText('No errors found')
    expect(requests).toBe(2)
  })

  test("shows the validator's reason when it refuses the catalog", async ({ page }) => {
    await page.route(VALIDATOR, answer(422, { error: 'This catalog took too long to check.' }))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page)).toContainText('This catalog took too long to check.')
  })

  test('marks the result as changed after an edit', async ({ page }) => {
    await page.route(VALIDATOR, answer(200, NO_ERRORS))
    await openSample(page)
    await checkWithDataGov(page)
    await expect(results(page)).toContainText('No errors found')

    await page.getByRole('treeitem', { name: 'Air quality readings Dataset' }).click()
    const title = page.getByRole('textbox', { name: /^Title/ })
    await title.fill('Updated title')
    await title.blur()

    await expect(results(page)).toContainText('Changed since last check')
  })

  test('leaves the in-browser Validate catalog check as it was', async ({ page }) => {
    await page.route(VALIDATOR, answer(200, TITLE_MISSING))
    await openSample(page)

    await page.getByRole('button', { name: 'Validate catalog' }).click()
    await expect(page.locator('.catalog-check')).toContainText('No errors found')
    await checkWithDataGov(page)
    await expect(results(page)).toContainText('Fix this error')

    await expect(page.locator('.catalog-check')).toContainText('No errors found')
    await expect(page.getByRole('region', { name: 'Fix this error in the catalog' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Export catalog' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
