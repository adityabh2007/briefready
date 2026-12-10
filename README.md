# BriefReady — Round 2 MVP

Built by **AdiNcorp**. A clearer start to every project.

Grounded scoping of informal client requests without false assumptions (team **AdiNcorp**).

Paste a client's first message (DM, email, or brief snippet) and get:

- a **grounded audit** — every Confirmed/Unclear finding carries a verbatim quote, highlighted in the original message (quote pinning);
- an **editable facts-only brief** across five dimensions (Deliverables, Features, Constraints, Dates & timeline, Responsibilities); all open fields default to *To be confirmed*;
- a **prioritised list of clarification questions** and a ready-to-send client message (one click to clipboard).

Design principle (zero-assumption rule): no inference is ever presented as fact. The LLM only *proposes* findings; a deterministic guardrail verifies every quote against the source text and drops anything it cannot ground.

## Run

```bash
npm install
npm run dev          # http://localhost:5173
```

The app works **fully offline** out of the box (default `MockProvider` + bundled sample inputs).

## Using the LLM API

Select **LLM API**, paste your message and choose **Build brief**. The browser
calls `/api/llm`; the server reads the provider credentials at runtime.

For ChatAnywhere, configure these server-side environment variables:

```env
LLM_API_KEY=<your-chatanywhere-key>
LLM_BASE_URL=https://api.chatanywhere.org/v1
LLM_MODEL=gpt-4.1-mini
```

Requests use the OpenAI-compatible `/chat/completions` endpoint with Bearer
authentication and JSON output. Relay mode defaults to `gpt-4.1-mini`.
Existing `GEMINI_API_KEY`, `GEMINI_MODEL`, and `GEMINI_RELAY_BASE_URL` settings
remain supported as fallbacks; generic settings take precedence. Legacy
`VITE_GEMINI_API_KEY` and `VITE_GEMINI_MODEL` are server-only fallbacks too.
Without a base URL, the existing direct Google API path remains available,
with `gemini-2.5-flash` as its default model. Netlify AI Gateway credentials
are not forwarded to the provider.

Run `netlify dev --port 8889` for the API locally; plain `npm run dev` supports
offline samples only. A 429 response indicates a site or provider rate limit.

## Hosting

BriefReady is a plain static bundle plus one API bridge, so it runs on any
host that can serve `dist/` and execute a Node service.

**Netlify** (currently used): the static bundle plus the same `/api/llm`
handler, configured in `netlify/` and `netlify.toml`.

**Render**: one Node service serves the bundle *and* bridges `/api/llm` to
the exact same handler (`render/app.mts` reuses `netlify/functions/llm.mts`
— no logic is duplicated). To deploy:

```bash
# local check
npm run build
npm start                    # tsx render/server.mts → http://localhost:3000
```

For Render's host UI, import the `render.yaml` Blueprint and set `LLM_API_KEY`
and optionally `LLM_MODEL` as service environment variables. The Blueprint
sets `LLM_BASE_URL=https://api.chatanywhere.org/v1`. Offline samples work
without a key.

Because the browser always calls the same-origin `/api/llm` path, the app
code needs no changes between hosts — only the service and its env vars move.

BriefReady uses no database, cookies, local storage or analytics for client messages.
Refresh discards messages and edits. LLM mode sends messages through the server
to the configured provider over HTTPS, subject to that provider's retention
and data-use policies. Offline samples make no model request.

## Architecture

Six-stage pipeline (`src/pipeline`):

```
InputLayer → Preprocessing → LLM extraction (FindingProvider) → Guardrail → Assembler → Brief Studio UI
```

| Stage | File | Role |
|---|---|---|
| Source buffer | `sourceBuffer.ts` | Freeze pasted text; normalise for matching; map normalised offsets back to raw text for highlighting; token budgeting |
| Guardrail | `guardrail.ts` | Case/whitespace-insensitive substring verification; drop ungrounded entries; dedupe |
| Vagueness | `vagueness.ts` | Deterministic lexicon + fixed scoping checklist (`Missing` items are checklist-driven, never model-inferred) |
| Assembler | `assembler.ts` | Brief sections, `To be confirmed` defaults, deterministic question-priority scoring |
| Providers | `providers/fixture.ts`, `providers/llm.ts` | `MockProvider` (default, offline) and `LlmProvider` (free API, structured JSON output, `T ≈ 0.1`) behind one `FindingProvider` interface |

The UI (`src/components`) renders **only** guardrail output. Highlights are computed from the immutable source buffer, never from the DOM.

## Tests

```bash
npm test             # vitest: source buffer, guardrail, assembler, vagueness, end-to-end
npm run typecheck
npm run build
```

## AI disclosure (Round 2 submission requirement)

AI-assisted coding was used throughout construction. Model parameters used by the product:
ChatAnywhere `gpt-4.1-mini` (relay default, overridden by `LLM_MODEL`), temperature `0.1`, JSON structured output
via OpenAI-compatible `response_format: { type: "json_object" }` in relay mode. Exact quotes are verified by the deterministic guardrail; `Missing` findings are
generated against a fixed scoping checklist, not against model interpretation of client intent.

## Known limitations (carried into Round 3)

- Substring checks confirm quote presence, not classification accuracy — review remains human.
- One message at a time; no thread tracking.
- Vagueness vocabulary is English-first.
- Free-tier API quota is low (see above).

## Round 2 verification and sanity baseline

Requirements: Node.js 22.12+ and npm. CI runs lint, tests and production build.

```bash
npm run lint
npm test
npm run build
npm run evaluate
BRIEFREADY_LIVE=1 npm run test:live  # opt-in; requires Netlify Dev on port 8889; sends only synthetic text
```

| Measurement | Result | Scope |
|---|---:|---|
| Fixture quote-grounding sanity check | 13/13 (100%) | Three usable sample fixtures |
| Unsupported prefilled facts | 0/6 (0%) | Same fixtures; quote support, not semantic correctness |
| Vagueness precision | 10/10 (100%) | Five separately labeled synthetic messages |
| Vagueness recall | 10/12 (83.3%) | Misses “intuitive” and “user-friendly” |
| Vagueness F1 | 90.9% | Same five synthetic messages |
| Live extraction (10 Dec 2026) | 0/2 requests succeeded | ChatAnywhere returned invalid finding categories; HTTP 502 |

Labels in `src/pipeline/evaluation.test.ts` were manually specified by the coding
agent, independently of detector output; they are not an independent human evaluation.
Run `npm run evaluate` to reproduce the counts. The latest live check used the updated LLM configuration and failed validation
on both synthetic requests; the second took approximately 16 seconds. The live
integration test is skipped in normal CI to avoid secrets and network dependence.
The email fixture deliberately includes one unsupported Netlify quote to exercise dropping.

Unicode NFKC and lowercase matching map back to raw source offsets. Input is limited
to 1,500 words, 16,000 characters and a conservative estimated 6,000-token budget.
Oversized input is rejected, never silently truncated (a deliberate change from the plan).
No-context checks reject short, numeric/punctuation-only, and repeated-word messages.
They are a heuristic, not a language-understanding classifier.

All unverified checklist decisions default to confirmation questions. Quoted findings
can identify their checklist key; without that evidence the checklist stays open,
even when a human might consider it answered. Classification still needs review.
Requests share a 55-second timeout across the initial call and one schema retry.
No retry is made for HTTP failures. No model error body or API key is logged.

Codex assisted implementation, synthetic labels and tests. Its exact coding model
and sampling parameters were not exposed. Product extraction uses temperature 0.1,
JSON output and deterministic quote verification. No other construction
AI tool is known from this session; the author should supplement earlier tool usage.

## Round 2 acceptance and export

Unclear findings with a verifiable quote are displayed, but their brief values stay
blank / **To be confirmed**. Unverifiable quotes are dropped. This refines the
ambiguous Round 1 wording: a quote can be valid evidence of an unresolved decision
without supporting a confirmed brief value.

The 13/13 grounding count above is a **sanity baseline on three bundled fixtures**,
not a performance result or evidence of general model accuracy. For independent
labeling, fill 5–10 examples in [the blank CSV template](docs/eval-labels-template.csv).
No author labels have been collected yet.

The Brief view includes **Download brief (.md)**. The browser creates a Blob containing
unchanged Confirmed values, To be confirmed defaults, labeled unconfirmed edits,
ranked questions and the ready-to-send message. Export makes no server call.

See [the browser acceptance report](docs/acceptance-report.md) for commands, fixes,
coverage and unverified areas. Run it locally with:

```bash
npx playwright install chromium
npm run test:e2e
```

Latest verification: **57 unit tests and 8 browser tests pass; live extraction failed
on both requests.** See [the refreshed scorecard](docs/acceptance-report.md) and
[machine-readable results](docs/verification-results.json).

### Synthetic sample screenshots

![Triage with pinned source quote](docs/screenshots/triage-pinned.png)
![Editable brief and To be confirmed fields](docs/screenshots/brief.png)
![Ranked questions and client message](docs/screenshots/questions.png)

### Live verification error (10 December 2026)

![Actual ChatAnywhere validation failure](docs/screenshots/live-error.png)

## Netlify deployment

`netlify.toml` builds with Node 22 using `npm run build` and publishes `dist`.
Netlify serves LLM requests through the function at `/api/llm`; the hosted
samples also work without that endpoint. After deploying, verify one bundled sample
and one synthetic custom message in LLM mode.
