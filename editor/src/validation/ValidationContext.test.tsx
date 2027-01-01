import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { ValidationProvider, useValidationContext } from './ValidationContext'

const wrapper = ({ children }: { children: ReactNode }) => <ValidationProvider>{children}</ValidationProvider>

describe('markStaleMany', () => {
  it('marks every given object stale', () => {
    const { result } = renderHook(() => useValidationContext(), { wrapper })
    act(() => result.current.markStaleMany(['a', 'b']))
    expect(result.current.getObjectState('a')).toBe('stale')
    expect(result.current.getObjectState('b')).toBe('stale')
    expect(result.current.getObjectState('c')).toBe('idle')
  })

  it('keeps objects already stale', () => {
    const { result } = renderHook(() => useValidationContext(), { wrapper })
    act(() => result.current.markStale('a'))
    act(() => result.current.markStaleMany(['b']))
    expect(result.current.getObjectState('a')).toBe('stale')
    expect(result.current.getObjectState('b')).toBe('stale')
  })

  it('updates the stale set once, however many objects', () => {
    const { result } = renderHook(() => useValidationContext(), { wrapper })
    const before = result.current.staleObjects
    act(() => result.current.markStaleMany(Array.from({ length: 1_000 }, (_, i) => `object-${i}`)))
    expect(result.current.staleObjects).not.toBe(before)
    expect(result.current.staleObjects.size).toBe(1_000)
  })
})
