import { expect, it } from 'vitest';
import { FIXTURES, MockProvider, runPipeline, SourceBuffer } from './index';

// Manually specified labels, independent of the lexicon output; synthetic, not a human study.
const labelled = [
  { text: 'We need a modern website quickly with a simple clean design ASAP.', terms: ['modern', 'quickly', 'simple', 'clean', 'asap'] },
  { text: 'Build three pages with a contact form by 15 January.', terms: [] },
  { text: 'A basic shop should be fast and nice, ideally around this budget.', terms: ['basic', 'fast', 'nice', 'ideally', 'around'] },
  { text: 'Our breakfast menu has a modernism article and a simple-minded character.', terms: [] },
  { text: 'Make it intuitive and user-friendly for our customers.', terms: ['intuitive', 'user-friendly'] },
];

it('reports reproducible fixture grounding and labelled vagueness metrics', async () => {
  let quoted = 0, grounded = 0, facts = 0, unsupported = 0;
  const start = performance.now();
  for (const fixture of FIXTURES) {
    const result = await runPipeline(new MockProvider(), fixture.input);
    for (const finding of result.report.findings.filter(f => f.status !== 'Missing')) {
      quoted++;
      if (finding.span && result.sourceBuffer.rawSpan(finding.span) === finding.exact_quote) grounded++;
    }
    for (const field of result.brief.sections.flatMap(s => s.fields).filter(f => f.status === 'confirmed')) {
      facts++;
      if (!result.sourceBuffer.locate(field.value)) unsupported++;
    }
  }
  let tp = 0, fp = 0, fn = 0;
  for (const row of labelled) {
    const actual = new SourceBuffer(row.text).vagueHits().map(h => h.term);
    tp += actual.filter(term => row.terms.includes(term)).length;
    fp += actual.filter(term => !row.terms.includes(term)).length;
    fn += row.terms.filter(term => !actual.includes(term)).length;
  }
  console.log(JSON.stringify({ quoted, grounded, facts, unsupported, tp, fp, fn, fixtureMilliseconds: Math.round(performance.now() - start) }));
  expect(grounded).toBe(quoted);
  expect(unsupported).toBe(0);
  expect({ tp, fp, fn }).toEqual({ tp: 10, fp: 0, fn: 2 });
});

it('keeps Unicode offsets and blocks meaningless text', () => {
  const buffer = new SourceBuffer('İ We need a ＭＯＤＥＲＮ cafe\u0301 website. Next sentence!');
  expect(buffer.rawSpan(buffer.locate('modern café')!)).toBe('ＭＯＤＥＲＮ cafe\u0301');
  expect(buffer.sentences()).toHaveLength(2);
  expect(new SourceBuffer('hi hi hi hi hi hi').hasContext()).toBe(false);
  expect(new SourceBuffer('123 456 !!! ??? 789 000').hasContext()).toBe(false);
});

it('fills the entire fixed checklist when extraction finds no evidence', async () => {
  const result = await runPipeline(
    { name: 'empty', extractFindings: async () => [] },
    'Please send us a proposal for your services.',
  );
  expect(result.report.findings.length).toBeGreaterThanOrEqual(8);
  expect(result.brief.sections.every(s => s.fields.length > 0)).toBe(true);
});
