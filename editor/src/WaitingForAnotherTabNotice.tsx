import { useEffect, useState } from 'react'
import { Alert, AlertText } from '@trussworks/react-uswds'

/** Asks the user to close the other tab while browser storage waits for it. */
export function WaitingForAnotherTabNotice({ waiting }: { waiting: boolean }) {
  // Shown after mount, so the status region exists before its text and screen readers announce it.
  const [shown, setShown] = useState(false)
  useEffect(() => setShown(waiting), [waiting])
  return (
    <div role="status">
      {shown && (
        <Alert type="warning" slim className="margin-top-2 maxw-tablet-lg">
          <AlertText>
            This is taking longer than usual. If the Inventory Editor is open in another tab or window, close or reload
            it, and this page will finish loading. The catalogs saved in this browser have not been changed.
          </AlertText>
        </Alert>
      )}
    </div>
  )
}
