import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { WaitingForAnotherTabNotice } from './WaitingForAnotherTabNotice'

describe('WaitingForAnotherTabNotice', () => {
  it('asks the user to close the other tab only while storage waits for it', () => {
    const { rerender } = render(<WaitingForAnotherTabNotice waiting={false} />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    rerender(<WaitingForAnotherTabNotice waiting />)
    expect(screen.getByRole('status')).toHaveTextContent(/another tab or window, close or reload it/)

    rerender(<WaitingForAnotherTabNotice waiting={false} />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows the notice when mounted while storage is already waiting', () => {
    render(<WaitingForAnotherTabNotice waiting />)
    expect(screen.getByRole('status')).toHaveTextContent(/another tab or window/)
  })
})
