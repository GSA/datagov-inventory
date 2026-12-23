import { useState } from 'react'

/** Lists longer than this fold. */
export const FOLD_OVER = 10

/**
 * Whether a list is open. A long one starts folded unless `opened`, and opens whenever `revealOn` changes to a new
 * value: each check's error for the list, so a check never leaves an error folded away.
 */
export function useFold(long: boolean, { revealOn, opened = false }: { revealOn?: unknown; opened?: boolean } = {}) {
  const [open, setOpen] = useState(!long || opened || revealOn !== undefined)
  const [revealed, setRevealed] = useState(revealOn)
  if (revealOn !== revealed) {
    setRevealed(revealOn)
    if (revealOn !== undefined) setOpen(true)
  }
  return { long, open, onToggle: () => setOpen(!open), reveal: () => setOpen(true) }
}
