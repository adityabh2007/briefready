# BriefReady verification — 16 December 2026

## Result

The offline demo, browser acceptance flows, and one synthetic live LLM smoke
test pass. The relay provider names the allowed categories in its prompt and
normalizes common variants. The two recorded failures below are from 10
December, before this provider handling was added.

## Measured scorecard

| Measurement | Result | Scope |
|---|---:|---|
| Unit/integration tests | 92/92 passed | One opt-in live test skipped |
| Browser tests | 10/10 passed | Chromium, including mocked LLM endpoint |
| Fixture quote grounding | 13/13, 100% | Three usable bundled fixtures |
| Unsupported confirmed facts | 0/6, 0% | Quote support, not semantic accuracy |
| Vagueness precision | 10/10, 100% | Five agent-labeled synthetic messages |
| Vagueness recall | 10/12, 83.3% | Misses “intuitive” and “user-friendly” |
| Vagueness F1 | 90.9% | Harmonic mean of precision and recall |
| Live request success | 1/1 latest; 0/2 historical | Latest synthetic smoke passed 16 Dec; earlier failures were 10 Dec |
| Build / TypeScript / lint / evaluation | Passed | 16 Dec local run |

These are separate measurements, not a composite accuracy score. The fixture
and vagueness figures are narrow synthetic checks, not a general accuracy score.
Two historical live requests are insufficient to estimate a general failure rate.

## Live configuration and findings

The 10 December run loaded `.env` without printing its key and selected
`gpt-4.1-mini` through the ChatAnywhere relay. Both requests returned invalid
category values and HTTP 502. On 16 December, the same local Render bridge
passed the opt-in synthetic live test with the updated category prompt and
normalization. The test asserted a successful response with grounded findings.
No remote deployment was changed.

Both historical requests reached output validation. The final logged failures were:

- First request: `findings[6]: category must be a supported category.`
- Second request: `findings[4]: category must be a supported category.`

Those two historical requests produced no successful brief. The latest passing
smoke test confirms response parsing and quote grounding for its synthetic
input; it does not estimate provider reliability over repeated requests.
Credentials and client data were not included; only synthetic text was sent.

## Browser acceptance

Ten Playwright tests pass, covering the offline/LLM UI route, thread reply
consolidation, quote pinning, vague-term display, clipboard, responsive layouts,
keyboard focus, and Markdown download. The LLM UI route uses a mocked response.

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

On 16 December, `npm test`, `npm run evaluate`, `npm run build`,
`npm run typecheck`, `npm run lint`, and `npm run test:e2e` passed. The browser
suite regenerates the three sample screenshots.
For live checking, start the local bridge with
`PORT=8889 node --env-file=.env --import tsx render/server.mts`, open localhost:8889,
select LLM API, and submit the bundled email text. The live-error screenshot and
JSON measurements were collected by an ad hoc Chromium verification script.

Not checked: deployed hosting, Firefox/WebKit, physical devices, screen readers,
long-run provider reliability, or load. Public deployment remains before calling
the hosted app ready.
