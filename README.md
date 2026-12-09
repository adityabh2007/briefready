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

To use a real model, get a free key from [Google AI Studio](https://aistudio.google.com/app/apikey) and either:

- copy `.env.example` to `.env` and set `VITE_GEMINI_API_KEY` (and optionally `VITE_GEMINI_MODEL`), restart `npm run dev`; or
- paste the key directly into the **Free Gemini** field in the UI.

The call goes straight from the browser to `generativelanguage.googleapis.com` (CORS-enabled, no backend). The key is held in the browser and used in transit only; **no client message is stored anywhere** (stateless by design).

> **Quota note:** the free (non-billed) tier has low request limits (order of a few requests/minute and a few hundred/day — check Google's current rate-limit page). That is enough for dev and demos; a billed key or swapping providers (the `FindingProvider` interface) is the fix for real usage.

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
Gemini `gemini-2.0-flash` (default, `VITE_GEMINI_MODEL`), temperature `0.1`, JSON structured output
via `responseSchema`. Exact quotes are verified by the deterministic guardrail; `Missing` findings are
generated against a fixed scoping checklist, not against model interpretation of client intent.

## Known limitations (carried into Round 3)

- Substring checks confirm quote presence, not classification accuracy — review remains human.
- One message at a time; no thread tracking.
- Vagueness vocabulary is English-first.
- Free-tier API quota is low (see above).
