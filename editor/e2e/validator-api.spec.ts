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
const LONG_MESSAGE = 'Spatial value could not be resolved to a bounding box, a geographic name or a GeoJSON geometry'
const MANY_ISSUES = {
  validation_errors: Array.from({ length: 3 }, (_, i) => ['', `$.dataset[${i}], 'description' ${LONG_MESSAGE}`]),
  validation_warnings: Array.from({ length: 12 }, (_, i) => ({
    record_type: 'dataset',
    title: `Dataset ${i}`,
    message: LONG_MESSAGE,
  })),
  issue_summary: [],
}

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

  test('sends a cleared title and organization name as missing', async ({ page }) => {
    let sent: { dataset: Record<string, unknown>[] } | undefined
    await page.route(VALIDATOR, (route) => {
      sent = route.request().postDataJSON()
      return answer(200, TITLE_MISSING)(route)
    })
    await openSample(page)
    await page.getByRole('treeitem', { name: 'Air quality readings Dataset' }).click()
    const title = page.getByRole('form').getByRole('textbox', { name: /^Title/ })
    await title.fill('')
    await title.blur()
    await page.getByRole('treeitem', { name: /^Example Agency Publisher · Organization/ }).click()
    const name = page.getByRole('form').getByRole('textbox', { name: /^Name/ })
    await name.fill('')
    await name.blur()

    await checkWithDataGov(page)

    await expect(results(page)).toContainText("$.dataset[0]: 'title' is a required property")
    expect(sent?.dataset[0]).not.toHaveProperty('title')
    expect(sent?.dataset[0].publisher).not.toHaveProperty('name')
  })

  test('reports an unreachable validator as unavailable, not valid', async ({ page }) => {
    await page.route(VALIDATOR, (route) => route.abort('failed'))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page).getByRole('heading', { name: 'Could not connect' })).toBeVisible()
    await expect(results(page)).not.toContainText('No errors found')
    await expectNoAxeViolations(page)
  })

  test('says the validator is down, not rate limiting, when the server fails', async ({ page }) => {
    await page.route(VALIDATOR, (route) =>
      route.fulfill({ status: 503, contentType: 'text/html', body: '<html>Service Unavailable</html>', headers: CORS }),
    )
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page).getByRole('heading', { name: 'Validator unavailable' })).toBeVisible()
    await expect(results(page)).toContainText('down or having a problem')
    await expect(results(page)).not.toContainText('too many requests')
    await expect(page.getByRole('button', { name: 'Check with Data.gov' })).not.toHaveAttribute('aria-disabled')
    await expectNoAxeViolations(page)
  })

  test("shows the validator's own message when it is busy", async ({ page }) => {
    const busy = 'The validator is busy with another large catalog. Please try again in a minute.'
    await page.route(VALIDATOR, answer(503, { error: busy }))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page).getByRole('heading', { name: 'Validator busy' })).toBeVisible()
    await expect(results(page)).toContainText(busy)
    await expectNoAxeViolations(page)
  })

  test('reports rate limiting as too many checks', async ({ page }) => {
    await page.route(VALIDATOR, (route) => route.fulfill({ status: 429, body: '', headers: CORS }))
    await openSample(page)
    await checkWithDataGov(page)

    await expect(results(page).getByRole('heading', { name: 'Too many checks' })).toBeVisible()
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

  test('lists many errors and warnings across the full width of the results on a wide screen', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.route(VALIDATOR, answer(200, MANY_ISSUES))
    await openSample(page)
    await checkWithDataGov(page)
    await results(page).getByRole('button', { name: '12 warnings' }).click()

    const section = (await results(page).boundingBox())!
    const items = await results(page).getByRole('listitem').all()
    expect(items).toHaveLength(15)
    for (const item of items) {
      await expect(item).toHaveCSS('max-width', 'none')
      const box = (await item.boundingBox())!
      expect(Math.round(box.x + box.width)).toBe(Math.round(section.x + section.width))
    }
    await expectNoAxeViolations(page)
  })

  test('wraps the results on a narrow screen with no horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 812 })
    await page.route(VALIDATOR, answer(200, MANY_ISSUES))
    await openSample(page)
    await checkWithDataGov(page)
    await results(page).getByRole('button', { name: '12 warnings' }).click()

    for (const item of await results(page).getByRole('listitem').all()) {
      expect(await item.evaluate((li) => li.scrollWidth <= li.clientWidth)).toBe(true)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await expectNoAxeViolations(page)
  })

  test('keeps the prose line length on other lists', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/help')

    await expect(page.locator('.usa-list > li').first()).not.toHaveCSS('max-width', 'none')
  })
})
