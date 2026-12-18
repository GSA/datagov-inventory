import { expect, afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import * as matchers from '@testing-library/jest-dom/matchers'

expect.extend(matchers)

// TanStack Router restores scroll on navigation; jsdom does not implement window scrolling.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'scrollTo', { configurable: true, value: () => {} })
}

afterEach(() => {
  cleanup()
})
