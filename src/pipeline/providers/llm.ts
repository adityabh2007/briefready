import type { FindingProvider, LlmFinding } from '../types';

export class LlmProvider implements FindingProvider {
  readonly name = 'LLM';

  async extractFindings(rawInput: string): Promise<LlmFinding[]> {
    const response = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: rawInput }),
    }).catch(() => {
      throw new Error('Could not reach LLM. Check your connection or try a bundled sample.');
    });

    const result = await response.json().catch(() => null);
    if (!response.ok) {
      if (typeof result?.error === 'string') throw new Error(result.error);
      if (response.status === 429) throw new Error('LLM is receiving too many requests. Try again in a minute.');
      throw new Error('LLM is unavailable right now. Try again or use a bundled sample.');
    }
    if (!Array.isArray(result?.findings)) throw new Error('LLM returned an unexpected response. Try again or use a bundled sample.');
    return result.findings;
  }
}
