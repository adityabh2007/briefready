import { describe, expect, it } from 'vitest';
import { runGuardrail } from './guardrail';
import { SourceBuffer } from './sourceBuffer';
import type { LlmFinding } from './types';

const source =
  'Hi! Can you build me a modern looking website quickly? It should be simple and clean, and I need it ASAP.';

function buf() {
  return new SourceBuffer(source);
}

describe('runGuardrail', () => {
  it('keeps a Confirmed finding whose quote really appears in the source', () => {
    const findings: LlmFinding[] = [
      {
        category: 'Deliverables',
        status: 'Confirmed',
        exact_quote: 'website',
        risk_note: 'x',
        clarification_question: null,
        item_key: null,
      },
    ];
    const rep = runGuardrail(buf(), findings);
    expect(rep.noContext).toBe(false);
    expect(rep.droppedCount).toBe(0);
    expect(rep.findings[0].span).not.toBeNull();
  });

  it('drops a finding whose quote the model invented (not in the source)', () => {
    const findings: LlmFinding[] = [
      {
        category: 'Deliverables',
        status: 'Confirmed',
        exact_quote: 'a twelve page brochure site with a blog',
        risk_note: 'invented detail',
        clarification_question: null,
        item_key: null,
      },
    ];
    const rep = runGuardrail(buf(), findings);
    expect(rep.droppedCount).toBe(1);
    expect(rep.findings).toHaveLength(0);
  });

  it('drops a Confirmed finding with an empty quote', () => {
    const findings: LlmFinding[] = [
      {
        category: 'Features',
        status: 'Confirmed',
        exact_quote: '',
        risk_note: 'no quote',
        clarification_question: null,
        item_key: null,
      },
    ];
    expect(runGuardrail(buf(), findings).droppedCount).toBe(1);
  });

  it('always keeps Missing (checklist) findings and forces their quote to null', () => {
    const findings: LlmFinding[] = [
      {
        category: 'Constraints',
        status: 'Missing',
        exact_quote: 'we should ignore this quote',
        risk_note: 'no budget stated',
        clarification_question: 'What is your budget?',
        item_key: 'budget',
      },
    ];
    const rep = runGuardrail(buf(), findings);
    expect(rep.findings).toHaveLength(1);
    expect(rep.findings[0].exact_quote).toBeNull();
    expect(rep.findings[0].span).toBeNull();
  });

  it('dedupes repeated Missing items by checklist key', () => {
    const mk = (): LlmFinding => ({
      category: 'DatesAndTimeline',
      status: 'Missing',
      exact_quote: null,
      risk_note: 'no deadline',
      clarification_question: 'When is the deadline?',
      item_key: 'deadline',
    });
    const rep = runGuardrail(buf(), [mk(), mk()]);
    expect(rep.findings).toHaveLength(1);
    expect(rep.droppedCount).toBe(1);
  });

  it('returns noContext for a too-short source', () => {
    const rep = runGuardrail(new SourceBuffer('Hi'), []);
    expect(rep.noContext).toBe(true);
  });
});


it.each([
  ['Budget is around $2,000.', 'Unclear'],
  ['Budget is approximately $2,000.', 'Unclear'],
  ['Please keep it fast and mobile friendly.', 'Unclear'],
  ['Budget is $2,000.', 'Confirmed'],
])('checks ambiguity independently of the model: %s', (quote, status) => {
  const buffer = new SourceBuffer(`We need a website for our business. ${quote}`);
  const report = runGuardrail(buffer, [{
    category: 'Constraints', status: 'Confirmed', exact_quote: quote,
    risk_note: 'Confirmed by model', clarification_question: '', item_key: 'budget',
  }]);
  expect(report.findings[0]).toMatchObject({ status, exact_quote: quote, item_key: 'budget' });
  expect(buffer.rawSpan(report.findings[0].span!)).toBe(quote);
  if (status === 'Unclear') {
    expect(report.findings[0].clarification_question).toBeTruthy();
    expect(report.findings[0].risk_note).not.toBe('Confirmed by model');
  }
});
