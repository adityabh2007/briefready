# Round 2 browser acceptance report

## Environment and commands

Baseline: f05c6f0. Playwright Chromium (Chrome for Testing 159.0.8154.6) ran
against a Vite development server on 127.0.0.1:5174. Only synthetic samples were
used; no Gemini key was entered. Guardrail logic, schema and prompt are unchanged.

- Browser installation initially failed inside the sandbox; installation with permission succeeded.
- `npm run test:e2e`: seven tests passed, including download and screenshots.
- `npm run lint`: passed.
- `npm test`: 33 passed, one opt-in live test skipped.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `git diff --check`: passed.

## Browser checks

| Check | Evidence and result |
|---|---|
| Four samples | Three usable samples render expected Confirmed findings; near-empty shows the context message and removes results. |
| Pinning | Clicked a Confirmed and Unclear finding for each usable sample; nonempty pinned highlight is in the viewport. |
| Tooltips | Source vague highlights have nonempty native title decision notes. OS tooltip appearance is not verified. |
| Edits | Edited a Confirmed field, checked unconfirmed badge, switched all views and verified persistence; new run resets the edit. |
| Clipboard | Read exact single-question and whole-message contents from the real browser clipboard after clicking copy. |
| Clipboard failure | Forced clipboard rejection; observed a manual-copy prompt with nonempty default text. |
| Responsive | Email sample in all three views at 375, 768 and 1280 pixels: no document horizontal overflow or overlapping visible button/input/textarea bounding boxes. |
| Keyboard | Tab traversal reaches samples, run, findings and view buttons with visible outline; Questions exposes both copy actions through Tab. |
| Axe | All three email-sample views at all three widths have no serious/critical violations in the passing run. |
| Export | Actual browser download named briefready-brief.md includes unconfirmed draft, ranked questions and client-message sections. |
| Screenshots | Playwright captured triage-pinned.png, brief.png and questions.png from three synthetic samples. The desktop brief screenshot was also visually inspected. |

Bounding-box checks cover interactive controls, not every possible text overlap.
The inspected brief screenshot has no obvious overlapping content; exhaustive
visual acceptance across all states is not claimed.

## Failures and fixes

1. Axe reported serious color-contrast failures on action buttons, privacy text,
   inactive view buttons and the vague-term heading. Darkened emerald action/link
   colors, muted slate text and amber heading. Responsive axe regression checks pass.
2. A test harness deadlock awaited the clipboard failure click before dismissing
   its prompt. Corrected the test ordering. This was not a product clipboard defect.
3. Added a main landmark and aria-pressed state on view buttons as semantic
   improvements. No screen-reader testing is claimed.

No grounding, schema or prompt fixes were needed. Existing pinning, editing/reset
and clipboard behavior passed without logic changes.

## Export

Only unchanged Confirmed values are exported as facts. Other fact slots contain
To be confirmed; edited text appears separately as User draft (unconfirmed).
Markdown and HTML escaping prevents source/user text becoming document structure.
A generator unit test and actual browser download cover this behavior. Export
uses a local Blob, with no fetch or server call.

## Not verified / remaining

- Firefox, WebKit, physical mobile devices, screen readers and native tooltip appearance.
- Every input, zoom level, font or browser configuration; exhaustive text overlap review.
- Live Gemini/CORS behavior and latency in this pass; historical live results are from earlier runs.
- Remote Netlify build/runtime and authentication. Configuration/manual steps exist; no deployment was attempted.
- Updated GitHub CI workflow execution remotely in this pass.
- Independent human-label evaluation and broad model accuracy; the CSV template is blank.
- Explicit confirmation of edited facts and general source-to-finding hover navigation remain outside these tasks; pin-to-scroll is tested.
