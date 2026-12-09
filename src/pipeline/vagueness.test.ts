import { describe, expect, it } from 'vitest';
import { SourceBuffer } from './sourceBuffer';
import { VAGUE_LEXICON, SCOPING_CHECKLIST } from './vagueness';

describe('vagueness detection (via the real SourceBuffer path)', () => {
  it('flags subjective terms and maps each hit back to its raw span', () => {
    const raw = 'make it modern and simple please, and do it quickly';
    const hits = new SourceBuffer(raw).vagueHits();
    const terms = hits.map((h) => h.term);
    expect(terms).toEqual(expect.arrayContaining(['modern', 'simple', 'quickly']));
    for (const h of hits) {
      const spanned = raw.slice(h.span[0], h.span[1]).toLowerCase();
      expect(spanned).toBe(h.term);
    }
  });

  it('does not match a term inside a longer word ("modernization" is not "modern")', () => {
    const raw = 'the modernization of the process should happen fast';
    const hits = new SourceBuffer(raw).vagueHits();
    expect(hits.map((h) => h.term)).not.toContain('modern');
    // "fast" is its own lexicon entry and is a standalone word here, so it is flagged.
    expect(hits.map((h) => h.term)).toContain('fast');
  });

  it('lexicon entries are all unique terms', () => {
    const terms = VAGUE_LEXICON.map((v) => v.term);
    expect(new Set(terms).size).toBe(terms.length);
  });

  it('checklist keys are unique', () => {
    const keys = SCOPING_CHECKLIST.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
