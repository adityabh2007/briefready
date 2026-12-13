import type { Category, LlmFinding, VerifiedFinding, GuardrailReport } from './types';
import { SCOPING_CHECKLIST, VAGUE_LEXICON } from './vagueness';
import { SourceBuffer } from './sourceBuffer';

/**
 * Deterministic guardrail (plan.md §3.1 stage 4, invariant 2).
 *
 * The UI renders only what this function returns; raw LLM output is never
 * shown. Rules:
 *  - Confirmed/Unclear findings must carry a verbatim quote that re-locates in
 *    the source buffer (case/whitespace-insensitive). Unverifiable quotes are
 *    DROPPED, never repaired.
 *  - Missing findings are checklist items: their quote is forced to null by
 *    design, so they always survive (the checklist, not the model, defines them).
 *  - Confirmed quotes containing detected vague terms become Unclear.
 *  - Duplicate (category, quote) pairs keep only the first occurrence.
 */
export function runGuardrail(
  buffer: SourceBuffer,
  raw: LlmFinding[],
  checklist?: import('./vagueness').ScopingChecklistItem[],
): GuardrailReport {
  if (!buffer.hasContext()) {
    return { findings: [], droppedCount: 0, noContext: true };
  }

  const vagueHits = buffer.vagueHits();
  const seen = new Set<string>();
  const kept: VerifiedFinding[] = [];
  let dropped = 0;

  const push = (f: LlmFinding, exact_quote: string | null, span: [number, number] | null) => {
    kept.push({ ...f, exact_quote, span, id: kept.length });
  };

  const effectiveChecklist = checklist ?? SCOPING_CHECKLIST;

  for (let f of raw) {
    if (f.status === 'Missing') {
      const item = effectiveChecklist.find((item) => item.key === f.item_key);
      if (!item) { dropped += 1; continue; }
      f = { ...f, category: item.category as Category, risk_note: item.label + ': to be confirmed', clarification_question: item.question };
      const key = `missing:${f.item_key ?? 'unkeyed'}`;
      if (seen.has(key)) {
        dropped += 1;
        continue;
      }
      seen.add(key);
      push(f, null, null);
      continue;
    }

    // Confirmed / Unclear: the quote is the only thing that legitimises the item.
    const quote = (f.exact_quote ?? '').trim();
    if (quote.length === 0) {
      dropped += 1;
      continue;
    }
    const key = `quote:${f.category}:${normalizeForKey(quote)}`;
    if (seen.has(key)) {
      dropped += 1;
      continue;
    }
    const span = buffer.locate(quote);
    if (span === null) {
      // Quote does not appear in the client message → the model invented it.
      dropped += 1;
      continue;
    }
    if (f.status === 'Confirmed') {
      const hit = vagueHits.find(hit => hit.span[0] >= span[0] && hit.span[1] <= span[1]);
      if (hit) {
        const term = VAGUE_LEXICON.find(entry => entry.term === hit.term);
        f = {
          ...f,
          status: 'Unclear',
          risk_note: term?.note ?? 'Vague wording needs clarification.',
          clarification_question: `What specifically do you mean by “${hit.term}” in “${buffer.rawSpan(span)}”?`,
        };
      }
    }
    seen.add(key);
    push(f, buffer.rawSpan(span), span);
  }

  return { findings: kept, droppedCount: dropped, noContext: false };
}

/** Normalise quotes for dedupe keys: lowercase, collapse whitespace. */
function normalizeForKey(quote: string): string {
  return quote.toLowerCase().replace(/\s+/g, ' ').trim();
}
