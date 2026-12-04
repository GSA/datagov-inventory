import { useCallback, useEffect, useRef, useState } from 'react'
import { assemble } from '../catalog/assemble'
import type { CatalogGraph } from '../catalog/types'
import { checkWithValidatorApi } from './client'
import type { ValidatorApiResult } from './types'

/**
 * The Data.gov validator check of a catalog, with its own state. The result is stale once the catalog changes, since
 * every edit makes a new graph. Leaving cancels the request in flight.
 */
export function useValidatorApiCheck(catalog: CatalogGraph) {
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<{ result: ValidatorApiResult; catalog: CatalogGraph }>()
  const request = useRef<AbortController>(undefined)

  useEffect(() => () => request.current?.abort(), [])

  const check = useCallback(async () => {
    const controller = new AbortController()
    request.current = controller
    setChecking(true)
    try {
      const result = await checkWithValidatorApi(assemble(catalog).output, { signal: controller.signal })
      setChecked({ result, catalog })
      return result
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }, [catalog])

  return { check, checking, result: checked?.result, stale: checked !== undefined && checked.catalog !== catalog }
}
