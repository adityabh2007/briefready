# BriefReady verification — 10 December 2026

## Result

The offline demo and automated browser flows pass. Live ChatAnywhere extraction
is currently blocked by invalid category values: both synthetic requests returned
HTTP 502 after the handler's automatic validation retry. Do not treat passing
fixture tests as evidence that live extraction is ready.

## Measured scorecard

| Measurement | Result | Scope |
|---|---:|---|
| Unit/integration tests | 57/57 passed | One opt-in live test skipped in the normal suite |
| Browser tests | 8/8 passed | Chromium, including a mocked LLM endpoint |
| Fixture quote grounding | 13/13, 100% | Three usable bundled fixtures |
| Unsupported confirmed facts | 0/6, 0% | Quote support, not semantic accuracy |
| Vagueness precision | 10/10, 100% | Five agent-labeled synthetic messages |
| Vagueness recall | 10/12, 83.3% | Misses “intuitive” and “user-friendly” |
| Vagueness F1 | 90.9% | Harmonic mean of precision and recall |
| Live request success | 0/2, 0% | Same synthetic 70-word email, two requests |
| Build / TypeScript / lint | Passed | Current working tree |

These are separate measurements, not a composite accuracy score. No independent
human labels or official judging rubric were supplied. Two live requests are
insufficient to estimate a general failure rate.

## Live configuration and findings

The server loaded `.env` without printing its key. It selected `gpt-4.1-mini`
through `https://api.chatanywhere.org/v1/chat/completions`, using the generic
LLM environment variables. The production bundle ran through the local Render
bridge at port 8889. No remote deployment was changed.

Both requests reached output validation. The final logged failures were:

- First request: `findings[6]: category must be a supported category.`
- Second request: `findings[4]: category must be a supported category.`

The second response took approximately 16.0 seconds. No successful live brief
was produced, so live quote-grounding and approximate-budget classification
could not be scored. The unit regressions for “around $2,000” and “fast” pass;
this does not establish live extraction success. Credentials and client data
were not included in the report; only the bundled synthetic email was sent.

## Browser acceptance

Eight Playwright tests pass, covering sample selection, no-context handling,
quote pinning, vague-term tooltip attributes, editing/reset, clipboard success
and manual fallback, Markdown download, and keyboard navigation. The LLM UI
route test uses a mocked response; the two real requests above are separate.

At 375, 768 and 1280 pixels, all three email-sample views have no horizontal
overflow, no overlapping interactive controls, and no serious/critical axe
violations in this run. These checks do not cover every text overlap or assistive
technology. The desktop brief and live-error screenshots were visually inspected.

## Refreshed evidence

- [Pinned triage](screenshots/triage-pinned.png)
- [Editable brief](screenshots/brief.png)
- [Questions](screenshots/questions.png)
- [Actual live error](screenshots/live-error.png)
- [Machine-readable measurements](verification-results.json)

The first three images show offline samples, not successful live API responses.

## Reproduction and remaining limits

Run `npm test`, `npm run evaluate`, `npm run build`, `npm run lint`, and
`npm run test:e2e`. The browser suite regenerates the three sample screenshots.
For live checking, start the local bridge with
`PORT=8889 node --env-file=.env --import tsx render/server.mts`, open localhost:8889,
select LLM API, and submit the bundled email text. The live-error screenshot and
JSON measurements were collected by an ad hoc Chromium verification script.

Not tested: deployed hosting, Firefox/WebKit, physical devices, screen readers,
independent human-label accuracy, long-run provider reliability, or load. The
known live category-validation failure remains unresolved in this verification
pass; product extraction code was not changed to improve a score.
