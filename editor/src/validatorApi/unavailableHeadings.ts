import type { UnavailableReason } from './types'

export const UNAVAILABLE_HEADINGS: Record<UnavailableReason, string> = {
  'rate-limited': 'Too many checks',
  busy: 'Validator busy',
  'server-error': 'Validator unavailable',
  unreachable: 'Could not connect',
  'timed-out': 'Check timed out',
}

export const UNAVAILABLE_STATUSES: Record<UnavailableReason, string> = {
  'rate-limited': 'Data.gov validator: too many checks. Try again in a minute.',
  busy: 'Data.gov validator: busy. Try again in a minute.',
  'server-error': 'Data.gov validator: down or having a problem. Try again later.',
  unreachable: 'Data.gov validator: could not connect. Check your internet connection.',
  'timed-out': 'Data.gov validator: took too long to answer. Try again later.',
}
