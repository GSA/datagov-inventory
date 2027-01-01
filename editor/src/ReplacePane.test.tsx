import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { CatalogGraph, CatalogObject } from './catalog/types'
import { CatalogContext, type CatalogContextValue } from './session'
import { ValidationProvider, useValidationContext } from './validation/ValidationContext'
import { ReplacePane } from './ReplacePane'

const object = (
  id: string,
  dcatClass: string,
  properties: Record<string, unknown> = {},
  links: Record<string, string[]> = {},
): CatalogObject => ({ id, dcatClass, properties, links, singleLinks: [] })

/** A catalog holding one dataset, and a distribution for each set of properties. */
function catalogOf(distributions: Record<string, unknown>[], extra: CatalogObject[] = []): CatalogGraph {
  const files = distributions.map((properties, i) => object(`file-${i + 1}`, 'Distribution', { title: `File ${i + 1}`, ...properties }))
  const objects = [
    object('root', 'Catalog', { title: 'Catalog' }, { dataset: ['data'] }),
    object('data', 'Dataset', { title: 'Data' }, { distribution: files.map((file) => file.id) }),
    ...files,
    ...extra,
  ]
  return { rootId: 'root', objects: new Map(objects.map((item) => [item.id, item])) }
}

const oldUrls = (total: number, key = 'downloadURL') =>
  Array.from({ length: total }, (_, i) => ({ [key]: `https://old.agency.gov/${i + 1}.csv` }))

function StaleIds({ ids }: { ids: string[] }) {
  const { getObjectState } = useValidationContext()
  return <output aria-label="Stale objects">{ids.filter((id) => getObjectState(id) === 'stale').join(',')}</output>
}

function renderPane(catalog: CatalogGraph) {
  const updateObjects = vi.fn()
  const user = userEvent.setup()
  render(
    <ValidationProvider>
      <CatalogContext.Provider value={{ updateObjects } as unknown as CatalogContextValue}>
        <ReplacePane catalog={catalog} onClose={() => {}} />
        <StaleIds ids={[...catalog.objects.keys()]} />
      </CatalogContext.Provider>
    </ValidationProvider>,
  )
  const find = async (text: string, replacement = '') => {
    await user.clear(screen.getByLabelText('Find'))
    await user.type(screen.getByLabelText('Find'), text)
    await user.clear(screen.getByLabelText('Replace with'))
    if (replacement) await user.type(screen.getByLabelText('Replace with'), replacement)
    await user.click(screen.getByRole('button', { name: 'Find' }))
  }
  return { user, updateObjects, find }
}

describe('ReplacePane', () => {
  it('lists the matches in groups with their counts', async () => {
    const { find } = renderPane(catalogOf([{ downloadURL: 'https://old.agency.gov/1', accessURL: 'https://old.agency.gov/a' }, { downloadURL: 'https://old.agency.gov/2' }]))
    await find('old.agency.gov')
    expect(screen.getByRole('status')).toHaveTextContent('3 matches in 2 fields')
    expect(screen.getByRole('checkbox', { name: 'Download URL · 2 matches' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Access URL · 1 match' })).toBeChecked()
  })

  it('shows each match as object › field with the value before and after', async () => {
    const { find } = renderPane(catalogOf(oldUrls(1)))
    await find('old.agency.gov', 'data.agency.gov')
    const match = screen.getByRole('checkbox', { name: /File 1 › Download URL/ }).closest('li')!
    expect(within(match).getByText('https://old.agency.gov/1.csv')).toBeInTheDocument()
    expect(within(match).getByText('https://data.agency.gov/1.csv')).toBeInTheDocument()
  })

  it('says how many places use a shared object, and nothing for an unshared one', async () => {
    const publisher = object('publisher', 'Organization', { name: 'Old Agency' })
    const second = object('second', 'Dataset', { title: 'Second' }, { publisher: ['publisher'] })
    const catalog = catalogOf([{ downloadURL: 'https://old.agency.gov/1' }], [publisher, second])
    catalog.objects.get('data')!.links.publisher = ['publisher']
    catalog.objects.get('root')!.links.dataset.push('second')
    const { find } = renderPane(catalog)
    await find('old')
    const shared = screen.getByRole('checkbox', { name: /Old Agency › Name/ }).closest('li')!
    expect(within(shared).getByText('Used in 2 places')).toBeInTheDocument()
    const unshared = screen.getByRole('checkbox', { name: /File 1 › Download URL/ }).closest('li')!
    expect(within(unshared).queryByText(/Used in/)).not.toBeInTheDocument()
  })

  it('says a field would be cleared when the replacement leaves it empty', async () => {
    const { find } = renderPane(catalogOf([{ downloadURL: 'old' }]))
    await find('old')
    const match = screen.getByRole('checkbox', { name: /File 1 › Download URL/ }).closest('li')!
    expect(within(match).getByText(/the field will be removed/)).toBeInTheDocument()
  })

  it('shows the first 200 matches of a group and 200 more each time it is asked', async () => {
    const { user, find } = renderPane(catalogOf(oldUrls(450)))
    await find('old.agency.gov')
    expect(screen.getAllByRole('listitem')).toHaveLength(200)
    await user.click(screen.getByRole('button', { name: 'Show 200 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(400)
    await user.click(screen.getByRole('button', { name: 'Show 50 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(450)
    expect(screen.queryByRole('button', { name: /more$/ })).not.toBeInTheDocument()
  })

  it('leaves out every match of an unchecked group, shown or not', async () => {
    const files = [...oldUrls(250), { accessURL: 'https://old.agency.gov/a' }]
    const { user, find } = renderPane(catalogOf(files))
    await find('old.agency.gov')
    await user.click(screen.getByRole('checkbox', { name: 'Download URL · 250 matches' }))
    await user.click(screen.getByRole('button', { name: 'Replace' }))
    expect(screen.getByRole('heading', { name: 'Replace 1 value in 1 object?' })).toBeInTheDocument()
  })

  it('asks for confirmation with the count, and changes nothing on Cancel', async () => {
    const { user, updateObjects, find } = renderPane(catalogOf(oldUrls(3)))
    await find('old.agency.gov', 'data.agency.gov')
    await user.click(screen.getByRole('button', { name: 'Replace' }))
    expect(screen.getByRole('heading', { name: 'Replace 3 values in 3 objects?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(updateObjects).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: /^Replace 3 values/ })).not.toBeInTheDocument()
  })

  it('installs one graph with only the checked matches changed, and marks those objects stale', async () => {
    const { user, updateObjects, find } = renderPane(catalogOf(oldUrls(3)))
    await find('old.agency.gov', 'data.agency.gov')
    await user.click(screen.getByRole('checkbox', { name: /File 2 › Download URL/ }))
    await user.click(screen.getByRole('button', { name: 'Replace' }))
    await user.click(screen.getByRole('button', { name: 'Replace 2 values' }))
    expect(updateObjects).toHaveBeenCalledTimes(1)
    const changed: CatalogGraph = updateObjects.mock.calls[0][0]
    expect(changed.objects.get('file-1')!.properties.downloadURL).toBe('https://data.agency.gov/1.csv')
    expect(changed.objects.get('file-2')!.properties.downloadURL).toBe('https://old.agency.gov/2.csv')
    expect(changed.objects.get('file-3')!.properties.downloadURL).toBe('https://data.agency.gov/3.csv')
    expect(screen.getByLabelText('Stale objects')).toHaveTextContent('file-1,file-3')
    expect(screen.getByRole('status')).toHaveTextContent('Replaced 2 values in 2 objects.')
  })

  it('says "No matches" and offers no Replace when nothing matches', async () => {
    const { find } = renderPane(catalogOf(oldUrls(2)))
    await find('zzzz')
    expect(screen.getByRole('status')).toHaveTextContent('No matches')
    expect(screen.queryByRole('button', { name: 'Replace' })).not.toBeInTheDocument()
  })

  it('does not list a value that is only in @id or @type', async () => {
    const { find } = renderPane(catalogOf([{ '@id': 'https://old.agency.gov/id' }]))
    await find('old.agency.gov')
    expect(screen.getByRole('status')).toHaveTextContent('No matches')
  })

  it('limits the search to one field or one class', async () => {
    const { user, find } = renderPane(catalogOf([{ downloadURL: 'old', accessURL: 'old' }], [object('other', 'Dataset', { title: 'old' })]))
    await user.selectOptions(screen.getByLabelText('In field'), 'Access URL')
    await find('old')
    expect(screen.getByRole('status')).toHaveTextContent('1 match in 1 field')
    await user.selectOptions(screen.getByLabelText('In field'), 'All fields')
    await user.selectOptions(screen.getByLabelText('In class'), 'Distribution')
    await user.click(screen.getByRole('button', { name: 'Find' }))
    expect(screen.getByRole('status')).toHaveTextContent('2 matches in 2 fields')
  })
})
