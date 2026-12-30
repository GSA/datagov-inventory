import { useCallback, useEffect, useRef, useState } from 'react'
import { assemble } from '../catalog/assemble'
import type { CatalogGraph } from '../catalog/types'
import { checkWithValidatorApi } from './client'
import type { ValidatorApiResult } from './types'

/** The validator's rate limit lifts about a minute after the last request, so checking sooner only extends it. */
export const RATE_LIMIT_COOLDOWN_MS = 60_000

/**
 * The Data.gov validator check of a catalog, with its own state. The result is stale once the catalog changes, since
 * every edit makes a new graph. Leaving cancels the request in flight.
 */
export function useValidatorApiCheck(catalog: CatalogGraph) {
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<{ result: ValidatorApiResult; catalog: CatalogGraph }>()
  const [coolingDown, setCoolingDown] = useState(false)
  const request = useRef<AbortController>(undefined)
  const cooldown = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(
    () => () => {
      request.current?.abort()
      clearTimeout(cooldown.current)
    },
    [],
  )

  const check = useCallback(async () => {
    const controller = new AbortController()
    request.current = controller
    setChecking(true)
    try {
      const result = await checkWithValidatorApi(assemble(catalog).output, { signal: controller.signal })
      setChecked({ result, catalog })
      if (result.outcome === 'unavailable' && result.reason === 'rate-limited') {
        setCoolingDown(true)
        cooldown.current = setTimeout(() => setCoolingDown(false), RATE_LIMIT_COOLDOWN_MS)
      }
      return result
    } finally {
      if (!controller.signal.aborted) setChecking(false)
    }
  }, [catalog])

  return {
    check,
    checking,
    coolingDown,
    result: checked?.result,
    stale: checked !== undefined && checked.catalog !== catalog,
  }
}
