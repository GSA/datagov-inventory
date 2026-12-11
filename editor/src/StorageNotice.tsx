import { Alert, AlertText } from '@trussworks/react-uswds'
import { Link } from '@tanstack/react-router'

/**
 * The shared privacy reminder on Start and Import (#32).
 * Detailed storage, backup and deletion instructions live on Help, not in the task flow.
 */
export default function StorageNotice({ className = '' }: { className?: string }) {
  const helpLink = (
    <Link to="/help" hash="catalog-storage" state={{ focus: 'catalog-storage' }} className="usa-link">
      More about catalog storage
    </Link>
  )
  return (
    <Alert type="info" slim className={`margin-y-3 width-full ${className}`}>
      <AlertText>
        Your catalogs are saved only in this browser, on this device.{' '}
        They aren&apos;t uploaded when you import them.{' '}
        {helpLink}
      </AlertText>
    </Alert>
  )
}
