# BriefReady — Round 2 MVP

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

## Using the free Gemini API

To use a real model, get a key from [Google AI Studio](https://aistudio.google.com/app/apikey)
and paste it into the Gemini field. Keys are session-only and are **never read into the
browser bundle from environment variables**. For local integration tests only, set
`VITE_GEMINI_API_KEY` in ignored `.env`; optionally set `VITE_GEMINI_MODEL`.
The model can also be overridden in the UI.

Google's [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) vary by
project, model and usage tier; inspect your account's active limits in AI Studio.
A 429 response requires waiting, changing models/providers, or an appropriate
billing/quota change. There is no universal guaranteed free-tier RPM/RPD.
The default remains `gemini-2.5-flash`; verify access before demos and consult
[model deprecations](https://ai.google.dev/gemini-api/docs/deprecations).

BriefReady uses no database, cookies, local storage or analytics for client messages.
Refresh discards messages, edits and the entered key. Gemini mode sends the message
and key over HTTPS to Google. Provider retention and data use are governed by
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
Gemini `gemini-2.5-flash` (default, `VITE_GEMINI_MODEL`), temperature `0.1`, JSON structured output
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
BRIEFREADY_LIVE=1 npm run test:live  # opt-in; uses local .env, sends only synthetic text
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

## Static deployment (Netlify)

Bundled samples work without a key. **Custom input requires the user's own Gemini
key entered in the session field; BriefReady never stores that key.** Do not add a
shared API key to deployment environment variables.

`netlify.toml` builds with Node 22 using `npm run build` and publishes `dist`.
Vite's default base `/` suits a Netlify site at its domain root. GitHub Pages
subdirectory deployment is not configured.

Deployment has not been performed or verified. Exact steps:

1. Push this reviewed revision to your GitHub repository.
2. In Netlify, select **Add new project → Import an existing project → GitHub**.
3. Select BriefReady and the desired branch. Leave the base directory blank.
4. Confirm build command `npm run build` and publish directory `dist` (from the config).
5. Do not configure a Gemini API key. Select **Deploy**.
6. Open the generated URL, run all four samples and check a Markdown download.
7. If testing custom input, enter your own key in the browser session and review Google's data terms.

The local production build is verified; provider credentials and remote Netlify
build/runtime behavior remain unverified.
