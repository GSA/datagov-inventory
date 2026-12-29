import type { ReactNode } from 'react'
import { count as formatCount } from './tree'

export type HeadingLevel = 'h2' | 'h3' | 'h4' | 'h5'

interface FoldProps {
  /** The list's id, which the toggle controls. */
  id: string
  level: HeadingLevel
  title: ReactNode
  /** Shown beside the title of a long list, so a folded one still says how much it holds. */
  count?: number
  long: boolean
  open: boolean
  onToggle: () => void
  headingClassName?: string
  /** Shown under the heading even when the list is folded: its help and error. */
  details?: ReactNode
  children: ReactNode
}

/**
 * A list under its heading. A short one keeps a plain heading, since a toggle there only adds clicks. A long one's
 * heading is a USWDS accordion button. Custom, since the trussworks Accordion keeps its own state and so cannot open
 * on an error, and it puts the content straight under the heading, where a field's help and error must stay in view.
 */
export function Fold({ id, level: Heading, title, count, long, open, onToggle, headingClassName = '', details, children }: FoldProps) {
  if (!long) {
    return (
      <>
        <Heading className={headingClassName}>{title}</Heading>
        {details}
        {children}
      </>
    )
  }
  return (
    <>
      <Heading className={`usa-accordion__heading ${headingClassName}`}>
        <button type="button" className="usa-accordion__button" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          {title}
          {count !== undefined && <span className="text-normal">{` · ${formatCount(count)}`}</span>}
        </button>
      </Heading>
      {details}
      <div id={id} hidden={!open}>
        {children}
      </div>
    </>
  )
}
