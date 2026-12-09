import { describe, expect, it } from 'vitest';
import { SourceBuffer } from './sourceBuffer';

describe('SourceBuffer', () => {
  it('locates a quote case-insensitively and maps it back to the raw buffer', () => {
    const raw = 'Hi! Can you build me a MODERN looking website quickly?';
    const buf = new SourceBuffer(raw);
    const span = buf.locate('modern looking');
    expect(span).not.toBeNull();
    expect(buf.rawSpan(span as [number, number])).toBe('MODERN looking');
  });

  it('collapses internal whitespace so multi-line quotes match single-line pastes', () => {
    const raw = 'We need a\n\n  landing page\nby Friday.';
    const buf = new SourceBuffer(raw);
    const span = buf.locate('landing page by');
    expect(span).not.toBeNull();
  });

  it('returns null when the quote is not in the source', () => {
    const buf = new SourceBuffer('Hello there, world.');
    expect(buf.locate('goodbye')).toBeNull();
  });

  it('reports no context for a very short paste', () => {
    expect(new SourceBuffer('Hi').hasContext()).toBe(false);
    expect(new SourceBuffer('Hi there, hope you are well, tell me about the project').hasContext()).toBe(true);
  });

  it('estimates tokens and flags inputs over the 2000-token budget', () => {
    const buf = new SourceBuffer(' '.repeat(1));
    expect(buf.estimateTokens()).toBeGreaterThan(0);
    const long = Array.from({ length: 4000 }, (_, i) => `word${i}`).join(' ');
    const buf2 = new SourceBuffer(long);
    expect(buf2.estimateTokens()).toBeGreaterThan(2000);
    expect(buf2.tokenBudgetWarning()).not.toBeNull();
  });
});
