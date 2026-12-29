import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import App from './App'

const { listCatalogs } = vi.hoisted(() => ({ listCatalogs: vi.fn() }))

vi.mock('./storage/IndexedDbCatalogRepository', () => ({
  IndexedDbCatalogRepository: class {
    listCatalogs = listCatalogs
    isStorageOpenDelayed = () => false
    subscribeToStorageOpenDelay = () => () => {}
  },
}))

describe('App', () => {
  it('opens on the start page, with the government banner and a way to import', async () => {
    let finishListing!: (catalogs: []) => void
    listCatalogs.mockReturnValue(new Promise<[]>((resolve) => { finishListing = resolve }))
    render(<App />)
    expect(await screen.findByRole('link', { name: 'Add a catalog' })).toHaveAttribute('href', '/import')
    expect(screen.getByText('Checking this browser for saved catalogs…')).toBeInTheDocument()
    finishListing([])
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Edit your DCAT-US 3.0 catalog in this browser' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/An official website of the United States government/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Import your catalog' })).toHaveAttribute('href', '/import')
    expect(screen.getByRole('link', { name: 'Saved catalogs' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help')
  })

  it('shows the GSA seal and the powered-by wording in the footer', async () => {
    listCatalogs.mockResolvedValue([])
    render(<App />)
    const footer = await screen.findByRole('contentinfo')
    expect(footer).toHaveTextContent('inventory.data.gov')
    expect(footer).toHaveTextContent('Powered by the U.S. General Services Administration')
    expect(footer).not.toHaveTextContent(/An official website of the (U\.S\. )?General Services Administration/i)
    expect(footer).not.toHaveTextContent(/Technology Transformation Services/i)
    expect(within(footer).getByRole('img', { name: 'GSA seal' })).toHaveAttribute('src', '/gsa-seal-white.svg')
  })

  it('links the footer to the required GSA pages and USA.gov', async () => {
    listCatalogs.mockResolvedValue([])
    render(<App />)
    const links = within(await screen.findByRole('navigation', { name: 'Important links' }))
    const requiredLinks = [
      ['About GSA', 'https://www.gsa.gov/about-gsa'],
      ['Accessibility statement', 'https://www.gsa.gov/website-information/accessibility-statement'],
      ['FOIA requests', 'https://www.gsa.gov/reference/freedom-of-information-act-foia'],
      ['No FEAR Act data', 'https://www.gsa.gov/reference/civil-rights-programs/the-no-fear-act'],
      ['Office of the Inspector General', 'https://www.gsaig.gov'],
      ['Performance reports', 'https://www.gsa.gov/about-gsa/newsroom/budget-and-performance'],
      ['Privacy policy', 'https://www.gsa.gov/website-information/website-policies#privacy'],
    ]
    expect(links.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual(
      requiredLinks,
    )
    expect(screen.getByText('Looking for U.S. government information and services?')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Visit USA.gov' })).toHaveAttribute('href', 'https://www.usa.gov/')
  })
})
