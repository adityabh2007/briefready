import { describe, expect, it } from 'vitest';
import { runPipeline, FIXTURES, MockProvider, SourceBuffer, runGuardrail, assembleFindings } from './index';

describe('Round 2 guarantees', () => {
  it('blocks empty context before calling a provider', async () => {
    const result = await runPipeline({ name: 'never', extractFindings: async () => { throw new Error('called'); } }, 'Hi');
    expect(result.report.noContext).toBe(true);
  });
  it('only prefills facts from source quotes', async () => {
    for (const fixture of FIXTURES.slice(0, 3)) {
      const result = await runPipeline(new MockProvider(), fixture.input);
      for (const field of result.brief.sections.flatMap(s => s.fields)) {
        if (field.status === 'confirmed') expect(result.sourceBuffer.locate(field.value)).not.toBeNull();
        else expect(field.value).toBe('');
      }
    }
  });
  it('rejects invented missing checklist entries', () => {
    const report = runGuardrail(new SourceBuffer('We need a website for our business launch.'), [{
      category: 'Features', status: 'Missing', exact_quote: null,
      item_key: 'invented', risk_note: 'Invented', clarification_question: 'Invented?',
    }]);
    expect(report.droppedCount).toBe(1);
    expect(assembleFindings(report.findings, 1).questions).toEqual([]);
  });
});
