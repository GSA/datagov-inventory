import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ValidationResults } from './ValidationResults'

const check = { totalErrors: 6, errorSummary: { Dataset: 4, Contact: 2 }, timestamp: 1 }
const errorObjects = [
  { objectId: 'a', label: 'Annual report', objectType: 'Dataset', errors: 4 },
  { objectId: 'b', label: 'Inventory support', objectType: 'Contact', errors: 2 },
]
const requiredObjects = [
  { objectId: 'a', label: 'Annual report', objectType: 'Dataset', fields: ['Description', 'Publisher'] },
  { objectId: 'b', label: 'Inventory support', objectType: 'Contact', fields: ['Email'] },
]
const props = { id: 'results', check, stale: false, errorObjects, requiredObjects, onNavigateToObject: () => {} }
/** The heading a sighted user sees: the hidden one of the two stacked headings only holds the space. */
const shownHeading = () => document.querySelector('h3 > :not(.stacked-labels__off)')

describe('ValidationResults', () => {
  it('shows the Show radio group with counts, and all errors when that is chosen', () => {
    render(<ValidationResults {...props} filter="all" onFilterChange={() => {}} />)

    expect(screen.getByRole('group', { name: 'Show' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'All errors (6)' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Missing required fields (3)' })).not.toBeChecked()
    expect(shownHeading()).toHaveTextContent('Fix these 6 errors in the catalog')
  })

  it('shows only the missing required fields when that is chosen', () => {
    render(<ValidationResults {...props} filter="required" onFilterChange={() => {}} />)

    expect(screen.getByRole('radio', { name: 'Missing required fields (3)' })).toBeChecked()
    expect(screen.getByText(/^Only missing required fields are shown\./)).toBeInTheDocument()
    expect(shownHeading()).toHaveTextContent('Fill in these 3 required fields')
  })

  it('says no required fields are missing, with the error count still visible', () => {
    render(<ValidationResults {...props} requiredObjects={[]} filter="required" onFilterChange={() => {}} />)

    expect(shownHeading()).toHaveTextContent('No required fields missing')
    expect(screen.getByRole('radio', { name: 'All errors (6)' })).toBeInTheDocument()
  })

  it('reports the choice and keeps focus on the radio', async () => {
    const onFilterChange = vi.fn()
    render(<ValidationResults {...props} filter="all" onFilterChange={onFilterChange} />)
    const radio = screen.getByRole('radio', { name: 'Missing required fields (3)' })

    await userEvent.click(radio)

    expect(onFilterChange).toHaveBeenCalledWith('required')
    expect(radio).toHaveFocus()
  })

  it('announces how many are shown, politely and without the list', () => {
    const { rerender } = render(<ValidationResults {...props} filter="required" onFilterChange={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('3 missing required fields shown')

    rerender(<ValidationResults {...props} filter="all" onFilterChange={() => {}} />)
    expect(screen.getByRole('status')).toHaveTextContent('6 errors shown')
  })

  it('says the catalog has changed in both views', () => {
    const { rerender } = render(<ValidationResults {...props} stale filter="all" onFilterChange={() => {}} />)
    expect(shownHeading()).toHaveTextContent('The catalog has changed since this check')

    rerender(<ValidationResults {...props} stale filter="required" onFilterChange={() => {}} />)
    expect(shownHeading()).toHaveTextContent('The catalog has changed since this check')
  })

  it('has a results heading that can take focus', () => {
    render(<ValidationResults {...props} filter="all" onFilterChange={() => {}} />)

    const heading = screen.getByRole('heading', { level: 2, name: 'Catalog validation results' })
    expect(heading).toHaveAttribute('id', 'results-heading')
    expect(heading).toHaveAttribute('tabindex', '-1')
  })
})
