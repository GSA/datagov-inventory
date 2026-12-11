import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StorageOpenDelayNotice } from './StorageOpenDelayNotice'

describe('StorageOpenDelayNotice', () => {
  it('shows the storage delay only while storage opening is delayed', () => {
    const { rerender } = render(<StorageOpenDelayNotice delayed={false} />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    rerender(<StorageOpenDelayNotice delayed />)
    expect(screen.getByRole('status')).toHaveTextContent(/Browser storage is taking longer than usual to open/)
    expect(screen.getByRole('status')).toHaveTextContent(/open elsewhere, close or reload that page/)

    rerender(<StorageOpenDelayNotice delayed={false} />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('shows the notice when mounted while storage opening is already delayed', () => {
    render(<StorageOpenDelayNotice delayed />)
    expect(screen.getByRole('status')).toHaveTextContent(/Browser storage is taking longer than usual to open/)
  })
})
