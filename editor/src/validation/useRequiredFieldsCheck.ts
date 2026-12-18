import { useCallback, useState } from 'react'
import type { CatalogGraph } from '../catalog/types'
import { missingRequiredFields, type MissingRequired } from './requiredFields'
import { useValidationWorker } from './useValidationWorker'

/**
 * Which required fields the catalog is missing, from its own in-browser check, apart from "Validate catalog", whose
 * summary lists every error. The result is stale once the catalog changes, since every edit makes a new graph.
 */
export function useRequiredFieldsCheck(catalog: CatalogGraph) {
  const { validateCatalog, isReady } = useValidationWorker()
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<{ missing: MissingRequired[]; timestamp: number; catalog: CatalogGraph }>()

  const check = useCallback(async () => {
    setChecking(true)
    try {
      const result = await validateCatalog(catalog)
      const missing = missingRequiredFields(result)
      setChecked({ missing, timestamp: result.timestamp, catalog })
      return missing
    } finally {
      setChecking(false)
    }
  }, [catalog, validateCatalog])

  return {
    check,
    checking,
    isReady,
    missing: checked?.missing,
    timestamp: checked?.timestamp,
    stale: checked !== undefined && checked.catalog !== catalog,
  }
}
