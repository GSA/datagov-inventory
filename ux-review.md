# PR85 UX review

AI-assisted, six independent reviewers: visual hierarchy, task flow, accessibility, plain language, power-user/large-catalog, and mobile. No production approval or screen-reader conformance claim.

## Agreed findings

1. **Blocking keyboard focus:** canceling catalog deletion in the list, delete-all, or editor leaves focus on body. Restore focus to the initiating control.
2. **Blocking 320px reflow:** the storage-error Try again button extends the document to 324px. At 375px it reaches 379px. Constrain it within the alert body.
3. **Mobile target sizes:** row deletion is 40px square; other new delete controls are about 39px high. The skill recommends 44px targets. This is a usability issue, not automatically a WCAG 2.1 AA failure.
4. **Layout stability:** editor delete confirmation pushes the form down around 285px at 375px. The original Delete catalog control also remains visible beside its confirmation control.
5. **Singular wording:** delete-all says "Delete all 1 catalogs?" for one catalog.
6. **Return focus:** All catalogs focuses the launcher heading rather than the catalog row the user came from.

## Tradeoffs and resolutions

- Multiple reviewers found the storage notice visually dominant on mobile. The requesting user explicitly chose usa-intro styling. Preserve that preference and surface the tradeoff; do not silently replace it.
- Reviewers suggested less prominent destructive initiators. Secondary styling and right-aligned icon buttons were explicit user choices. Keep the current treatment pending stakeholder decision.
- No-modal confirmation remains required. Focus/reflow repairs should preserve inline confirmation rather than introduce dialogs.
- Passing axe does not override manual keyboard and reflow failures; accessibility takes precedence.
- Full dataset link lists can introduce thousands of tab stops before Title. This is present on main and is not a PR85 regression; large-catalog performance measurements must be interpreted separately.

## Observed checks

- Confirmation entry focuses its heading, and the Keep action has visible keyboard focus.
- Normal saved catalog layout reflows without horizontal overflow at 320px.
- Reviewer axe checks returned zero violations across editor/list confirmations and storage error, with incomplete contrast checks on some mobile states.
- Sticky toolbar verified live at scrollY=700: top=0 on both 375px and 1440px; no horizontal overflow. Long-list screenshots use synthetic catalog metadata and are layout-only, not full graph persistence tests.
- Independent power-user review found an additional tab stop from the new editor Delete catalog action; large-catalog measurements remain separate.

## Limitations

No cross-browser, real-device touch, or live screen-reader verification. All known failures remain unmodified in this verification pass. The independent reviewers returned recommendations, not approvals.
