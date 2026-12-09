# BriefReady — Round 2 Build Plan (The Build)

**Team:** AdiNcorp (solo: Aditya Bhakta)
**Goal:** Ship the fully-functioning MVP of BriefReady during the build window and post it to a public repository.

Round 2's job is to turn the Round 1 plan into a working product: paste a client message in, get back a grounded audit, an editable facts-only brief, and a prioritized question list the user can copy to the client in one click. Everything in this plan maps back to a feature, rule, or milestone in the Round 1 document.

---

## 1. Definition of Done

The Round 2 submission is complete when all of the following hold:

- [ ] Pasted client input (DM, email, or brief snippet, 30–1,500 words) is processed and a result renders in under ~15 s for a typical 500-word message.
- [ ] Side-by-side view shows the raw message with quote pinning: selecting any Confirmed/Unclear finding highlights its exact phrase in the original text.
- [ ] Findings are triaged into the five dimensions (Deliverables, Features, Constraints, Dates and timeline, Responsibilities) and marked Confirmed / Unclear / Missing.
- [ ] Vague and open-decision terms (e.g. "modern", "simple", "quickly", "ASAP", unspecified page count, content owner, host provider, acceptance criteria) are flagged with a one-line description of the decision still to be made.
- [ ] The brief is editable inline; identified facts are pre-filled, all other fields default to *To be confirmed*; user edits persist for the session.
- [ ] A priority list of clarification questions is generated (most timeline/deliverable-impactful first) and a ready-to-send client message is produced from it with one click to clipboard.
- [ ] Sample inputs are bundled; inputs with no usable context are blocked with a message asking for more context.
- [ ] Grounding invariant holds: 100% of displayed Confirmed/Unclear items carry a source quote; 0% of displayed facts are unsupported assertions by the model.
- [ ] No client message is stored in any database; session is stateless.
- [ ] Application is posted to a public repository with README, run instructions, evaluation notes, and AI-disclosure section.

## 2. Scope Boundaries

**In scope (the six features from §5 of the Round 1 plan):**

| # | Feature | Round 2 milestone it satisfies |
|---|---------|-------------------------------|
| F1 | Side-by-side view with quote pinning | "identify quotes in a side by side view" |
| F2 | Five-dimension triage (Confirmed/Unclear/Missing) | "triage quotes into 3 categories" |
| F3 | Vagueness & open-decision detector | "flag vague statements" |
| F4 | Editable facts-only brief and checklist | "provide inline brief editing" |
| F5 | Priority question list + auto-drafted client message | "create default To be confirmed questions, list most critical questions, allow copying to clipboard" |
| F6 | Sample inputs + no-context block | usability requirement for the demo |

**Out of scope for Round 2** (documented as future work; only harden cheap corner cases):

- Thread consolidation, client-reply reconciliation, multi-format export, domain scoping profiles, non-English vagueness vocabulary.
- Automated scoring of question quality (Round 3 qualitative evaluation).

## 3. Architecture and Data Contracts

Single-page React + TypeScript + Tailwind app. No backend: preprocessing, guardrail, and LLM calls all run client-side against the model API. The LLM is the only non-deterministic component; everything downstream of it is deterministic code.

### 3.1 Pipeline (mirrors Round 1 Figure 2)

```
InputLayer ─▶ Preprocessing ─▶ LLMExtraction ─▶ Guardrail ─▶ Assembler ─▶ BriefStudio
```

1. **InputLayer** — pasted text frozen into an immutable `SourceBuffer` (raw string + character-offset index). All later highlighting reads offsets from this buffer, never from re-rendered DOM.
2. **Preprocessing** — Unicode/whitespace normalisation for matching (display still uses the raw buffer), sentence segmentation, subword token estimate and budget check; over-budget input triggers a truncation warning before the API call.
3. **LLMExtraction** — instruction-tuned model, structured-output mode, `T ≈ 0.1`, returning a JSON array of findings. A thin provider interface (`extractFindings(input): Promise<Finding[]>`) keeps the model swappable; a `MockProvider` returning fixture JSON supports offline dev and tests.
   - **Provider: free Gemini API** (Google AI Studio / Generative Language API). Runs entirely client-side via `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with `x-goog-api-key` — Google's REST endpoint sends CORS headers, so no backend or key-protection is needed for the MVP. Structured output uses `generationConfig.responseMimeType = "application/json"` with a `responseSchema` matching §3.2. Model id is read from `VITE_GEMINI_MODEL` (default `gemini-2.0-flash`); swap to a `flash-lite` model if daily quota is tight. **Free-tier limits are low (on the order of a few RPM / ~100–250 RPD — exact numbers must be confirmed against Google's current rate-limit page at build time); that is enough for local dev and the demo but means the submission README must note the quota and that a billing-enabled key or provider swap is the fix.** Keep `MockProvider` as the default so the app works with no key.
4. **Guardrail** — deterministic verifier: case/whitespace-insensitive substring check of every `exact_quote` against the raw input; vagueness-lexicon scan of the input; drops any finding whose quote fails verification; forces unverified or absent fields to *To be confirmed*.
5. **Assembler** — joins verified findings to the brief template, fills confirmed facts, defaults everything else, and computes question priority scores.
6. **BriefStudio** — the UI: split-pane, pinning, triage, editing, checklist, clipboard export.

### 3.2 Finding schema (LLM output contract)

```jsonc
{
  "category": "Deliverables|Features|Constraints|DatesAndTimeline|Responsibilities",
  "status": "Confirmed|Unclear|Missing",
  "exact_quote": "word-for-word span of the client message, or null", // null iff Missing
  "risk_note": "one-line note on why this matters (timeline/deliverable impact)",
  "clarification_question": "question to send the client (Missing & Unclear only)"
}
```

- `Missing` findings are generated against the **fixed scoping checklist** (page count, content owner, host, dates, acceptance criteria, …), never against model inference about client intent — so their `exact_quote` is `null` by design.
- The provider interface also returns the quote's character span; the guardrail re-derives it from the raw buffer to prevent the model inventing offsets.

### 3.3 Brief model

One template per dimension, each field: `{ key, label, value, status, quoteId?, editable: true }`. `status ∈ {confirmed, unclear, to_be_confirmed}`. Editing any field keeps it `to_be_confirmed`-equivalent unless the user confirms it; edits are session-local.

### 3.4 Question priority

Deterministic score, no LLM involvement: `score = severity(status) × dimensionWeight`, with `Missing > Unclear > Confirmed`, `DatesAndTimeline ≈ Constraints ≈ Responsibilities > Deliverables > Features` (schedule and scope commitments block work more than feature preferences). Ties broken by `risk_note` keyword match. The client message is assembled from top questions, grouped and numbered.

## 4. Build Plan, Phase by Phase

Sequenced so the product is demoable even before the LLM is wired: the deterministic core is built and tested first.

### Phase 0 — Scaffold (early)
- Repo initialised (public-ready), React + TypeScript + Vite + Tailwind, ESLint, CI (typecheck + tests + build).
- Shared types (`Finding`, `SourceBuffer`, `BriefField`), component skeleton, split-pane layout.
- Clean commit history from day one (per Round 1 responsibility plan).

### Phase 1 — Deterministic core (no LLM needed)
- `SourceBuffer` + offset index; normalised matcher (case/whitespace-insensitive) mapping matches back to raw-text spans for highlighting.
- Vagueness lexicon (seed list: "modern", "simple", "quickly", "ASAP", "nice", "clean", "basic", "fast", plus the fixed checklist of open decisions: page count, content owner, host provider, deadline, acceptance criteria, budget, revisions).
- Token estimate + budget check with truncation warning.
- Assembler + priority scoring + client-message renderer.
- **Acceptance:** unit tests for matcher, lexicon, priority, and assembler all green; a fixture "LLM output" JSON flows end-to-end into a rendered brief with correct highlights.

### Phase 2 — LLM extraction layer
- Provider interface + real client (structured-output/JSON-schema mode, `T ≈ 0.1`), retry on schema violation, hard cap on input tokens.
- Prompt: strict "no inference, no completion" system instructions; findings must quote verbatim; `Missing` items only from the fixed checklist.
- `MockProvider` with 3–4 fixtures (vague one-liner, email snippet, self-contradicting brief, near-empty input).
- **Acceptance:** real API call returns schema-valid findings; invalid schemas rejected and retried; fixtures reproduce identical UI output without network.

### Phase 3 — UI (BriefStudio)
- Split-pane: left = raw message (frozen, highlightable, scroll-synced); right = tabs or stacked sections: Triage, Brief, Questions.
- Quote pinning: click finding → highlight span on the left; hover highlight → show finding.
- Triage: five dimension groups, status badges, vague-term flags with `risk_note` tooltips.
- Brief: inline editing of every field, `To be confirmed` chips, per-dimension and overall checklist.
- Questions: priority-ordered list with a "copy all as client message" button (clipboard API + toast) and per-question copy.
- No-context input: empty/meaningless paste shows a block message requesting context, no API call.
- Sample inputs: 3–4 bundled buttons loading fixture texts (F6).

### Phase 4 — Hardening, evaluation, and publication
- Edge cases cheap to harden now: very short input, whitespace-only, non-English paste (graceful "best-effort, English-first" notice), API failure/timeout, quote that fails verification (drop + count badge "N items dropped by guardrail" for transparency).
- Evaluation run on the sample set + a hand-labeled subset; record grounding rate, unsupported-claim rate, vagueness precision/recall in the README (these numbers seed the Round 3 report).
- Privacy statement (no storage, model provider named, data in transit to provider only), AI-disclosure section listing every AI tool used during construction with parameters, per event guidelines.
- README: problem, screenshots/GIF, quick start, architecture diagram, how to switch providers; open-source license; push to public repo.

### Suggested cadence (5 build days; compress/expand to the actual window)

| Day | Focus |
|-----|-------|
| 1 | Phase 0 + Phase 1 (matcher, lexicon, assembler) |
| 2 | Phase 1 tests + Phase 2 provider, prompt, schema validation |
| 3 | Phase 3 UI: split-pane, pinning, triage |
| 4 | Phase 3 UI: brief editing, questions, clipboard, samples, no-context block |
| 5 | Phase 4: hardening, evaluation numbers, docs, public repo push, final demo pass |

Buffer rule: if the LLM API misbehaves on day 2, ship on the `MockProvider` path with fixtures and wire the real call last-minute; the demo never depends on network.

## 5. Key Invariants (regression-tested)

1. **Zero-assumption rule:** no brief field is ever populated from model inference; every non-default value traces to a verified quote or a user edit.
2. **Guardrail is authoritative:** the UI renders only Assembler output; raw LLM output is never displayed.
3. **Offset fidelity:** highlights are computed from the immutable `SourceBuffer`, so they survive any re-render or editing.
4. **Statelessness:** no persistence of client messages; a page refresh loses session state by design (documented).

## 6. Risks and Mitigations

| Risk | Mitigation |
|------|-----------|
| Model invents quotes / drifts from schema | Substring verifier + schema validation + retries; unverified items dropped, not repaired |
| Latency/cost on long inputs | Token budget with pre-call warning and truncation; cached sample runs |
| Substring check passes but classification is wrong | Accepted limitation from Round 1; mitigated by inline editing + user review, documented in README |
| Build-window overrun | Deterministic-core-first ordering, MockProvider decouples UI from API, Phase 4 scope is a ranked cut list (hardening > docs polish) |
| Clipboard blocked in browser | `navigator.clipboard` with execCommand fallback + visible copy box |

## 7. Hand-off Notes to Round 3

- Keep the evaluation fixtures and hand-labeled subset; Round 3 tests the "more complicated inputs" against them and needs before/after numbers.
- Corner cases intentionally punted: very short/no-meaning input handling depth, quote-not-in-text cases at scale, accessibility audit, privacy write-up depth.
- The provider interface is the seam for any Round 3 model or feature changes; keep it.
