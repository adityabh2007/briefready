# BriefReady — Round 3
 
Built by AdiNcorp. A clearer start to every project.
BriefReady is a scoping tool used to extract client requirements from informal requests. It never guesses the answers.
Paste a client's first message (DM, email or brief snippet) and get:
 
- Each audit finding, whether Confirmed or Unclear, is supported by a quote from the source message.
- An editable brief containing only facts is generated, based on five fields: Deliverables, Features, Constraints, Dates & timeline, Responsibilities. For any unpopulated fields, ‘To be confirmed’ is displayed.
- A list of prioritized questions is generated, as well as a client message with copy to clipboard and markdown download functionality.
- **Thread consolidation** (Round 3): when the client replies to a question, paste the reply and BriefReady folds it into the same brief — resolving open items, adding new findings, and flagging contradictions.
- **Domain scoping** (Round 3): the pipeline detects the project type (web, mobile, e-commerce, brand) and layers domain-specific checklist items and vague terms on top of the base set.
 
The ‘zero-assumption’ rule means that suggestions are made by the language model but only validated findings are output.
 
> Repository: https://github.com/adityabh2007/briefready · License: MIT
> Final commit: <sub>set the full 40-character SHA of the pushed round-3 commit, plus its CI run link, after pushing.</sub> The round-2 reference commit and its CI run are superseded by this round's changes and no longer exist on the branch.
 
## Run
 
Requires Node.js 22.12+ and npm.
 
```bash
npm install
npm run dev          # http://localhost:5173
```
 
As a default, the app is fully offline and uses a mock provider with four sample inputs; vague direct message, an email brief, contradictory request and an empty request. For processing of custom text, LLM mode must be enabled (described below).
 
## Using LLM mode
 
Select **LLM API**, paste your message and choose **Build brief**. The browser calls the same-origin `/api/llm` path, and the server reads provider credentials at runtime, so no key is ever shipped in the browser bundle.
 
The server talks to an OpenAI-compatible relay (ChatAnywhere) through the `/chat/completions` endpoint, using Bearer authentication and JSON output. Configure these server-side environment variables:
 
```env
LLM_API_KEY=<your-chatanywhere-key>
LLM_BASE_URL=https://api.chatanywhere.org/v1
LLM_MODEL=gpt-4.1-mini
```
 
To run the API locally, build the app and start the server:
 
```bash
npm run build
PORT=8889 node --env-file=.env --import tsx render/server.mts
```
 
Put the settings above in `.env`. Plain `npm run dev` works with the offline samples only. If rate limits are exceeded, the server returns an HTTP 429 error.
 
**Current status:** LLM mode is not yet reliable. See [Known issues](#known-issues).
 
## Hosting
 
BriefReady is a static bundle plus one small API route. It can run on any host that serves `dist/` and runs a Node service.
 
On Render, one Node service serves both the bundle and `/api/llm` (via `render/app.mts` and `render/llm.mts`):
 
```bash
# local check
npm run build
npm start            # tsx render/server.mts → http://localhost:3000
```
 
In Render's dashboard, import the `render.yaml` Blueprint and set `LLM_API_KEY` (and optionally `LLM_MODEL`) as service environment variables. The Blueprint sets `LLM_BASE_URL=https://api.chatanywhere.org/v1`. Offline samples work without a key.
 
Because the browser always calls the same-origin `/api/llm` path, moving between hosts requires only changing environment variables.
 
**Deployment status:** not deployed. No public URL exists yet; the app is verified locally via the Render Blueprint (`render.yaml`). Abuse protection on the public endpoint: none of our own. The static bundle is unauthenticated and the LLM route is a shared-key relay, so the only protection is the relay's shared quota, which returns HTTP 429 when exhausted. There is no per-IP rate limit or per-user usage cap.
 
## Privacy
 
BriefReady does not use databases, cookies, local storage or analytics to process client messages. Messages, edits and input text are temporary and vanish upon refresh.
 
Offline samples do not leave the browser. While in LLM mode, the message is sent via HTTPS to the server and forwarded on to the relay and model provider. Data is subject to the data use policy of those parties and other intermediaries. Therefore, do not send sensitive client data while in LLM mode.
 
The markdown download is built locally on the browser.
 
## Architecture
 
Six-stage pipeline (`src/pipeline`):
 
```
InputLayer → Preprocessing → LLM extraction (FindingProvider) → Guardrail → Assembler → Brief Studio UI
```
 
| Stage | File | Role |
|---|---|---|
| Source buffer | `sourceBuffer.ts` | Freezes pasted text, normalizes it for matching, maps normalized offsets back to raw text for highlighting, and enforces the token budget |
| Guardrail | `guardrail.ts` | Case- and whitespace-insensitive substring verification; drops ungrounded entries; removes duplicates |
| Vagueness | `vagueness.ts` | Deterministic vagueness lexicon and fixed scoping checklist (Missing items are checklist-driven, never model-inferred) |
| Assembler | `assembler.ts` | Builds brief sections, applies "To be confirmed" defaults, scores question priority deterministically |
| Providers | `providers/fixture.ts`, `providers/llm.ts` | Mock provider (default, offline) and LLM provider (OpenAI-compatible relay, JSON output, temperature 0.1) behind one `FindingProvider` interface |
 
The UI (`src/components`) renders only guardrail output. Highlights refer to the raw text input rather than the DOM.
 
## Tests
 
```bash
npm run lint
npm test             # vitest: source buffer, guardrail, assembler, vagueness, end-to-end
npm run typecheck
npm run build
npm run evaluate
```
 
Browser tests (Chromium only):
 
```bash
npx playwright install chromium
npm run build
npm run test:e2e
```
 
Opt-in live test (requires the Render server on port 8889; sends only synthetic text):
 
```bash
BRIEFREADY_LIVE=1 npm run test:live
```
 
In the last local run, 92 unit tests passed (12 files, 1 skipped). Browser acceptance tests are opt-in via `npm run test:e2e`. See the [browser acceptance report](docs/acceptance-report.md) for commands, fixes, coverage and unverified areas.
 
## Round 3 behavior notes
 
**Unclear findings.** A finding of ‘Unclear’ which can be backed by a quote is logged in the audit; the brief value is left blank, marked ‘To be confirmed’. Quotes can provide context as to why a point is unclear, without justifying brief values. Finding quotes which can’t be located in the original source are excluded and added to the count.
 
**Export.** The brief can be downloaded via the **Download .md** button. This includes confirmed brief values, any unconfirmed (edited) values, the ranked questions and the message to the client. The file is generated in the browser using a Blob.
 
**Thread consolidation.** A client reply is reconciled against the current brief: findings are matched by `item_key` (checklist items), by category + quote overlap (free-form), and two confirmed findings with different content are flagged as a contradiction. Resolving an open field with a confirmed reply upgrades it; the question list is re-ranked so resolved questions drop out and new open ones appear. The offline sample set includes one bundled reply (on the Email-brief sample) so the thread feature is demonstrable with no network or login.
 
## Evaluation (sanity baseline)
 
These are small-sample sanity checks, not performance results.
 
| Measurement | Result | Scope |
|---|---:|---|
| Fixture quote grounding | 13/13 (100%) | Three usable bundled fixtures |
| Unsupported prefilled facts | 0/6 (0%) | Same fixtures; tests quote support, not semantic correctness |
| Vagueness precision | 10/10 (100%) | Five separately labeled synthetic messages |
| Vagueness recall | 10/12 (83.3%) | Misses "intuitive" and "user-friendly" |
| Vagueness F1 | 90.9% | Same five messages |
 
The AI coding agent wrote the evaluation labels. Therefore, they do not constitute an independent human evaluation. Grounding proves presence of a quote in the source text, not model classification correctness.
 
## Known issues
 
No live extraction with the LLM occurred during the latest run (10 December 2026). Both synthetic requests failed: the relay model predicted category names that are not in the permitted set, and the server responded with HTTP 502. No claim of live extraction is made in this document. Details are in the [refreshed scorecard](docs/acceptance-report.md) and the [machine-readable results](docs/verification-results.json).
 
![ChatAnywhere validation failure](docs/screenshots/live-error.png)
 
Possible explanation (unconfirmed): JSON-object mode does not enforce an enum constraint, which allows the model to produce invalid category names. Proposed solution: include acceptable category names in the prompt and normalize near-matches (case, white space) before validating. This solution does not relax checking of quotes.
 
## Known limitations
 
- Verification checks presence, not classification of a quote. Manual review is required for all findings.
- Thread consolidation (Round 3) matches findings across messages by item_key, quote overlap, and category; it does not model free-form multi-turn dialogue beyond a reply-to-question.
- The vagueness vocabulary is English-first.
- Domain detection (Round 3) is keyword-based and covers web, mobile, e-commerce, and brand; niche verticals (logistics, fintech, healthcare, etc.) fall back to the generic checklist.
- The free tier relay has a very low rate limit and is blocked easily. Retry with exponential backoff, caching or queueing is required.
- Browser testing was limited to Chromium. Verification with other browsers, physical devices, screen readers and native tooltips was not conducted. Only serious/critical errors reported by the Axe tool were addressed, which do not constitute a full accessibility audit.
- No-context detection, token estimation and the non-English notice are heuristics.
 
## Synthetic sample screenshots
 
![Triage with pinned source quote](docs/screenshots/triage-pinned.png)
![Editable brief with To be confirmed fields](docs/screenshots/brief.png)
![Ranked questions and client message](docs/screenshots/questions.png)
 
## AI disclosure
 
- Claude was used for implementation, writing tests and documentation as well as synthetic evaluation labels. Details regarding Claude version and sampling parameters were not accessible during the session.
- **Product runtime:** LLM mode uses ChatAnywhere `gpt-4.1-mini` (default, overridable with `LLM_MODEL` env var) at temperature 0.1, with JSON output through `response_format: { type: "json_object" }`. `The older version with GEMINI compatibility was removed due to too many rate restrictions and limits`.
- The model was not used to evaluate exact quotes; instead a deterministic validation script was used for this purpose.
