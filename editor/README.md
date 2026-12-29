# Inventory Editor

Browser-only React/TypeScript application for authoring DCAT-US 3.0 metadata catalogs. Part of Inventory v2 (inventory.data.gov), implementing local-first editing with offline support.

## Quick Start

```bash
git submodule update --init   # the pinned DCAT-US 3.0 schema, see schema/README.md
cd editor
npm install
npm run dev
```

App runs at http://localhost:5173

**Hot Module Replacement (HMR):** The dev server automatically watches for file changes and updates the browser instantly. Edit any file in `src/` and see changes live without manual refresh.

## Architecture

- **Framework**: React 19 + TypeScript 5
- **Build System**: Vite 6
- **UI**: USWDS 3 via `@trussworks/react-uswds`
- **Security**: CSP without unsafe-inline, banned `dangerouslySetInnerHTML`, pinned dependencies
- **Storage**: Browser IndexedDB (local-first editing)

## Catalog model

`src/catalog/decompose.ts` turns a DCAT-US 3.0 document into the object graph of
[ADR 0005](../docs/decisions/0005-object-graph-data-model-for-dcat-us-3.md): a `Map` of
objects (id, DCAT class, own scalar properties) whose class-valued properties are ordered
lists of child ids. Which properties hold classes, and so each object's class, comes from
the schema (`getClassProperties` in `src/schema`). Completely identical objects become one
shared object linked from every place they appeared, as
[ADR 0008](../docs/decisions/0008-onboard-via-data-json-reimport.md#convergence-of-identical-objects) says
(`mergeKey` in `decompose.ts`). Matching is exact: the same class, and every value the same, with key order ignored and
array order kept, and an `@id` compared like any other property. Children are compared first, so parents whose children
merged can match too. Datasets, catalogs and dataset series are never merged, and a field never lists one object
twice, so copies repeated within one list stay separate. The merged object keeps the first copy's
id and key order, and the editor's summary line says how many copies were merged ("· 1 identical copy merged"). Export
(`assemble.ts`) writes a shared object in full at each place, since DCAT-US 3.0 has no reference form. Decomposition may use source-location
keys, but accepting a graph into a `Catalog` working copy replaces every object id and reference with
a browser-generated UUID. Newly created and copied objects receive UUIDs immediately.
Input is bounded by `DEFAULT_LIMITS` (25 MB, 64
levels deep, 250,000 JSON objects and arrays), checked before parsing. `fixtures/decomposed/` holds
the expected output for each valid fixture catalog as plain JSON, for other implementations
(the Python one, E04-02) to test against. The module may import only
`src/schema` and is type-checked without DOM types (`src/catalog/tsconfig.json`), so it
can run in a worker.

**Data.gov validator:** "Check with Data.gov" sends the assembled catalog, anonymously, to the harvester's validator
API and lists its errors and warnings, or says validation is unavailable. It is separate from the in-browser advisory
check. See [src/validatorApi/README.md](src/validatorApi/README.md).

## Pages and addresses

TanStack Router, with real paths (HTML5 history), so any page can be bookmarked; nginx serves `index.html`
for every path (`cf/nginx.conf`), and `vite preview` does the same.

| Path | Page |
|---|---|
| `/` | Lists saved catalogs; first-run introduction when none are saved. |
| `/import` | Import a file (chosen or dropped), pasted JSON, a sample, or a blank catalog. |
| `/editor/<catalog-token>` | The identified catalog root: its tree on the left, the catalog on the right |
| `/editor/<catalog-token>/distribution/<object-token>` | A non-root object in that catalog. The tree opens down to it. |

Canonical paths have the form `/editor/<catalog-token>` for a root and
`/editor/<catalog-token>/<object-type>/<object-token>` for an object. Each 22-character
token reversibly encodes a UUID. The catalog token selects the loaded catalog; the lowercase
DCAT class identifies the expected object type; and the object token selects one object within it.

Under "Catalog contents", a switch chooses between two views of the same catalog (`src/CatalogNav.tsx`): "By catalog structure",
the tree below, and "By type" (`src/TypeList.tsx`, groups from `src/typeGroups.ts`). "By type" lists every object in the
catalog once, in groups by class that open and close (A to Z, as are the objects in them), including objects no field links to
("Not linked yet") and marking one used in several places ("Shared · N places"). Each object is a link to its form, a group opens
when the open object is in it or the filter ("Filter by title or name", as in the tree) matches in it, and a class chooser
with "Create new" below the list makes an object with no parent (`createDetached` in `src/catalog/edit.ts`) and opens its form. Such an
object is saved with the catalog but, like any detached object, not exported until a field links it ("Add an existing …").

The catalog tree (`src/CatalogTree.tsx`, rows from `src/tree.ts`) shows the catalog and, under each open object, the
objects it links to, in order. USWDS has no tree view, so it is a custom
[WAI-ARIA treeview](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/): one tab stop, arrow keys, Home and End move,
open and close; Enter, Space or a click opens an object, and focus stays in the tree. The filter shows objects whose
title or name matches, with the objects above them, at most 200 matches at a time. Each row is one line: the object's
label, then its field and, when it says more, its class ("Publisher · Organization", but just "Dataset"), from
`fieldLabel` and `classLabel` in `src/labels.ts`, which the form, validation messages and the model generator use too. A closed row says how
many items it holds, and an object used in several places says "Shared · N places"; the place it was opened in is
selected, and its other places are outlined. It renders every row without
virtualization: with 3,000 datasets (18,001 objects before #6546 merged their shared publisher, 15,002 now) each action paints in about 100 ms or less (measured in the pull request for #23;
`PERF=1 npx playwright test tree-performance --workers=1` measures again; [docs/performance.md](../docs/performance.md) has the whole loop at 300 to 6,000 datasets). Three things keep it fast: memoized rows, so an action
re-renders only the rows it changes; a filter box of `type="text"`, because USWDS floats `type="search"` inputs and
a float before the tree made each change lay out every row again; and `content-visibility: auto` on the rows, which all
have the same height, so the browser lays out only the rows in view.

A form shows its fields in Required, Recommended and Optional sections, by each property's `requirementLevel` in the
DCAT-US 3.0 schema (the generator writes it as `requirement` on each field). Each section is ordered as the DCAT-US 3.0
documentation lists it: the name and description first, then A to Z by property name (`src/fieldSections.ts`). A form
with only one section has no section headings. Only the Optional section folds: when it has more than 10 fields other than
the name and description, they fold into groups by meaning, such as "Dates and versions" (`src/fieldGroups.ts`, names
in `src/labels.ts`). A property is in the same group in every class. A group opens when one of its fields holds a value
or a check finds an error in one, and a property no group names, such as one a new schema release adds, shows under
"Other fields".

Class-valued fields (`src/LinkField.tsx`, with the logic in `src/links.ts`) list the objects they link to and offer
"Add an existing …" and "Create new …" (#25). There are no dialogs. "Add an existing …" is a
[WAI-ARIA combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) that shows the first 25 matches of an allowed
class, A to Z, so it stays fast with thousands of contacts. Picking links the same object, so it is shared, not copied:
a shared object's form says how many places use it and lists them, folded away, each with "Edit a copy for this one",
which gives one place a copy of its own (with copies of the objects used only inside it). "Create new …" links a blank
object at once and opens its form in place of the parent's, with "Back to …", which returns focus to the new object's
row. Back shows on phones, where the breadcrumb is hidden, and on wider screens only where the breadcrumb doesn't lead
the same way: after Create new or a copy, or for a shared object opened from another place. The schema can't say which fields should offer
reuse, so `linkModeOf` follows the 2026-11-06 huddle: Create new only for a catalog's datasets, a dataset's
distributions and value-like classes (a period of time, a checksum), and Add an existing only for datasets, series and
services outside the catalog's own lists.

Deleting an object always asks for inline confirmation; shared objects list the affected places. There is no global
Undo. Removing an object from a field always asks for inline confirmation and keeps its data and nested objects in browser
storage. Detached objects are not exported unless they are linked to the catalog again.

An accepted catalog is stored in this browser's IndexedDB before the editor opens. Subsequent edits autosave; the
editor reports Saving, Saved, or Error. Reloading an identified `/editor/<catalog-token>...` address restores that
catalog and optional object from browser storage. The copy is per browser and device, is not a backup, and is lost if
site data is cleared. Opening a catalog takes an exclusive Web Lock for that catalog ID, so a second tab cannot edit
the same catalog; different catalogs can be edited in different tabs. A blocked tab offers Try again and Saved catalogs,
and editing fails closed when Web Locks or a secure browser context is unavailable. When a tab leaves the editor, it
waits for outstanding saves before releasing its lock; closing the tab releases the browser-managed lock as well.
Opening a different catalog releases the previous catalog's lock after saving. Delete actions in another tab are not
coordinated by the lock, but successful deletions are broadcast to open editors; an affected editor discards its
cached workspace, releases its lock, and shows that the catalog is no longer available. When the path changes, focus
moves to the new page's `h1` (or, within the editor, to the object's heading) and the tab title changes.

When saved catalogs exist, the start page lists them and supports confirmed deletion of one catalog or all browser-local
catalogs.

First-run guidance appears when no catalogs are saved and the saved catalogs page has not yet found a catalog in this
tab. Once the listing finds a catalog, empty visits show the
Saved catalogs heading and an Add a catalog action, even after deleting every catalog. A sessionStorage flag survives
tab reloads; if storage is unavailable, this history falls back to memory for the current application lifetime.

`src/loadCatalog.ts` is the one way imported JSON loads (a file, pasted JSON, a sample, or a blank catalog). It checks
a file's size before reading it, then parses and decomposes in a
worker (`src/catalog/parse.worker.ts`, a same-origin file, which the CSP's `script-src 'self'` allows). The worker
posts the objects in batches, so even a 25 MB catalog never blocks the page for long. A newer load, or "Cancel
loading", stops the read or the worker.

`src/storage/IndexedDbCatalogRepository.ts` restores saved catalogs and stores catalog metadata, metadata objects, and
ordered object references in separate records. Create and autosave writes commit atomically across those stores;
autosave updates only records or reference sets that changed.

Each IndexedDB schema version is a migration in `src/storage/migrations.ts`, run in order inside the upgrade
transaction; the database version is the number of migrations and is independent of the DCAT-US schema. To change a
store, key, index or record shape, append a migration that checks each record before transforming it. Never edit a
released one.

## npm Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start dev server with HMR at http://localhost:5173 |
| `npm run build` | Production build (runs typecheck + lint + vite build) |
| `npm run preview` | Preview production build at http://localhost:4173 |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript type checking |
| `npm run test` | Run unit tests with Vitest |
| `npm run test:ui` | Run unit tests with Vitest UI |
| `npm run test:coverage` | Run unit tests with coverage report |
| `npm run test:browser` | Run Playwright browser tests |
| `npm run test:browser:ui` | Run Playwright tests with UI |
| `npm run schema:update -- <commit>` | Move the pinned DCAT-US 3.0 schema to a GSA/dcat-us commit |
| `npm run schema:check` | Check the schema pin matches the submodule (runs in CI) |
| `npm run generate:models` | Generate TypeScript form models from DCAT-US 3.0 JSON Schema |
| `npm run generate:models:check` | Verify committed models match current schema (runs in CI) |
| `npm run generate:catalogs` | Write generated catalogs of 300, 1,000, 3,000 and 6,000 datasets to `generated-catalogs/`, to import by hand ([performance](../docs/performance.md)) |

## Testing

### Unit Tests

Unit tests verify React components and TypeScript logic in isolation using Vitest.

**Run unit tests:**
```bash
npm run test
```

**Run tests with UI:**
```bash
npm run test:ui
```

**Run tests with coverage:**
```bash
npm run test:coverage
```

**Guidelines:**
- Unit tests live next to source files: `src/Component.test.tsx`
- Test component rendering and user interactions
- Use `@testing-library/react` for component testing
- Mock external APIs where isolation helps; test IndexedDB repository behavior in Playwright against the browser's real implementation
- Keep tests fast - no real browser, no network calls

**Example unit test:**
```typescript
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MyComponent } from './MyComponent'

describe('MyComponent', () => {
  it('renders correctly', () => {
    render(<MyComponent />)
    expect(screen.getByText('Expected text')).toBeInTheDocument()
  })
})
```

### Browser Tests

Browser tests verify the application works in a real browser using Playwright.

**Run browser tests:**
```bash
npm run test:browser
```

**Run browser tests with UI:**
```bash
npm run test:browser:ui
```

**Guidelines:**
- End-to-end user workflow tests live in `e2e/`
- Direct browser integration tests live in `integration/`
- Test user workflows and page interactions
- Direct repository integration tests use the test-only `integration/storage/index.html` Vite harness to execute against real browser IndexedDB; the harness is not included in the production build
- Include accessibility scanning with @axe-core/playwright
- Tests run against production build (`npm run build` + `npm run preview`)
- Use page object pattern for complex workflows

**Example browser test:**
```typescript
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('page is accessible', async ({ page }) => {
  await page.goto('/')

  const accessibilityScanResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze()

  expect(accessibilityScanResults.violations).toEqual([])
})
```

### Continuous Integration

GitHub Actions runs all checks on every push:
- **lint**: ESLint checks
- **typecheck**: TypeScript compilation
- **test**: Vitest unit tests, DCAT-US schema pin check (`schema:check`), and model generation check (`generate:models:check`)
- **build**: Production build
- **test-browser**: Playwright browser tests with accessibility
- **audit**: npm security audit

Failed browser tests upload artifacts:
- `playwright-report`: HTML test report
- `playwright-traces`: Execution traces for debugging

**Branch protection:** The "Commit" workflow must pass before merging to `main`.

## Development Workflow

1. **Start dev server**: `npm run dev`
2. **Open browser**: http://localhost:5173
3. **Edit files**: Make changes to any file in `src/`
4. **See changes instantly**: Browser updates automatically (HMR)
5. **Check for errors**: Terminal shows TypeScript/lint errors in real-time

**HMR preserves state:** React component state is preserved during hot updates, so you don't lose form inputs or UI state when editing.

## Security Controls

The `build` script runs `typecheck` and `lint` before building to enforce security controls:

- **SI-15 Output Sanitization**: `dangerouslySetInnerHTML` banned by ESLint (build fails if present)
- **SC-18 Mobile Code**: CSP with `connect-src https://harvest.data.gov` only: the one request is the Data.gov validator check the user asks for
- **SR-3 Supply Chain**: All dependencies pinned in `package-lock.json`

These controls have been verified during development. Build successfully blocks dangerous code and CSP prevents network requests to anywhere but the Data.gov validator.

### Verify Security Controls

Test CSP blocks network:
```bash
npm run dev
# In browser console: fetch('https://www.google.com')
# Expected: CSP error blocking the request
```

Test dangerouslySetInnerHTML ban:
```typescript
// Create src/Test.tsx with dangerouslySetInnerHTML
npm run build
// Expected: Build fails with ESLint error
```

## Form Model Generation

The editor generates TypeScript form models from the DCAT-US 3.0 JSON Schema at build time. This enables automatic form generation when the schema is updated.

**Generate models:**
```bash
npm run generate:models
```

This reads class schemas from `schema/dcat-us/jsonschema/definitions/*.json` and generates TypeScript model files in `src/generated/models/`.

**Model structure:**

Each generated model contains:
- `className`: The DCAT-US class name (e.g., "Dataset")
- `fields`: Array of form field metadata with:
  - `name`: Property name from schema
  - `label`: Human-readable label (titlecased with spaces)
  - `type`: Field data type (string, number, boolean, object)
  - `required`: Whether field is required
  - `cardinality`: Single value or multiple (array)
  - `helpText`: Field description from schema
  - `allowedValues`: Enum options (if applicable)
  - `allowedClasses`: Allowed object types for references (if applicable)

**Example usage:**
```typescript
import { DatasetModel } from './generated/models'

console.log(DatasetModel.className) // "Dataset"
console.log(DatasetModel.fields.length) // 20+

const titleField = DatasetModel.fields.find((f) => f.name === 'title')
console.log(titleField.label) // "Title"
console.log(titleField.required) // true
console.log(titleField.helpText) // "Human-readable title of the dataset"
```

**CI validation:**

GitHub Actions runs `npm run generate:models:check` which regenerates models and verifies they match the committed versions. This ensures models stay in sync with the schema.

**When to regenerate:**
- After updating the schema submodule: `npm run schema:update -- <commit>`
- After schema property descriptions or constraints change upstream
- When adding new class definitions upstream

Generated models are committed to the repo (not in `.gitignore`) to avoid rebuild on every install and provide fast editor startup.

## Deployment

The editor is a static site served by nginx (`manifest.yml`, `cf/`), deployed the same way as the other Data.gov apps. The [deploy action](../.github/actions/deploy/action.yml) builds the app, copies `dist/` into `cf/public/`, runs `cf push --strategy rolling` with the space's `vars.<space>.yml`, and smoke-tests the deployed URL.

| Branch | Workflow (job) | Space | URL |
|---|---|---|---|
| `develop` | [Commit](../.github/workflows/commit.yml) (`deploy-development`) | `development` | https://inventory-editor-dev-datagov.app.cloud.gov |
| `main` | [Deploy](../.github/workflows/deploy.yml) (`deploy-staging`) | `staging` | https://inventory-editor-stage-datagov.app.cloud.gov |
| `main`, after staging passes | [Deploy](../.github/workflows/deploy.yml) (`deploy-prod`) | `prod` | https://inventory-next.data.gov |

To try a branch on development, merge it into `develop` and push. Deploy can also be run by hand from the Actions tab (on `main` only: the jobs are skipped for any other branch). To roll back, revert the bad commit on `main`; the revert redeploys.

The security headers, including the CSP, are set in [`cf/security-headers.conf`](cf/security-headers.conf). Paths outside `/assets/` that don't match a file serve `index.html`, so deep links work; missing files under `/assets/` return 404.

Each GitHub environment (`development`, `staging`, `prod`) needs `CF_SERVICE_USER` and `CF_SERVICE_AUTH` secrets: the credentials of a `space-deployer` [cloud.gov service account](https://cloud.gov/docs/services/cloud-gov-service-account/) in the matching `gsa-datagov` space. Their passwords expire every 90 days. `inventory-next.data.gov` is an `external-domain` service in the `prod` space.

### Basic auth on development and staging

`development` and `staging` are behind HTTP basic auth, with the same username and password as catalog and harvester, so search engines and visitors don't land on a lower environment. `prod` is public. The per-space `vars.<space>.yml` sets `basic_auth_enabled` and the `services` to bind; the editor's `cf/.profile` writes `.htpasswd` from the `datagov-inventory-secrets` service, and `cf/nginx.conf` requires it. Auth fails closed: it is on unless `BASIC_AUTH_ENABLED` is exactly `false`.

Setup, once per gated space (`development`, `staging`):

```bash
cf target -o gsa-datagov -s <space>
cf create-user-provided-service datagov-inventory-secrets -p '{"PROXY_USER":"<user>","PROXY_PASSWORD":"<password>"}'
```

Use `cf update-user-provided-service` to rotate, then restage. Also add `PROXY_USER` and `PROXY_PASSWORD` secrets to the matching GitHub environment: the deploy smoke test checks that an unauthenticated request to `/` and to an `/assets/` path gets `401` and then signs in to run its other checks.

## Documentation

- [Inventory v2 Architecture](../docs/architecture.md)
- [ADR 0002: UI Rendering Architecture](../docs/decisions/0002-ui-rendering-architecture-for-inventory-v2.md)
- [inventory.data.gov wiki](https://github.com/GSA/data.gov/wiki/inventory.data.gov)
