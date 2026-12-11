import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Fold } from './Fold'
import { FOLD_OVER, useFold } from './useFold'

type Error_ = { message: string }

function Keywords({ length, error, opened }: { length: number; error?: Error_; opened?: boolean }) {
  const fold = useFold(length > FOLD_OVER, { revealOn: error, opened })
  return (
    <section aria-labelledby="keyword-heading">
      <Fold
        {...fold}
        id="keyword-list"
        level="h3"
        count={length}
        title={<span id="keyword-heading">Keyword</span>}
        details={error && <p>{error.message}</p>}
      >
        <ul>
          {Array.from({ length }, (_, i) => (
            <li key={i}>keyword {i + 1}</li>
          ))}
        </ul>
      </Fold>
    </section>
  )
}

const list = () => document.getElementById('keyword-list')!

describe('Fold', () => {
  it('leaves a list of 10 as it is, with no toggle or count', () => {
    render(<Keywords length={FOLD_OVER} />)
    expect(screen.getByRole('heading', { name: 'Keyword' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
  })

  it('folds a longer list under a toggle that says how many it holds', () => {
    render(<Keywords length={42} />)
    const toggle = screen.getByRole('button', { name: 'Keyword · 42' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'keyword-list')
    expect(toggle).toHaveClass('usa-accordion__button')
    expect(list()).not.toBeVisible()
    // The section is still named by its label alone.
    expect(screen.getByRole('region')).toHaveAccessibleName('Keyword')
  })

  it('opens and folds with Enter and Space, like a USWDS accordion', async () => {
    render(<Keywords length={42} />)
    const toggle = screen.getByRole('button', { name: 'Keyword · 42' })
    toggle.focus()
    await userEvent.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(list()).toBeVisible()
    await userEvent.keyboard(' ')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(list()).not.toBeVisible()
  })

  it('starts open when the list has an error', () => {
    render(<Keywords length={42} error={{ message: 'must not be empty' }} />)
    expect(screen.getByRole('button', { name: 'Keyword · 42' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('opens on each check that finds an error, even after the user folds it', async () => {
    const { rerender } = render(<Keywords length={42} />)
    const toggle = screen.getByRole('button', { name: 'Keyword · 42' })

    rerender(<Keywords length={42} error={{ message: 'must not be empty' }} />)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    rerender(<Keywords length={42} error={{ message: 'must not be empty' }} />)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('stays as the user left it while the same check is shown', async () => {
    const error = { message: 'must not be empty' }
    const { rerender } = render(<Keywords length={42} error={error} />)
    const toggle = screen.getByRole('button', { name: 'Keyword · 42' })
    await userEvent.click(toggle)
    rerender(<Keywords length={42} error={error} />)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('starts open when asked to, for a row that focus is going to', () => {
    render(<Keywords length={42} opened />)
    expect(screen.getByRole('button', { name: 'Keyword · 42' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('keeps details in view when folded', async () => {
    render(<Keywords length={42} error={{ message: 'must not be empty' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Keyword · 42' }))
    expect(list()).not.toBeVisible()
    expect(screen.getByText('must not be empty')).toBeVisible()
  })
})
