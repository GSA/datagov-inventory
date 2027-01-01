# Editor performance on large catalogs

How responsive the browser-only editor is with catalogs of 300 to 6,000 datasets, measured for
[#29](https://github.com/GSA/datagov-inventory/issues/29) in November 2026. This is the evidence for
[ADR 0014](decisions/0014-browser-only-metadata-editor.md) ("measurements with catalogs through at least 3,000 datasets
establish and disclose the supported browser limit") and for the condition in
[ADR 0002](decisions/0002-ui-rendering-architecture-for-inventory-v2.md#conditions-that-reverse-this-decision) that a
3,000-dataset catalog must load and edit responsively in the browser.

**In short:** a catalog of 3,000 datasets loads in under 2 seconds. On a fast laptop, every action measured responds
within 100 ms except opening the catalog itself, which takes about 110 ms because its form lists every dataset. A
catalog of 6,000 datasets loads in 3.6 seconds, over the 3-second budget, and the rest of the whole loop stays within
budget there, but the tree, picker and catalog-form actions were measured only at 3,000 and grow with the catalog. On a slower laptop
(CPU 4× slower), the Validate catalog click goes over 100 ms at 3,000 datasets. The generated datasets are also much
smaller than v1's largest. So these results support 3,000 datasets on a fast laptop, and they do not yet establish a
supported size for typical government laptops or real catalogs.

## Budgets

There are no agreed targets. The aim is that the editor never feels laggy. The 100 ms input-to-next-paint limit comes
from [RAIL](https://web.dev/articles/rail) and [DESIGN.md](../DESIGN.md#performance). The other budgets are proposals
sized to what a person waits for without losing track. `e2e/catalog-performance.spec.ts` fails if a 3,000-dataset run
misses one.

| Action on 3,000 datasets (full CPU speed) | Budget | Measured (worst run) | |
|---|---|---|---|
| Any input to the next paint (keys, clicks, scroll frames) | 100 ms | 72 ms | ✅ |
| Opening the catalog's form (lists all 3,000 datasets) | 100 ms | 112 ms | ❌ see [Findings](#findings) |
| Load: choose the file to the tree painted | 3 s | 1.68 s | ✅ |
| Restore: reload to the tree painted (warm / cold) | 2 s | 0.26 s / 0.27 s | ✅ |
| Autosave: leave a field to "Saved" | 1 s | 0.25 s | ✅ |
| Check: Validate catalog to the result | 1 s | 0.07 s | ✅ |
| Export: click to the file offered | 1 s | 0.06 s | ✅ |
| Find: click to the matches painted | 1 s | 0.03 s | ✅ |
| Replace: confirm to "Saved" (all 9,000 distributions) | 1 s | 0.67 s | ✅ |
| JavaScript heap after load | 150 MB | 29 MB | ✅ |

## Method

- **Catalogs:** `editor/fixtures/largeCatalog.ts` generates them. Each dataset has a contact, the shared publisher and
  3 distributions: 5 objects per dataset once the publisher merges on import, so 15,002 objects for 3,000 datasets.
  `npm run generate:catalogs` writes the 300, 1,000, 3,000 and 6,000 versions to `editor/generated-catalogs/` for
  importing by hand.
- **Build:** the production build (`npm run build && npm run preview`).
- **Timing:** interactions are timed from input to the next paint with the Event Timing API, as INP is. Longer jobs
  are timed from the input until their result is painted. Every wait happens inside the page (MutationObserver), and
  clicks use `page.mouse`, because Playwright's locator polling slows the page it is timing. Scroll is timed as the
  longest gap between animation frames while the tree scrolls. Each action runs 3 times, and the tables show the
  slowest run. Every run uses one worker, so the sizes run one at a time and no other browser competes for the CPU.
- **Browser profile:** each run uses a new profile on disk, as people have. Playwright's usual browser contexts keep
  IndexedDB in memory, where storing a catalog is 7 times slower (see [Findings](#findings)).
- **Restore:** warm reloads the open tab. Cold closes the browser and opens the editor in a new one on the same
  profile, as after a restart; the operating system's file cache stays warm, so a cold start after a reboot can be
  slower.
- **Machine:** Apple M5 Pro (18 cores, 48 GB), macOS 27.2. Browsers: Playwright's Chromium (HeadlessChrome 149) and
  Google Chrome 158. `CPU_THROTTLE=4` emulates a slower laptop by slowing the page's CPU 4 times. No one has measured
  on a typical government laptop in a managed browser yet.

Run again:

```bash
cd editor
PERF=1 npx playwright test catalog-performance --workers=1   # the whole loop at 300, 1,000, 3,000 and 6,000 datasets
PERF=1 npx playwright test tree-performance validation-performance --workers=1
CPU_THROTTLE=4 PERF=1 npx playwright test catalog-performance --workers=1   # a slower laptop
CHANNEL=msedge PERF=1 npx playwright test catalog-performance -g 3,000 --workers=1   # installed Edge (or chrome)
```

## Results

### The whole loop, by catalog size (Chromium, full CPU speed, worst of 3 runs)

| | 300 | 1,000 | 3,000 | 6,000 |
|---|---|---|---|---|
| File size | 0.3 MB | 0.8 MB | 2.5 MB | 5.1 MB |
| Load: choose the file to the tree painted (1 run) | 0.20 s | 0.57 s | 1.68 s | 3.6 s |
| JavaScript heap after load | 6 MB | 17 MB | 29 MB | 82 MB |
| DOM nodes after load | 6,085 | 17,988 | 51,985 | 102,988 |
| Scroll the tree: longest frame | 17 ms | 14 ms | 25 ms | 25 ms |
| Filter: type a key | 16 ms | 16 ms | 16 ms | 16 ms |
| Filter: key to the tree painted | 15 ms | 25 ms | 39 ms | 58 ms |
| Edit: type a key in a field | 24 ms | 32 ms | 72 ms | 16 ms |
| Save: leave the field (Tab) | 16 ms | 16 ms | 24 ms | 32 ms |
| Save: leave the field to "Saved" | 31 ms | 96 ms | 245 ms | 406 ms |
| Restore (warm): reload to the tree painted | 81 ms | 131 ms | 261 ms | 452 ms |
| Restore (cold): reopen the browser to the tree painted | 97 ms | 158 ms | 272 ms | 475 ms |
| Check: click | 24 ms | 24 ms | 40 ms | 48 ms |
| Check: click to the result | 29 ms | 33 ms | 67 ms | 121 ms |
| Export: click | 16 ms | 16 ms | 24 ms | 40 ms |
| Export: click to the file offered | 26 ms | 36 ms | 59 ms | 100 ms |
| Find: click | 24 ms | 24 ms | 32 ms | 48 ms |
| Find: click to the matches painted | 21 ms | 22 ms | 29 ms | 42 ms |
| Replace: confirm click | 24 ms | 16 ms | 32 ms | 64 ms |
| Replace: confirm to "Saved" | 69 ms | 213 ms | 666 ms | 1.33 s |

Find and replace act on every distribution's Download URL (900, 3,000, 9,000 and 18,000 matches): the find shows the
first 200 matches, and the replace changes all of them in one save. The replace at 6,000 datasets goes over the 1 s
budget, which is enforced at 3,000.

Event Timing reports only interactions over 16 ms, so 16 ms means 16 ms or less. A scroll frame of about 17 ms means
no frame was dropped at 60 Hz. The filter keeps the input responsive and lets the tree catch up
(`useDeferredValue`), so "key to the tree painted" is not an input-to-next-paint time.

### A slower laptop (CPU 4× slower, worst of 3 runs)

| | 3,000 | 6,000 |
|---|---|---|
| Load: choose the file to the tree painted | 2.3 s | 4.8 s |
| Scroll the tree: longest frame | 50 ms | 75 ms |
| Filter: type a key | 24 ms | 40 ms |
| Filter: key to the tree painted | 137 ms | 267 ms |
| Edit: type a key in a field | 24 ms | 24 ms |
| Save: leave the field (Tab) | 72 ms | 88 ms |
| Save: leave the field to "Saved" | 0.41 s | 0.74 s |
| Restore (warm / cold) | 0.58 s / 0.68 s | 1.07 s / 1.14 s |
| Check: click | 104 ms | 168 ms |
| Check: click to the result | 144 ms | 250 ms |
| Export: click | 72 ms | 112 ms |
| Export: click to the file offered | 192 ms | 361 ms |

### Google Chrome (3,000 datasets, full CPU speed, worst of 6 runs over 2 sessions)

| | Chrome 158 |
|---|---|
| Load: choose the file to the tree painted | 1.7 s |
| JavaScript heap after load | 44 MB |
| Scroll the tree: longest frame | 50 ms |
| Filter: type a key | 16 ms |
| Edit: type a key in a field | 232 ms once, otherwise ≤ 72 ms |
| Save: leave the field (Tab) | 112 ms once, otherwise ≤ 32 ms |
| Save: leave the field to "Saved" | 221 ms |
| Restore (warm / cold) | 283 ms / 532 ms |
| Check: click / to the result | 40 ms / 72 ms |
| Export: click / to the file offered | 32 ms / 63 ms |

Edge was not measured again. In an earlier run on an Apple M3 Pro it matched Chrome, apart from one key press of
368 ms in 6 runs.

### The tree and the pickers (`tree-performance`, 3,000 datasets, worst of 3 to 5 runs)

All are input to the next paint. Selecting a dataset takes 56 ms, and expanding or collapsing one takes 32 ms.
Expanding and collapsing the catalog's 3,000 rows takes 88 ms and 16 ms. A filter key takes 16 ms. In the
"Add an existing" picker, opening the list of 3,000 contacts takes 48 ms and Enter takes 40 ms. Opening a copy or a new
distribution takes 48 ms and 40 ms, and Back takes 24 ms. Selecting the catalog itself takes 112 ms (see
[Findings](#findings)). None of these were measured at 6,000.

### Validate catalog (`validation-performance`, worst of 3 runs)

| | 3,000 datasets | 10,000 datasets |
|---|---|---|
| Click to the result painted | 81 ms | 275 ms |
| Click: input to next paint | 48 ms | 168 ms |

### Duplicate identifiers ([#6631](https://github.com/GSA/data.gov/issues/6631), 3,000 datasets)

The check that reports datasets sharing an identifier runs in the same worker pass as the schema check. It reads each
dataset once and groups them by trimmed identifier.

| | Duplicate check alone | Whole `validateCatalog` |
|---|---|---|
| No duplicates | 1.3 ms | 42 ms |
| 1,500 pairs | 4.9 ms | 41 ms |
| One group of all 3,000 | 2.6 ms | 39 ms |

Measured in Node with `largeCatalog(3000)`. In the browser, `PERF=1 npx playwright test catalog-performance -g 3,000
--workers=1` measured Validate catalog click to the result at 68 ms (worst of 3 runs) with the check in place, so it
stays within the 1 s budget. Each error names at most 10 other datasets, so a large group costs time and memory in
proportion to its size, not its square.

## Findings

1. **Responsive at 3,000 datasets on a fast laptop.** Every input paints within 100 ms except opening the catalog's
   own form, and the longer jobs stay under a second. At 6,000, load takes 3.6 s, over its 3 s budget, and the other
   whole-loop actions stay within budget, but the tree, picker and catalog-form actions were measured only at 3,000. They render every row, so
   they are likely to take about twice as long at 6,000. Installed Chrome had one 232 ms key press in 6 runs, the
   first edit after load. Memory is small: 29 MB of JavaScript heap at 3,000.
2. **Opening the catalog's form is the one clear miss: 112 ms.** Its Dataset field lists every dataset, 3,000 link
   rows, and they all render. An earlier run measured 160 ms while the four sizes ran in parallel and competed for the
   CPU. `content-visibility: auto` on the rows brought it to 96–120 ms with nothing visible changed, but it was
   reverted. Together with the tree's rows, which already use it, it sometimes caused a single frame of about 4 s of
   style and layout after the next filter, which broke an e2e test 2 times in 10. Showing only the first rows with a
   "Show all" button would fix the miss, but that is a UI change, left as an option.
3. **Storing the catalog dominates load time.** Parsing in the worker takes about 60 ms for 3,000 datasets. The rest
   is writing about 33,000 IndexedDB records (one per object and one per link) in one transaction: about 1.5 s on a
   profile on disk. Writing the same data as 66 records of 500 objects each took 37 ms, so storing the catalog in chunks
   is the option if load ever needs to be faster. It would change the storage layout from #28, so it is not done here.
4. **Playwright's default contexts overstate load time 7 times.** They keep IndexedDB in memory, where the same write
   takes about 10 s, so `tree-performance` reports a 9 s load. That load time is not what people see.
   `catalog-performance` uses a profile on disk.
5. **On a slower laptop (CPU 4× slower), the Validate catalog click goes over 100 ms.** It takes 104 ms at 3,000 and
   168 ms at 6,000, and the Export click takes 112 ms at 6,000. Everything else at 3,000 stays under 100 ms. So the
   supported size for a slower laptop is not established yet.
6. **The generated catalogs are small for their size.** 3,000 generated datasets come to 2.5 MB, while v1's largest
   catalogs are described as tens of MB. Richer datasets would cost more to parse, store and check. The import limit is
   25 MB (`DEFAULT_LIMITS`), so a catalog over that size is refused with an explanation.
7. **Not yet checked:** a typical government laptop in a managed browser (the CPU 4× runs stand in for one).
