import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MissingRequiredFields } from './MissingRequiredFields'

const objects = [
  { objectId: 'a', label: 'Air quality', objectType: 'Dataset', fields: ['Title', 'Description'] },
  { objectId: 'b', label: 'Air Quality Team', objectType: 'Kind', fields: ['Full name'] },
]
/** The heading a sighted user sees: the hidden one of the two stacked headings only holds the space. */
const shownHeading = () => document.querySelector('h2 > :not(.stacked-labels__off)')

describe('MissingRequiredFields', () => {
  it('lists the missing fields by class, with a link to each object, and the advisory note', async () => {
    const onNavigateToObject = vi.fn()
    render(
      <MissingRequiredFields id="required" timestamp={1} stale={false} objects={objects} onNavigateToObject={onNavigateToObject} />,
    )

    expect(shownHeading()).toHaveTextContent('Fill in these 3 required fields')
    const region = document.getElementById('required')!
    expect(region).toHaveTextContent('2 Dataset fields')
    expect(region).toHaveTextContent('1 Contact field')
    expect(region).toHaveTextContent('Air quality: Title, Description')
    expect(screen.getByRole('note')).toHaveTextContent('not the official Data.gov validator')

    await userEvent.click(screen.getByRole('button', { name: 'Air Quality Team' }))
    expect(onNavigateToObject).toHaveBeenCalledWith('b')
  })

  it('says one field in the singular', () => {
    render(<MissingRequiredFields id="required" timestamp={1} stale={false} objects={[objects[1]]} onNavigateToObject={() => {}} />)
    expect(shownHeading()).toHaveTextContent('Fill in this required field')
  })

  it('says when no required field is missing', () => {
    render(<MissingRequiredFields id="required" timestamp={1} stale={false} objects={[]} onNavigateToObject={() => {}} />)
    expect(shownHeading()).toHaveTextContent('No required fields missing')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('folds a class with more than 10 objects', () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ objectId: `d${i}`, label: `Dataset ${i}`, objectType: 'Dataset', fields: ['Title'] }))
    render(
      <MissingRequiredFields id="required" timestamp={1} stale={false} objects={[...many, objects[1]]} onNavigateToObject={() => {}} />,
    )

    expect(screen.getByRole('button', { name: '11 Dataset fields' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: '1 Contact field' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('says when the catalog has changed since the check', () => {
    render(<MissingRequiredFields id="required" timestamp={1} stale objects={objects} onNavigateToObject={() => {}} />)
    expect(shownHeading()).toHaveTextContent('The catalog has changed since this check')
  })
})
