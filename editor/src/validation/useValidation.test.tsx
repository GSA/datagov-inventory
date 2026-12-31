import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { CatalogGraph } from '../catalog/types'
import type { CatalogValidationResult } from './types'
import { ValidationProvider } from './ValidationContext'
import { useValidation } from './useValidation'

const validateCatalogWorker = vi.fn<(catalog: CatalogGraph) => Promise<CatalogValidationResult>>()
vi.mock('./useValidationWorker', () => ({ useValidationWorker: () => ({ isReady: true, validateCatalog: validateCatalogWorker }) }))

const catalog = {} as CatalogGraph
vi.mock('../session', () => ({ useCatalog: () => ({ open: { id: 'workspace', catalog } }) }))

const error = (type: string, field: string) => ({ field, message: '', type, severity: 'error' as const, instancePath: '', schemaPath: '' })
const resultOf = (errors: ReturnType<typeof error>[]): CatalogValidationResult => ({
  valid: false,
  totalErrors: errors.length,
  errorSummary: { Dataset: errors.length },
  timestamp: 7,
  schemaVersion: '3.0.0',
  objectResults: [{ objectId: 'a', objectType: 'Dataset', valid: false, timestamp: 7, schemaVersion: '3.0.0', errors }],
})
const wrapper = ({ children }: { children: ReactNode }) => <ValidationProvider>{children}</ValidationProvider>

describe('useValidation', () => {
  it('keeps the missing required fields of the same run on the catalog summary', async () => {
    validateCatalogWorker.mockResolvedValue(resultOf([error('required', 'Title'), error('anyOf', 'Issued')]))
    const { result } = renderHook(() => useValidation(), { wrapper })

    await act(() => result.current.validateCatalog())

    expect(validateCatalogWorker).toHaveBeenCalledTimes(1)
    expect(result.current.catalogSummary?.totalErrors).toBe(2)
    expect(result.current.catalogSummary?.missingRequired).toEqual([{ objectId: 'a', objectType: 'Dataset', fields: ['Title'] }])
  })

  it('keeps none when only other errors exist', async () => {
    validateCatalogWorker.mockResolvedValue(resultOf([error('anyOf', 'Issued')]))
    const { result } = renderHook(() => useValidation(), { wrapper })

    await act(() => result.current.validateCatalog())

    expect(result.current.catalogSummary?.missingRequired).toEqual([])
  })
})
