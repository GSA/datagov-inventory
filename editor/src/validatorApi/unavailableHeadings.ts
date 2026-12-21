import type { UnavailableReason } from './types'

export const UNAVAILABLE_HEADINGS: Record<UnavailableReason, string> = {
  'rate-limited': 'Too many checks',
  busy: 'Validator busy',
  'server-error': 'Validator unavailable',
  unreachable: 'Could not connect',
  'timed-out': 'Check timed out',
}
