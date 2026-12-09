import { detectVagueTerms } from './vagueness';
import type { VaguenessHit } from './vagueness';

/**
 * Immutable reference buffer for the pasted client message (plan.md §3.1, stage 1).
 *
 * Two views are kept:
 *  - `raw`: exactly what the user pasted — the only text ever displayed.
 *  - `norm`: the raw text with whitespace runs collapsed to single spaces —
 *    used for quote matching.
 *
 * `norm` and the offset map are built **per character** and stay parallel:
 * `normToRaw[i]` is always the index in `raw` of the character that produced
 * `norm[i]`. This is what lets a quote located in the normalised view be
 * highlighted at the exact place in the raw view.
 *
 * Matching is case-insensitive but **not** Unicode-normalising on purpose:
 * the LLM is given the raw text, so its `exact_quote` uses the raw characters
 * (curly quotes, fullwidth, etc.). Matching in the raw character space is the
 * most faithful comparison and avoids dropping legitimate quotes. Full Unicode
 * normalisation is deferred to Round 3 (plan.md §7).
 *
 * Highlighting is computed from this buffer, never from the DOM (invariant 3
 * in plan.md §5: highlights survive re-renders).
 */
export class SourceBuffer {
  readonly raw: string;
  private readonly norm: string;
  /** Parallel to `norm`: normToRaw[i] === index in `raw` of norm[i]. */
  private readonly normToRaw: number[];
  /** Lower-cased, whitespace-normalised view used for case-insensitive search. */
  private readonly normLower: string;
  /** Minimum number of raw words needed before any extraction is attempted. */
  private static readonly MIN_WORDS = 6;
  /** Roughly, how many words map onto one subword token for this class of text. */
  private static readonly WORDS_PER_TOKEN = 0.75;
  /** Above this many estimated tokens the input is truncated before the API call. */
  private static readonly TOKEN_BUDGET = 2000;

  constructor(raw: string) {
    this.raw = raw;
    const map: number[] = [];
    let out = '';
    let prevSpace = false;
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      if (/\s/.test(ch)) {
        // Collapse whitespace runs to a single space so quote matching tolerates
        // chat/email line-break chaos, but keep the offset map parallel: each
        // emitted space maps back to where it first appeared.
        if (!prevSpace && out.length > 0) {
          out += ' ';
          map.push(i);
        }
        prevSpace = true;
      } else {
        out += ch;
        map.push(i);
        prevSpace = false;
      }
    }
    this.norm = out;
    this.normToRaw = map;
    this.normLower = out.toLowerCase();
  }

  wordCount(): number {
    return this.norm.split(' ').filter(Boolean).length;
  }

  /** Rough subword-token estimate used for the pre-API context budget check. */
  estimateTokens(): number {
    // ~0.75 subword tokens per word on English-ish prose, padded for headers.
    return Math.ceil(this.wordCount() * SourceBuffer.WORDS_PER_TOKEN) + 64;
  }

  hasContext(): boolean {
    return this.wordCount() >= SourceBuffer.MIN_WORDS;
  }

  /** A human-readable truncation warning, or null when within the budget. */
  tokenBudgetWarning(): string | null {
    const tokens = this.estimateTokens();
    if (tokens <= SourceBuffer.TOKEN_BUDGET) return null;
    return `Input ≈ ${tokens} subword tokens; the ${tokens - SourceBuffer.TOKEN_BUDGET} tokens beyond the ${SourceBuffer.TOKEN_BUDGET}-token budget may be truncated before the model call.`;
  }

  /**
   * Find `needle` (possibly messy) in the normalised view.
   * Case- and whitespace-insensitive; returns a span into the RAW buffer so
   * the UI can highlight it precisely.
   */
  locate(needle: string): [number, number] | null {
    const needleNorm = needle
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .trim();
    if (needleNorm.length === 0) return null;
    const idx = this.normLower.indexOf(needleNorm);
    if (idx === -1) return null;
    const startRaw = this.normToRaw[idx];
    const endNorm = idx + needleNorm.length;
    // `endNorm` points just past the match: the raw index of the next
    // normalised char is the exclusive end of the span.
    const endRaw = endNorm < this.normToRaw.length ? this.normToRaw[endNorm] : this.raw.length;
    return [startRaw, endRaw];
  }

  rawSpan(span: [number, number]): string {
    return this.raw.slice(span[0], span[1]);
  }

  /**
   * Deterministic vagueness scan over this buffer's normalised view
   * (plan.md F3). Returns hits with spans into the RAW buffer so the UI can
   * highlight them.
   */
  vagueHits(): VaguenessHit[] {
    return detectVagueTerms(this.norm, this.normToRaw, this.raw.length);
  }
}
