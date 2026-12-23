import { readFileSync } from 'node:fs'
import type { Page } from '@playwright/test'
import { test, expect, expectNoAxeViolations } from './fixtures'

// #32: the alpha banner on every page, the notice on where the catalog is kept, the help page, and the feedback link.

const banner = (page: Page) => page.getByRole('region', { name: 'Alpha' })
const storageLink = (page: Page) => page.getByRole('link', { name: 'More about catalog storage', exact: true })
const notice = (page: Page) => storageLink(page).locator('..')
const FEEDBACK_URL = 'https://github.com/GSA/datagov-inventory/issues/new?template=alpha-feedback.yml'

async function expectBanner(page: Page) {
  await expect(banner(page)).toBeVisible()
  await expect(banner(page)).toHaveText('Alpha: an early test version. Limits and feedback')
  await expect(banner(page).getByRole('link', { name: 'Limits and feedback' })).toHaveAttribute(
    'href',
    '/help',
  )
}

test('every page says it is an alpha, and links to the help page', async ({ page }) => {
  for (const [path, heading] of [
    ['/', 'Edit your DCAT-US 3.0 catalog in this browser'],   // initial visit
    ['/', 'Edit your DCAT-US 3.0 catalog in this browser'],  // still no catalog in this session
    ['/import', 'Import a catalog'],
    ['/editor', 'Invalid editor address'],
    ['/editor/byND73XUQ6eHsUP6ks4Kog', 'Catalog not found in this browser'],
    ['/editor/not-a-catalog-token', 'Invalid editor address'],
    ['/help', 'Help'],
    ['/no-such-page', 'Page not found'],
  ]) {
    await test.step(path, async () => {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
      await expectBanner(page)
    })
  }

  await test.step('the editor on a loaded catalog', async () => {
    await page.goto('/import')
    await page.getByLabel('Sample catalog').selectOption('minimal-catalog.json')
    await page.getByRole('button', { name: 'Load sample' }).click()
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await expectBanner(page)
  })

  await test.step("the banner's link opens the help page", async () => {
    await banner(page).getByRole('link', { name: 'Limits and feedback' }).click()
    await expect(page).toHaveURL('/help')
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeFocused()
  })
})

for (const width of [1440, 1920]) {
  test(`the alpha banner lines up with the header at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await expect(banner(page)).toBeVisible()
    const edges = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      return {
        alert: box('.usa-site-alert .usa-alert__body').toJSON(),
        header: box('.usa-header .usa-nav-container').toJSON(),
        govBanner: box('.usa-banner__inner').toJSON(),
        stripe: parseFloat(getComputedStyle(document.querySelector('.usa-site-alert .usa-alert')!).borderLeftWidth),
      }
    })
    // The alert's left border stripe narrows the box its body is centered in, by half the stripe on each side.
    expect(edges.alert.width).toBe(edges.header.width)
    expect(edges.alert.left - edges.header.left).toBe(edges.stripe / 2)
    expect(edges.govBanner.left).toBe(edges.header.left)
    await expectNoAxeViolations(page)
  })
}

test('the alpha banner reflows at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await page.goto('/')
  await expect(banner(page)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expectNoAxeViolations(page)
})

test('a first visit is told where the catalog is kept, before importing', async ({ page }) => {
  // Each test starts in a new browser context, with nothing stored: a first visit.
  for (const path of ['/', '/import']) {
    await test.step(path, async () => {
      await page.goto(path)
      await expect(notice(page)).toHaveText(
        "Your catalogs are saved only in this browser, on this device. They aren't uploaded when you import them. More about catalog storage",
      )
      await expect(storageLink(page)).toHaveAttribute(
        'href',
        '/help#catalog-storage',
      )
      const comesBefore = await notice(page).evaluate((element, path) => {
        const action = path === '/' ? document.querySelector('a.usa-button[href="/import"]') : document.getElementById('catalog-file')
        return Boolean(action && (element.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING))
      }, path)
      expect(comesBefore).toBe(path === '/import')
      await expectNoAxeViolations(page)
    })
  }

  await test.step('the Saved catalogs page, on a later visit', async () => {
    await page.getByLabel('Sample catalog').selectOption('minimal-catalog.json')
    await page.getByRole('button', { name: 'Load sample' }).click()
    await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1, name: 'Saved catalogs' })).toBeVisible()
    await expect(notice(page)).toHaveText('Your catalogs are saved only in this browser, on this device. Export backups in case your browser data is cleared. More about catalog storage')
    await storageLink(page).focus()
    await expect(storageLink(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL('/help#catalog-storage')
    await expect(page.getByRole('heading', { level: 2, name: 'Where your catalogs are stored' })).toBeFocused()
    await expectNoAxeViolations(page)
  })
})

test('saved catalogs show the backup notice with and without catalogs', async ({ page }) => {
  await page.goto('/import')
  await page.getByLabel('Sample catalog').selectOption('minimal-catalog.json')
  await page.getByRole('button', { name: 'Load sample' }).click()
  await expect(page).toHaveURL(/\/editor\/[A-Za-z0-9_-]{22}$/)
  await page.getByRole('link', { name: 'All catalogs', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Saved catalogs' })).toBeVisible()
  await expect(notice(page)).toHaveText('Your catalogs are saved only in this browser, on this device. Export backups in case your browser data is cleared. More about catalog storage')
  await expect(storageLink(page)).toHaveAttribute('href', '/help#catalog-storage')
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expectNoAxeViolations(page)
  }
  await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
  await page.getByRole('button', { name: 'Delete all catalogs', exact: true }).click()
  await expect(page.getByText('No catalogs are saved in this browser.')).toBeVisible()
  await expect(notice(page)).toContainText('Export backups in case your browser data is cleared.')
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expectNoAxeViolations(page)
  }
})

for (const width of [320, 375, 1440]) {
  test(`storage alerts use their page width caps and reflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    for (const path of ['/', '/import']) {
      await page.goto(path)
      await expect(page.locator(path === '/' ? '.usa-process-list' : '.usa-file-input')).toBeVisible()
      await expect(storageLink(page)).toBeVisible()
      const dimensions = await page.evaluate((path) => {
        const alert = document.querySelector('.usa-alert--info')!
        const content = document.querySelector(path === '/' ? '.usa-process-list' : '.usa-file-input')!
        return {
          alert: alert.getBoundingClientRect().width,
          content: content.getBoundingClientRect().width,
          available: document.getElementById('main-content')!.clientWidth -
            parseFloat(getComputedStyle(document.getElementById('main-content')!).paddingLeft) -
            parseFloat(getComputedStyle(document.getElementById('main-content')!).paddingRight),
          cap: parseFloat(getComputedStyle(document.documentElement).fontSize) * (path === '/' ? 40 : 55),
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      }, path)
      expect(Math.abs(dimensions.alert - Math.min(dimensions.available, dimensions.cap))).toBeLessThan(1)
      if (path === '/import' && width === 1440) expect(dimensions.alert).toBeGreaterThan(dimensions.content)
      expect(dimensions.overflow).toBe(false)
      await expectNoAxeViolations(page)
    }
  })
}

for (const width of [320, 375, 1440]) {
  test(`Help body typography is consistent and reflows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/help')
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible()
    const typography = await page.getByRole('main').evaluate((main) => {
      const styles = Array.from(main.querySelectorAll('p:not(.usa-intro), li')).map((element) => {
        const style = getComputedStyle(element)
        return { size: style.fontSize, family: style.fontFamily, lineHeight: style.lineHeight }
      })
      return {
        styles,
        listSpacing: Array.from(main.querySelectorAll('li')).map((element) => {
          const style = getComputedStyle(element)
          return { margin: parseFloat(style.marginTop) + parseFloat(style.marginBottom), size: parseFloat(style.fontSize) }
        }),
        introSize: getComputedStyle(main.querySelector('.usa-intro')!).fontSize,
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    expect(typography.styles.length).toBeGreaterThan(1)
    for (const style of typography.styles) expect(style).toEqual(typography.styles[0])
    for (const spacing of typography.listSpacing) expect(spacing.margin).toBeLessThanOrEqual(spacing.size * 0.25 + 0.1)
    expect(parseFloat(typography.introSize)).toBeGreaterThan(parseFloat(typography.styles[0].size))
    expect(typography.overflow).toBe(false)
    await expectNoAxeViolations(page)
    await page.screenshot({ path: `/tmp/opencode/help-typography-${width}.png`, fullPage: true })
  })
}

test('the help page explains how to give feedback, storage, the check, and the known limits', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Help', exact: true }).click()
  await expect(page).toHaveURL('/help')
  await expect(page).toHaveTitle('Help | Inventory Editor')
  await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeFocused()
  await expect(page.getByRole('link', { name: 'Help', exact: true })).toHaveAttribute('aria-current', 'page')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2 })).toHaveText([
    'Give feedback',
    'Where your catalogs are stored',
    'How your catalog is checked',
    'Known limits',
  ])

  await test.step('where the catalogs are kept', async () => {
    await expect(main.locator('h2:has-text("Where your catalogs are stored") + ul > li')).toHaveText([
      'Catalogs are saved in this browser, on this device—not on a server. Another browser or device cannot access ' +
        'them.',
      'Browser storage is isolated by origin. Other websites you visit in your browser cannot read your saved ' +
        'catalogs.',
      "Browser storage can be lost. Clearing this site's data, removing your browser profile, or closing a private " +
        'browsing session can erase your catalogs. Your browser may also clear stored data when your device runs low ' +
        'on space.',
      "Your catalogs are not backed up anywhere. Export any catalog you can't afford to lose.",
      "You can delete one catalog or all catalogs from the Saved catalogs page. Clearing this site's data in your " +
        'browser settings also removes all catalogs saved here.',
      'Catalogs only leave this browser to be validated and only on request. Validating with “Check with Data.gov” ' +
        'sends your catalog to https://harvest.data.gov/api/v1/validate, which does not store metadata that is sent ' +
        'to it for validation.',
    ])
    await expect(main.getByRole('link', { name: 'Saved catalogs' })).toHaveAttribute('href', '/')
  })

  await test.step('both checks: the advisory one in this browser, and the Data.gov validator', async () => {
    await expect(main.locator('h2:has-text("How your catalog is checked") ~ h3')).toHaveText([
      'Object schema checks',
      'Check with Data.gov',
      'How they differ',
    ])
    const pin = JSON.parse(readFileSync(new URL('../schema/dcat-us.pin.json', import.meta.url), 'utf8'))
    const check = main.locator('h3:has-text("Object schema checks") + p')
    await expect(check).toContainText('The check is advisory.')
    await expect(check).toContainText('DCAT-US 3.0 schema as of')
    await expect(check).toContainText(`GSA/dcat-us commit ${pin.commit.slice(0, 7)}`)
    await expect(check).toContainText('It is not the official Data.gov validator')
    const dataGov = main.locator('h3:has-text("Check with Data.gov") + p')
    await expect(dataGov).toContainText('to the Data.gov validator at harvest.data.gov')
    await expect(dataGov).toContainText('never reports a pass')
  })

  await test.step('known limits and the browsers tested', async () => {
    await expect(main.locator('h2:has-text("Known limits") + ul > li')).toHaveText([
      'DCAT-US 3.0 JSON only. It does not open data.json (DCAT-US 1.1) or JSON-LD files.',
      'Tested with catalogs of up to 3,000 datasets.',
      'Automated tests run in Chromium, the engine in Chrome and Edge. Firefox and Safari are not tested yet.',
    ])
  })

  await test.step('the feedback link opens the GitHub issue form, with a warning and nothing attached', async () => {
    await expect(main).toContainText(
      'Do not paste catalog content, personal information or anything that is not public. Nothing from your ' +
        'catalog is attached.',
    )
    // Exactly the form, with no prefilled fields that could carry catalog content.
    await expect(main.getByRole('link', { name: 'Give feedback on GitHub (external site)' })).toHaveAttribute(
      'href',
      FEEDBACK_URL,
    )
  })

  await expectNoAxeViolations(page)
})

test('the feedback form the link opens exists, and warns against sensitive data', () => {
  const template = new URL(FEEDBACK_URL).searchParams.get('template')
  const form = readFileSync(new URL(`../../.github/ISSUE_TEMPLATE/${template}`, import.meta.url), 'utf8')
  expect(form).toContain('**This issue is public.** Do not paste catalog content, personal information')
  expect(form).toContain('I have not included catalog content, personal information, or anything that is not public.')
})
