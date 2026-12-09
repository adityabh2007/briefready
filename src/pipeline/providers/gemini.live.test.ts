import { expect, it } from 'vitest';
import { runPipeline, type LlmFinding } from '../index';

it.skipIf(process.env.BRIEFREADY_LIVE !== '1')('extracts a synthetic 500-word message through Netlify Dev', async () => {
  const input = 'We need a three-page website with a contact form. Our budget is $2000. I will supply all text and images. Launch is January 15, 2027. ' +
    'The audience is our existing customers who want to learn about the services we offer and contact our team for details. '.repeat(21);
  const start = performance.now();
  const result = await runPipeline({
    name: 'Gemini',
    async extractFindings(rawInput) {
      const response = await fetch('http://localhost:8889/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: rawInput }),
      });
      expect(response.status).toBe(200);
      const { findings } = await response.json() as { findings: LlmFinding[] };
      return findings;
    },
  }, input);
  expect(result.report.findings.some(f => f.status !== 'Missing')).toBe(true);
  expect(result.report.findings.filter(f => f.status !== 'Missing').every(f => f.span !== null)).toBe(true);
  console.log(JSON.stringify({ liveMilliseconds: Math.round(performance.now() - start), words: input.split(/\s+/).length, verifiedFindings: result.report.findings.length, dropped: result.report.droppedCount }));
}, 30000);
