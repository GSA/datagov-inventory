import { useEffect, useState } from 'react'
import { Alert, AlertText } from '@trussworks/react-uswds'

/** Explains a delay while browser storage opens. */
export function StorageOpenDelayNotice({ delayed }: { delayed: boolean }) {
  // Shown after mount, so the status region exists before its text and screen readers announce it.
  const [shown, setShown] = useState(false)
  useEffect(() => setShown(delayed), [delayed])
  return (
    <div role="status">
      {shown && (
        <Alert type="warning" slim className="margin-top-2 maxw-tablet-lg">
          <AlertText>
            Browser storage is taking longer than usual to open. If the Inventory Editor is open elsewhere, close or
            reload that page. Your saved catalogs have not been changed.
          </AlertText>
        </Alert>
      )}
    </div>
  )
}
