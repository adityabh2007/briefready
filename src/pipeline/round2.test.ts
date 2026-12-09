import { describe, expect, it } from 'vitest';
import { runPipeline, FIXTURES, MockProvider, SourceBuffer, runGuardrail, assembleFindings } from './index';
import { GeminiProvider } from './providers/gemini';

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
  it('retries malformed model output and uses a header for the key', async () => {
    let calls = 0;
    const provider = new GeminiProvider({ apiKey: 'test', fetchImpl: (async (url, init) => {
      expect(String(url)).not.toContain('test');
      expect(init?.headers).toHaveProperty('x-goog-api-key', 'test');
      calls++;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: calls === 1 ? 'null' : '{"findings":[]}' }] } }] }));
    }) as typeof fetch });
    expect(await provider.extractFindings('We need a website for our business launch.')).toEqual([]);
    expect(calls).toBe(2);
  });
  it('rejects oversized input before network access', async () => {
    const provider = new GeminiProvider({ apiKey: 'test', fetchImpl: (async () => { throw new Error('network called'); }) as typeof fetch });
    await expect(provider.extractFindings('word '.repeat(1501))).rejects.toThrow('shorten');
  });
});

it('fails closed after two invalid schema responses', async () => {
  let calls = 0;
  const provider = new GeminiProvider({ apiKey: 'test', fetchImpl: (async () => {
    calls++;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"findings":[{}]}' }] } }] }));
  }) as typeof fetch });
  await expect(provider.extractFindings('We need a website for our new business.')).rejects.toThrow('invalid finding');
  expect(calls).toBe(2);
});

it('reports HTTP errors without exposing provider response bodies', async () => {
  const provider = new GeminiProvider({ apiKey: 'test', fetchImpl: (async () => new Response('sensitive response', { status: 429 })) as typeof fetch });
  await expect(provider.extractFindings('We need a website for our new business.')).rejects.toThrow('Gemini API 429');
});
