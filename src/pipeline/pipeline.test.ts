import { describe, expect, it } from 'vitest';
import { runPipeline, noContextMessage } from './index';
import { MockProvider, FIXTURES } from './providers/fixture';

describe('runPipeline (end-to-end, offline)', () => {
  it('processes a fixture DM into a grounded brief with ranked questions', async () => {
    const fixture = FIXTURES.find((f) => f.id === 'vague-oneliner')!;
    const res = await runPipeline(new MockProvider(), fixture.input);

    expect(res.report.noContext).toBe(false);
    // Grounding invariant: every Confirmed/Unclear finding has a verified span.
    for (const f of res.report.findings) {
      if (f.status === 'Confirmed' || f.status === 'Unclear') {
        expect(f.span, `finding "${f.exact_quote}" must be located in source`).not.toBeNull();
      } else {
        expect(f.span).toBeNull();
      }
    }
    // Vague DM: the vague lexicon must flag "modern"/"quickly"/"ASAP".
    const vagueTerms = res.vagueHits.map((v) => v.term);
    expect(vagueTerms).toEqual(expect.arrayContaining(['modern', 'quickly', 'asap', 'simple']));
    // Questions are ranked, and the client message contains the top one.
    expect(res.brief.questions.length).toBeGreaterThan(0);
    expect(res.clientMessage).toContain('1.');
    expect(res.clientMessage).toContain(res.brief.questions[0].finding.clarification_question);
  });

  it('blocks near-empty input with noContext and no fabricated findings', async () => {
    const fixture = FIXTURES.find((f) => f.id === 'near-empty')!;
    const res = await runPipeline(new MockProvider(), fixture.input);
    expect(res.report.noContext).toBe(true);
    expect(res.report.findings).toHaveLength(0);
    expect(res.clientMessage).toBe('');
    expect(noContextMessage()).toMatch(/too little context/i);
  });

  it('drops invented quotes (a provider lying about the source)', async () => {
    // Simulate a hallucinating provider: quote that is not in the input.
    const res = await runPipeline(
      {
        name: 'lying',
        extractFindings: () =>
          Promise.resolve([
            {
              category: 'Deliverables',
              status: 'Confirmed',
              exact_quote: 'a 12-page brochure with a CMS and blog',
              risk_note: 'invented',
              clarification_question: null,
              item_key: null,
            },
          ]),
      },
      'Please provide a quote for your design services for a personal project.',
    );
    expect(res.report.droppedCount).toBe(1);
    expect(res.report.findings.every(f => f.status === 'Missing')).toBe(true);
    expect(res.brief.questions.length).toBeGreaterThanOrEqual(8);
  });
});
