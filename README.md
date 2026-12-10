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

## Using Gemini

Select **Gemini API**, paste your message and choose **Build brief**. No visitor key
is needed. The browser sends the text to the same-site Netlify Function, which
reads the site's Gemini key and model at runtime. Neither is supplied by the browser.

For new setups, use `GEMINI_API_KEY` and optionally `GEMINI_MODEL` in the Netlify
Functions scope. Existing `VITE_GEMINI_API_KEY` and `VITE_GEMINI_MODEL` settings
still work as server-side fallbacks. Vite does not expose either to the browser.
The function calls Google directly with a project-configured key; it does not
use Netlify AI Gateway credentials as a fallback.
Run `netlify dev --port 8889` to use the function locally; plain `npm run dev`
supports the offline samples only.

Google's [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) vary by
project, model and usage tier; inspect your account's active limits in AI Studio.
A 429 response can mean the site's limit of five requests per minute per IP
and domain or Google's shared quota has been reached. Try again later or use
a bundled sample.
The default remains `gemini-2.5-flash`; verify access before demos and consult
[model deprecations](https://ai.google.dev/gemini-api/docs/deprecations).

## Hosting

BriefReady is a plain static bundle plus one API bridge, so it runs on any
host that can serve `dist/` and execute a Node service.

**Netlify** (currently used): the static bundle plus the same `/api/gemini`
handler, configured in `netlify/` and `netlify.toml`.

**Render**: one Node service serves the bundle *and* bridges `/api/gemini` to
the exact same handler (`render/app.mts` reuses `netlify/functions/gemini.mts`
— no logic is duplicated). To deploy:

```bash
# local check
npm run build
npm start                    # tsx render/server.mts → http://localhost:3000
```

For Render's host UI, import the `render.yaml` Blueprint
(render.com/new → Blueprint) and set `GEMINI_API_KEY` (and optionally
`GEMINI_MODEL`) as service env vars — the same variable names the Netlify
function reads. The offline samples work with no key.

**Relay mode (used on Render):** the Blueprint pre-fills
`GEMINI_RELAY_BASE_URL=https://api.chatanywhere.org/v1`, so the live Gemini
path is served through the OpenAI-compatible chatanywhere relay instead of
Google's API. When this var is set, `GEMINI_API_KEY` must be the relay's API
key, and the extraction is POSTed to the relay's `/chat/completions` with the
same rules and findings contract. To instead call Google directly from Render,
leave `GEMINI_RELAY_BASE_URL` unset and put a Google project key in
`GEMINI_API_KEY`. The credential-isolation guard still applies: a Netlify AI
Gateway key is never sent to either endpoint.

Because the browser always calls the same-origin `/api/gemini` path, the app
code needs no changes between hosts — only the service and its env vars move.

BriefReady uses no database, cookies, local storage or analytics for client messages.
Refresh discards messages and edits. Gemini mode sends the message through Netlify
to Google over HTTPS. Provider retention and data use are governed by
[Google's API terms](https://ai.google.dev/gemini-api/terms); free-tier data may be
used to improve products. Offline samples make no model request.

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
| Providers | `providers/fixture.ts`, `providers/gemini.ts` | `MockProvider` (default, offline) and `GeminiProvider` (free API, structured JSON output, `T ≈ 0.1`) behind one `FindingProvider` interface |

The UI (`src/components`) renders **only** guardrail output. Highlights are computed from the immutable source buffer, never from the DOM.

## Tests

```bash
npm test             # vitest: source buffer, guardrail, assembler, vagueness, end-to-end
npm run typecheck
npm run build
```

## AI disclosure (Round 2 submission requirement)

AI-assisted coding was used throughout construction. Model parameters used by the product:
Gemini `gemini-2.5-flash` (default, overridden by `GEMINI_MODEL`), temperature `0.1`, JSON structured output
via `responseSchema`. Exact quotes are verified by the deterministic guardrail; `Missing` findings are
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
| Live extraction | 8.586 seconds, 0 dropped | One synthetic 467-word Gemini request |

Labels in `src/pipeline/evaluation.test.ts` were manually specified by the coding
agent, independently of detector output; they are not an independent human evaluation.
Run `npm run evaluate` to reproduce the counts. Sample fixture processing took
15 ms in one local run. Live timing is one observation, not an SLA. The live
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
Requests share a 15-second timeout across the initial call and one schema retry.
No retry is made for HTTP failures. No model error body or API key is logged.

Codex assisted implementation, synthetic labels and tests. Its exact coding model
and sampling parameters were not exposed. Product extraction uses temperature 0.1,
JSON schema output and deterministic quote verification. No other construction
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

### Synthetic sample screenshots

![Triage with pinned source quote](docs/screenshots/triage-pinned.png)
![Editable brief and To be confirmed fields](docs/screenshots/brief.png)
![Ranked questions and client message](docs/screenshots/questions.png)

## Netlify deployment

`netlify.toml` builds with Node 22 using `npm run build` and publishes `dist`.
Netlify serves Gemini requests through the function at `/api/gemini`; the hosted
samples also work without that endpoint. After deploying, verify one bundled sample
and one synthetic custom message in Gemini mode.
