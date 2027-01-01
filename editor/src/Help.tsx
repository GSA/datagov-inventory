import { Link } from '@tanstack/react-router'
import pin from '../schema/dcat-us.pin.json'
import { usePageTitle } from './session'

/**
 * The GitHub issue form for alpha feedback (`.github/ISSUE_TEMPLATE/alpha-feedback.yml`). A plain link with no
 * prefilled fields, so nothing from the catalog goes with it; the CSP stops the editor sending anything itself (#32).
 */
export const FEEDBACK_URL = 'https://github.com/GSA/datagov-inventory/issues/new?template=alpha-feedback.yml'

/** The day the copied schema was pinned, as "October 7, 2026", from its commit date. */
const pinnedOn = new Date(`${pin.date.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
  dateStyle: 'long',
  timeZone: 'UTC',
})

/**
 * What the alpha is, how to give feedback (first, as the banner promises it), where catalogs are kept, how the two
 * checks differ, and its known limits (#32). `usa-prose measure-4` gives paragraphs the size and width of the lists' items.
 */
export default function Help() {
  usePageTitle('Help')
  return (
    <div className="tablet:grid-col-8 text-break">
      <h1 tabIndex={-1}>Help</h1>
      <p className="usa-intro">
        This editor is an alpha, so keep your original file and check the file you export before you publish it.
      </p>

      <h2>Give feedback</h2>
      <p className="usa-prose measure-4">
        Tell us about a problem or an idea on GitHub. You need a GitHub account, and what you write is public. Do not
        paste catalog content, personal information or anything that is not public. Nothing from your catalog is
        attached.
      </p>
      <p className="usa-prose">
        <a href={FEEDBACK_URL} className="usa-link usa-link--external">
          Give feedback on GitHub<span className="usa-sr-only"> (external site)</span>
        </a>
      </p>

      <h2 id="catalog-storage" tabIndex={-1}>Where your catalogs are stored</h2>
      <ul className="usa-list font-body-sm">
        <li>
          Catalogs are saved in this browser, on this device—not on a server. Another browser or device cannot access
          them.
        </li>
        <li>
          Browser storage is isolated by origin. Other websites you visit in your browser cannot read your saved
          catalogs.
        </li>
        <li>
          Browser storage can be lost. Clearing this site&apos;s data, removing your browser profile, or closing a
          private browsing session can erase your catalogs. Your browser may also clear stored data when your device
          runs low on space.
        </li>
        <li>Your catalogs are not backed up anywhere. Export any catalog you can&apos;t afford to lose.</li>
        <li>
          You can delete one catalog or all catalogs from the{' '}
          <Link to="/" className="usa-link">
            Saved catalogs
          </Link>{' '}
          page. Clearing this site&apos;s data in your browser settings also removes all catalogs saved here.
        </li>
        <li>
          Catalogs only leave this browser to be validated and only on request. Validating with “Check with Data.gov”
          sends your catalog to https://harvest.data.gov/api/v1/validate, which does not store metadata that is sent to
          it for validation.
        </li>
      </ul>

      <h2>How your catalog is checked</h2>
      <p className="usa-prose measure-4">
        The editor has two checks, both run from the buttons above the catalog. Neither changes your catalog.
      </p>
      <h3>Validate catalog</h3>
      <p className="usa-prose measure-4">
        Individual object forms automatically check their metadata against the
        DCAT-US schema and show errors alongside the relevant fields.
        These checks run in your browser.

        The check is advisory. It compares your catalog with the DCAT-US 3.0 schema as of {pinnedOn} (GSA/dcat-us
        commit {pin.commit.slice(0, 7)}), in this browser, so nothing is sent anywhere. Errors show on each dataset,
        distribution and contact, and exporting warns you if the last check found any. It is not the official Data.gov
        validator, so Data.gov may still report problems when it harvests your catalog.
      </p>
      <p className="usa-prose measure-4">
        When the check finds errors, choose Show to see all errors or only the missing required fields. Both come from
        the same check, so switching does not check again.
      </p>
      <h3>Check with Data.gov</h3>
      <p className="usa-prose measure-4">
        This sends your catalog, as it would be exported, to the Data.gov validator at harvest.data.gov: the same
        checks Data.gov runs when it harvests your catalog. It lists the errors and warnings that the validator returns.
        Only errors need fixing before you publish. If the validator can&apos;t be reached, it says so and never reports
        a pass.
      </p>
      <h3>How they differ</h3>
      <ul className="usa-list font-body-sm">
        <li>Validate catalog runs in this browser. Check with Data.gov sends your catalog to harvest.data.gov.</li>
        <li>
          Validate catalog checks the schema and reports datasets that share an identifier. Check with Data.gov is the
          official result, and can find problems this browser check does not.
        </li>
        <li>Validate catalog works offline. Check with Data.gov needs a connection and can take up to 30 seconds.</li>
      </ul>

      <h2>Known limits</h2>
      <ul className="usa-list font-body-sm">
        <li>DCAT-US 3.0 JSON only. It does not open data.json (DCAT-US 1.1) or JSON-LD files.</li>
        <li>Tested with catalogs of up to 3,000 datasets.</li>
        <li>Automated tests run in Chromium, the engine in Chrome and Edge. Firefox and Safari are not tested yet.</li>
      </ul>
    </div>
  )
}
