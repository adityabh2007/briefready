import type { FindingProvider, LlmFinding } from '../types';

export class GeminiProvider implements FindingProvider {
  readonly name = 'Gemini';

  async extractFindings(rawInput: string): Promise<LlmFinding[]> {
    const response = await fetch('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: rawInput }),
    }).catch(() => {
      throw new Error('Could not reach Gemini. Check your connection or try a bundled sample.');
    });

    const result = await response.json().catch(() => null);
    if (!response.ok) {
      if (typeof result?.error === 'string') throw new Error(result.error);
      if (response.status === 429) throw new Error('Gemini is receiving too many requests. Try again in a minute.');
      throw new Error('Gemini is unavailable right now. Try again or use a bundled sample.');
    }
    if (!Array.isArray(result?.findings)) throw new Error('Gemini returned an unexpected response. Try again or use a bundled sample.');
    return result.findings;
  }
}
