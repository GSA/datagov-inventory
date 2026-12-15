import { Alert, AlertText } from '@trussworks/react-uswds'
import { Link } from '@tanstack/react-router'

/**
 * Where catalogs are kept, shown on the start, import and Saved catalogs pages on every visit (#32), so it needs no
 * "seen" flag in storage. Below each page's main action, so a phone still shows it first. Catalogs are removed on the
 * Saved catalogs page (#85) or by clearing the browser's site data.
 */
export default function StorageNotice() {
  return (
    <Alert type="info" slim className="margin-y-3 maxw-tablet-lg">
      <AlertText>
        <strong>Where your catalogs are kept:</strong> Catalogs are saved only in this browser, on this device—not on a
        server. Export them to keep a backup. You can delete catalogs from browser storage on the{' '}
        <Link to="/" className="usa-link">
          Saved catalogs
        </Link>{' '}
        page or by clearing this site&apos;s data in your browser settings.{' '}
        <Link to="/help" className="usa-link">
          More about where your catalogs are kept
        </Link>
      </AlertText>
    </Alert>
  )
}
