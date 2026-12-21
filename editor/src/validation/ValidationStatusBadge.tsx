import type { ValidationState } from './types'

interface ValidationStatusBadgeProps {
  state: ValidationState
  errorCount?: number
}

export function ValidationStatusBadge({ state, errorCount }: ValidationStatusBadgeProps) {
  const getLabel = () => {
    switch (state) {
      case 'idle':
        return 'Not checked'
      case 'validating':
        return 'Checking schema...'
      case 'valid':
        return 'No schema errors'
      case 'invalid':
        return errorCount ? `${errorCount} ${errorCount === 1 ? 'schema error' : 'schema errors'}` : 'Schema errors found'
      case 'stale':
        return 'Schema check pending'
      default:
        return 'Unknown'
    }
  }

  // Before the first automatic check, keep the status available to screen readers
  // so subsequent schema-check results are announced.
  const getClassName = () => {
    return state === 'idle' ? 'usa-sr-only' : `validation-badge validation-badge--${state}`
  }

  const getIcon = () => {
    switch (state) {
      case 'valid':
        return '✓'
      case 'invalid':
        return '✕'
      case 'stale':
        return '⚠'
      default:
        return null
    }
  }

  return (
    <span className={getClassName()} role="status" aria-label={`Schema check status: ${getLabel()}`}>
      {getIcon() && (
        <span className="validation-badge__icon" aria-hidden="true">
          {getIcon()}
        </span>
      )}
      <span className="validation-badge__label">{getLabel()}</span>
    </span>
  )
}
