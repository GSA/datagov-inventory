import { Alert, AlertText } from '@trussworks/react-uswds'
import { Link } from '@tanstack/react-router'

export default function StorageNotice({ text, className = '' }: { text: string; className?: string }) {
  const helpLink = (
    <Link to="/help" hash="catalog-storage" state={{ focus: 'catalog-storage' }} className="usa-link">
      More about catalog storage
    </Link>
  )
  return (
    <Alert type="info" slim className={`margin-y-3 width-full ${className}`}>
      <AlertText>
        {text}{' '}
        {helpLink}
      </AlertText>
    </Alert>
  )
}
