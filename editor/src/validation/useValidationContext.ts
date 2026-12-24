import { useContext, useEffect } from 'react'
import { ValidationContext } from './context'

export function useValidationContext() {
  const context = useContext(ValidationContext)
  if (!context) {
    throw new Error('useValidationContext must be used within ValidationProvider')
  }
  return context
}

export function useMarkStaleOnChange(objectId: string) {
  const { markStale } = useValidationContext()

  useEffect(() => {
    markStale(objectId)
  }, [objectId, markStale])
}
