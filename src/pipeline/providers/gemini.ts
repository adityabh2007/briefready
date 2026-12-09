/**
 * Free Gemini provider (plan.md §3.1 stage 3).
 *
 * Calls the Google Generative Language API directly from the browser —
 * `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
 * sends CORS headers, so no backend or key-proxy is needed for the MVP.
 * Structured output via `responseMimeType: application/json` + `responseSchema`.
 *
 * The API key comes from the browser (Vite env or a settings field) and is
 * used in-transit only; nothing client-message-related is stored (invariant 4).
 * Free-tier rate limits are low — the README must state the quota, and a
 * billing-enabled key or a different provider is the fix if you hit it.
 */
import type { FindingProvider, LlmFinding, ProviderOptions } from '../types';
import { SourceBuffer } from '../sourceBuffer';

export interface GeminiOptions extends ProviderOptions {
  apiKey?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}

const DEFAULT_MODEL = 'gemini-2.0-flash';

/** JSON schema matching the LlmFinding contract (§3.2). */
const FINDINGS_SCHEMA = {
  type: 'OBJECT' as const,
  properties: {
    findings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          category: {
            type: 'STRING',
            enum: ['Deliverables', 'Features', 'Constraints', 'DatesAndTimeline', 'Responsibilities'],
          },
          status: { type: 'STRING', enum: ['Confirmed', 'Unclear', 'Missing'] },
          exact_quote: { type: 'STRING', description: 'Verbatim span, empty string when Missing.' },
          risk_note: { type: 'STRING' },
          clarification_question: { type: 'STRING', description: 'Empty string when Confirmed.' },
          item_key: {
            type: 'STRING',
            description: 'For Missing findings: one of page_count|content_owner|host_provider|deadline|acceptance_criteria|budget|revision_rounds|success_metric. Empty string otherwise.',
          },
        },
      },
    },
  },
};

export class GeminiProvider implements FindingProvider {
  constructor(private readonly opts: GeminiOptions = {}) {
    this.name = `Gemini ${opts.model ?? DEFAULT_MODEL} (free tier)`;
  }

  readonly name: string;

  async extractFindings(rawInput: string, runOpts?: ProviderOptions): Promise<LlmFinding[]> {
    const apiKey = this.opts.apiKey ?? (import.meta.env.VITE_GEMINI_API_KEY as string | undefined);
    if (!apiKey) {
      throw new Error('No Gemini API key. Add VITE_GEMINI_API_KEY or use the MockProvider (default).');
    }
    const fetchImpl = this.opts.fetchImpl ?? fetch;
    const model = this.opts.model ?? DEFAULT_MODEL;

    const buffer = new SourceBuffer(rawInput);
    // Token budgeting (plan.md §6.3): warn when the input exceeds the safe
    // 2,000-token threshold so the user knows a part may be truncated.
    const warning = buffer.tokenBudgetWarning();
    if (warning) runOpts?.onWarning?.(warning);

    const system = SYSTEM_PROMPT;
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: rawInput }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: FINDINGS_SCHEMA,
      },
    };

    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      const detail = await safeText(res);
      throw new Error(`Gemini API ${res.status}: ${detail.slice(0, 200)}`);
    }
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return parseFindings(text);
  }
}

const SYSTEM_PROMPT = `You are the extraction stage of BriefReady, a grounded scoping filter. Rules:
- Extract ONLY. Never infer, complete, or add information the client did not write.
- For Confirmed/Unclear items, exact_quote MUST be a verbatim substring of the client message (word-for-word). If you cannot quote it exactly, do not emit the item.
- For Missing items, exact_quote must be empty and item_key MUST be one of the fixed scoping-checklist keys (page_count, content_owner, host_provider, deadline, acceptance_criteria, budget, revision_rounds, success_metric). Missing items come from that checklist only, never from your interpretation of intent.
- Keep risk_note to one line about timeline/deliverable impact.
- Emission cap: at most 12 Confirmed/Unclear items and 6 Missing items.
Return JSON of the form {"findings": [...]} matching the provided schema.`;

function parseFindings(text: string): LlmFinding[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // Model returned non-JSON despite responseMimeType — treat as no findings.
    return [];
  }
  const arr = (data as { findings?: unknown }).findings;
  if (!Array.isArray(arr)) return [];
  const CATS = new Set(['Deliverables', 'Features', 'Constraints', 'DatesAndTimeline', 'Responsibilities']);
  const STATUS = new Set(['Confirmed', 'Unclear', 'Missing']);
  const out: LlmFinding[] = [];
  for (const row of arr as LlmFinding[]) {
    if (!row || typeof row !== 'object') continue;
    if (!CATS.has(row.category) || !STATUS.has(row.status)) continue;
    out.push({
      category: row.category,
      status: row.status,
      exact_quote: typeof row.exact_quote === 'string' ? row.exact_quote : row.status === 'Missing' ? null : '',
      risk_note: typeof row.risk_note === 'string' ? row.risk_note : '',
      clarification_question: typeof row.clarification_question === 'string' ? row.clarification_question : null,
      item_key: typeof row.item_key === 'string' && row.item_key !== '' ? row.item_key : null,
    });
  }
  return out;
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '(no body)';
  }
}
