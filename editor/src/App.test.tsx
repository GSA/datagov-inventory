import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App'

const { listCatalogs } = vi.hoisted(() => ({ listCatalogs: vi.fn() }))

vi.mock('./storage/IndexedDbCatalogRepository', () => ({
  IndexedDbCatalogRepository: class {
    listCatalogs = listCatalogs
    isWaitingForAnotherTab = () => false
    subscribeToWaitingForAnotherTab = () => () => {}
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
})
