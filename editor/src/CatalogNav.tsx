import { useState, type ComponentProps } from 'react'
import { Button, ButtonGroup } from '@trussworks/react-uswds'
import { CatalogTree } from './CatalogTree'
import { TypeList } from './TypeList'

type View = 'structure' | 'type'

const views: { view: View; label: string }[] = [
  { view: 'structure', label: 'By catalog structure' },
  { view: 'type', label: 'By type' },
]

/**
 * The catalog's two views, as a switch above the filter. USWDS has no tab bar, so this is a custom control: a
 * segmented group of buttons, the open one `aria-pressed`, each view keeping to its own filter and state.
 */
export function CatalogNav(props: ComponentProps<typeof CatalogTree>) {
  const [view, setView] = useState<View>('structure')
  return (
    <>
      <ButtonGroup type="segmented" aria-label="View catalog contents" className="catalog-views">
        {views.map((item) => (
          <Button
            key={item.view}
            type="button"
            base={view !== item.view}
            aria-pressed={view === item.view}
            onClick={() => setView(item.view)}
          >
            {item.label}
          </Button>
        ))}
      </ButtonGroup>
      {view === 'structure' ? <CatalogTree {...props} /> : <TypeList catalog={props.catalog} pathFor={props.pathFor} selectedId={props.selectedId} />}
    </>
  )
}
