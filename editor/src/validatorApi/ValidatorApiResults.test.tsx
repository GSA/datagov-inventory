import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ValidatorApiResults } from './ValidatorApiResults'
import { RATE_LIMITED_MESSAGE, SERVER_ERROR_MESSAGE, TIMED_OUT_MESSAGE, UNREACHABLE_MESSAGE } from './client'
import type { ValidatorApiResult } from './types'

const checked: Extract<ValidatorApiResult, { outcome: 'checked' }> = {
  outcome: 'checked',
  errors: [],
  warnings: [],
  errorsIncomplete: false,
  warningsIncomplete: false,
}

const region = () => screen.getByRole('region', { name: 'Data.gov validator results' })
const many = <T,>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i))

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

  it('folds more than 10 warnings under their count', async () => {
    const warnings = many(11, (i) => ({ recordType: 'dataset', title: `Dataset ${i}`, message: 'Spatial value could not be resolved' }))
    render(<ValidatorApiResults result={{ ...checked, warnings }} stale={false} />)
    const toggle = screen.getByRole('button', { name: '11 warnings' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Dataset 0:')).not.toBeVisible()

    await userEvent.click(toggle)
    expect(screen.getAllByRole('listitem')).toHaveLength(11)
  })

  it('never folds errors, so none is hidden', () => {
    const errors = many(11, (i) => ({ path: `$.dataset[${i}]`, message: "'title' is a required property" }))
    render(<ValidatorApiResults result={{ ...checked, errors }} stale={false} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(11)
  })

  it("shows the validator's reason when it refused the catalog", () => {
    render(<ValidatorApiResults result={{ outcome: 'refused', message: 'This catalog took too long to check.' }} stale={false} />)
    expect(region()).toHaveTextContent('This catalog took too long to check.')
    expect(region()).not.toHaveTextContent('No errors found')
  })

  it.each([
    ['rate-limited', 'Too many checks', RATE_LIMITED_MESSAGE],
    ['busy', 'Validator busy', 'The validator is busy with another large catalog. Please try again in a minute.'],
    ['server-error', 'Validator unavailable', SERVER_ERROR_MESSAGE],
    ['unreachable', 'Could not connect', UNREACHABLE_MESSAGE],
    ['timed-out', 'Check timed out', TIMED_OUT_MESSAGE],
  ] as const)('says why the check failed when %s, and that editing still works', (reason, heading, message) => {
    render(<ValidatorApiResults result={{ outcome: 'unavailable', reason, message }} stale={false} />)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(region()).toHaveTextContent(message)
    expect(region()).toHaveTextContent('You can keep editing; your changes are still saved in this browser.')
    expect(region()).not.toHaveTextContent('No errors found')
  })

  it('says when the catalog changed since the check', () => {
    render(<ValidatorApiResults result={checked} stale />)
    expect(region()).toHaveTextContent('Changed since last check')
  })
})
