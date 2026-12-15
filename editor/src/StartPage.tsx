import { Link } from '@tanstack/react-router'
import StorageNotice from './StorageNotice'

/** First-run content: what the editor is for and how to add the first catalog. */
export default function StartPage() {
  return (
    <>
      <h1 tabIndex={-1}>Edit your DCAT-US 3.0 catalog in this browser</h1>
      <p className="usa-intro">
        Open your organization&apos;s catalog, review its datasets, and download a file ready for Data.gov to harvest.
      </p>
      <Link to="/import" className="usa-button margin-y-1">Import your catalog</Link>
      <StorageNotice
        text="Your catalogs are saved only in this browser, on this device. They aren't uploaded when you import them."
        className="maxw-tablet"
      />
      <ol className="usa-process-list">
        <li className="usa-process-list__item">
          <h2 className="usa-process-list__heading">Import your catalog</h2>
          <p>
            Export your catalog as one DCAT-US 3.0 JSON file. One file holds every dataset your organization lists, even
            thousands, so there&apos;s no need to split it. You can also paste JSON or start from a blank catalog.
          </p>
        </li>
        <li className="usa-process-list__item">
          <h2 className="usa-process-list__heading">Review it</h2>
          <p>
            Browse and edit every dataset, distribution and contact, and follow the links between them. Each one has
            its own address, so you can bookmark it.
          </p>
        </li>
        <li className="usa-process-list__item">
          <h2 className="usa-process-list__heading">Export it</h2>
          <p>Download the edited file and give it to your IT team to host where Data.gov harvests it.</p>
        </li>
      </ol>
    </>
  )
}
