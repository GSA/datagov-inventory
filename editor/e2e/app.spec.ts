import { test, expect } from './fixtures'
import AxeBuilder from '@axe-core/playwright'

test.describe('App page frame', () => {
  test('has title', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveTitle(/Inventory Editor/)
  })

  test('displays government banner', async ({ page }) => {
    await page.goto('/')

    const banner = page.locator('.usa-banner')
    await expect(banner).toBeVisible()
  })

  test('displays header with title', async ({ page }) => {
    await page.goto('/')

    const header = page.locator('header.usa-header')
    await expect(header).toBeVisible()

    const title = header.locator('text=Inventory Editor')
    await expect(title).toBeVisible()
  })

  test('displays main content area', async ({ page }) => {
    await page.goto('/')

    const main = page.locator('main#main-content')
    await expect(main).toBeVisible()

    const heading = main.locator('h1')
    await expect(heading).toContainText('Edit your DCAT-US 3.0 catalog in this browser')
  })

  test('navigates from the empty launcher to import and back', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('main').getByRole('link', { name: 'Import your catalog' }).click()
    await expect(page).toHaveURL('/import')
    await expect(page).toHaveTitle('Import a catalog | Inventory Editor')
    await expect(page.getByRole('heading', { level: 1, name: 'Import a catalog' })).toBeFocused()
    await expect(page.getByRole('link', { name: 'Back to catalogs' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Inventory Editor' }).click()
    await expect(page).toHaveURL('/')
  })

  test('shows appropriate errors for missing catalogs and invalid routes', async ({ page }) => {
    await page.goto('/editor/byND73XUQ6eHsUP6ks4Kog')
    await expect(page.getByRole('heading', { level: 1, name: 'Catalog not found in this browser' })).toBeVisible()
    await page.goto('/editor/not-a-catalog-token')
    await expect(page.getByRole('heading', { level: 1, name: 'Invalid editor address' })).toBeVisible()
    await page.goto('/no-such-page')
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  })

  test('shows the GSA seal and powered-by footer on every page', async ({ page }) => {
    for (const path of ['/', '/help', '/no-such-page']) {
      await page.goto(path)
      const footer = page.getByRole('contentinfo')
      await expect(footer).toContainText('Powered by the U.S. General Services Administration')
      await expect(footer.getByRole('img', { name: 'GSA seal' })).toBeVisible()
      await expect(footer.getByRole('navigation', { name: 'Important links' })).toBeVisible()
    }
  })

  test('serves the GSA seal from the app origin', async ({ request }) => {
    const response = await request.get('/gsa-seal-white.svg')
    expect(response.ok()).toBe(true)
    expect(response.headers()['content-type']).toContain('image/svg+xml')
  })

  test('footer does not scroll the page sideways at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('contentinfo')).toBeVisible()
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(overflows).toBe(false)
  })

  for (const width of [375, 1440]) {
    test(`footer ends at the bottom of a short page at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1400 })
      await page.goto('/no-such-page')
      const footer = page.getByRole('contentinfo')
      await expect(footer).toBeVisible()
      const gapBelow = await footer.evaluate((element) => window.innerHeight - element.getBoundingClientRect().bottom)
      expect(Math.abs(gapBelow)).toBeLessThanOrEqual(1)
    })
  }

  test('should not have automatically detectable accessibility issues', async ({ page }) => {
    await page.goto('/')

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()

    expect(accessibilityScanResults.violations).toEqual([])
  })
})

// Proves the CSP fixture can fail: a blocked request must fail the test.
test.fail('a CSP violation fails the test', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => fetch('/blocked').catch(() => undefined))
})
