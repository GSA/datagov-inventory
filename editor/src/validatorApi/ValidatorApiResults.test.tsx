import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ValidatorApiResults } from './ValidatorApiResults'
import type { ValidatorApiResult } from './types'

const checked: Extract<ValidatorApiResult, { outcome: 'checked' }> = {
  outcome: 'checked',
  errors: [],
  warnings: [],
  errorsIncomplete: false,
  warningsIncomplete: false,
}

const region = () => screen.getByRole('region', { name: 'Data.gov validator results' })

describe('ValidatorApiResults', () => {
  it('says no errors were found by the Data.gov validator', () => {
    render(<ValidatorApiResults result={checked} stale={false} />)
    expect(region()).toHaveTextContent('No errors found')
    expect(region()).toHaveTextContent('Checked by the Data.gov validator')
  })

  it('lists each error with its path', () => {
    const errors = [{ path: '$.dataset[0]', message: "'title' is a required property" }]
    render(<ValidatorApiResults result={{ ...checked, errors }} stale={false} />)
    expect(screen.getByRole('heading', { name: 'Fix this error' })).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent("$.dataset[0]: 'title' is a required property")
  })

  it('counts errors in the heading and notes when the list stopped early', () => {
    const errors = [{ message: 'a' }, { message: 'b' }]
    render(<ValidatorApiResults result={{ ...checked, errors, errorsIncomplete: true }} stale={false} />)
    expect(screen.getByRole('heading', { name: 'Fix these 2 errors' })).toBeInTheDocument()
    expect(screen.getByText(/stopped at its limit/)).toBeInTheDocument()
  })

  it('shows warnings without calling the catalog invalid', () => {
    const warnings = [{ recordType: 'dataset', title: 'Air quality', message: 'Spatial value could not be resolved' }]
    render(<ValidatorApiResults result={{ ...checked, warnings }} stale={false} />)
    expect(region()).toHaveTextContent('No errors found')
    expect(screen.getByRole('listitem')).toHaveTextContent('Air quality: Spatial value could not be resolved')
  })

  it("shows the validator's reason when it refused the catalog", () => {
    render(<ValidatorApiResults result={{ outcome: 'refused', message: 'This catalog took too long to check.' }} stale={false} />)
    expect(region()).toHaveTextContent('This catalog took too long to check.')
    expect(region()).not.toHaveTextContent('No errors found')
  })

  it('says validation is unavailable and that editing still works', () => {
    const result = { outcome: 'unavailable', message: 'The Data.gov validator could not be reached. Try again later.' } as const
    render(<ValidatorApiResults result={result} stale={false} />)
    expect(region()).toHaveTextContent('Validation unavailable')
    expect(region()).toHaveTextContent('You can keep editing; your changes are still saved in this browser.')
    expect(region()).not.toHaveTextContent('No errors found')
  })

  it('says when the catalog changed since the check', () => {
    render(<ValidatorApiResults result={checked} stale />)
    expect(region()).toHaveTextContent('Changed since last check')
  })
})
