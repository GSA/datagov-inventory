import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { CatalogGraph } from '../catalog/types'
import type { CatalogValidationResult } from './types'
import { useRequiredFieldsCheck } from './useRequiredFieldsCheck'

const validateCatalog = vi.fn<(catalog: CatalogGraph) => Promise<CatalogValidationResult>>()
vi.mock('./useValidationWorker', () => ({ useValidationWorker: () => ({ isReady: true, validateCatalog }) }))

const catalog = {} as CatalogGraph
const result = {
  valid: false,
  totalErrors: 2,
  errorSummary: { Dataset: 2 },
  timestamp: 7,
  schemaVersion: '3.0.0',
  objectResults: [
    {
      objectId: 'a',
      objectType: 'Dataset',
      occurrences: 1,
      valid: false,
      timestamp: 7,
      schemaVersion: '3.0.0',
      errors: [
        { field: 'Title', message: 'Title is required', type: 'required', severity: 'error', instancePath: '', schemaPath: '' },
        { field: 'Issued', message: 'is not in an accepted form', type: 'anyOf', severity: 'error', instancePath: '/issued', schemaPath: '' },
      ],
    },
  ],
} satisfies CatalogValidationResult

describe('useRequiredFieldsCheck', () => {
  it('checks the catalog and keeps each object missing a required field', async () => {
    validateCatalog.mockResolvedValue(result)
    const { result: hook } = renderHook(() => useRequiredFieldsCheck(catalog))

    await act(() => hook.current.check())

    expect(validateCatalog).toHaveBeenCalledWith(catalog)
    expect(hook.current.missing).toEqual([{ objectId: 'a', objectType: 'Dataset', fields: ['Title'] }])
    expect(hook.current.timestamp).toBe(7)
    expect(hook.current.stale).toBe(false)
  })

  it('is checking until the check ends', async () => {
    let finish!: (value: CatalogValidationResult) => void
    validateCatalog.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { result: hook } = renderHook(() => useRequiredFieldsCheck(catalog))

    let pending!: Promise<unknown>
    act(() => {
      pending = hook.current.check()
    })
    expect(hook.current.checking).toBe(true)

    await act(async () => {
      finish(result)
      await pending
    })
    expect(hook.current.checking).toBe(false)
  })

  it('is stale once the catalog changes', async () => {
    validateCatalog.mockResolvedValue(result)
    const { result: hook, rerender } = renderHook(({ graph }) => useRequiredFieldsCheck(graph), {
      initialProps: { graph: catalog },
    })

    await act(() => hook.current.check())
    rerender({ graph: {} as CatalogGraph })

    expect(hook.current.stale).toBe(true)
  })

  it('stops checking when the check fails', async () => {
    validateCatalog.mockRejectedValue(new Error('Worker not ready'))
    const { result: hook } = renderHook(() => useRequiredFieldsCheck(catalog))

    await act(() => expect(hook.current.check()).rejects.toThrow('Worker not ready'))

    expect(hook.current.checking).toBe(false)
    expect(hook.current.missing).toBeUndefined()
  })
})
