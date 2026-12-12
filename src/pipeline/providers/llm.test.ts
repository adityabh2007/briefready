import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import handler from '../../../render/llm.mts';
import { LlmProvider } from './llm';

const site = 'https://briefready.example';
const input = 'We need a website for our new business launch.';
const finding = {
  category: 'Deliverables', status: 'Confirmed', exact_quote: 'a website',
  risk_note: '', clarification_question: '', item_key: '',
};

function request(body: unknown = { input }, origin = site) {
  return new Request(`${site}/api/llm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(body),
  });
}

function modelOutput(text: string) {
  return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
}

// OpenAI-compatible relay reply shape (chatanywhere et al.): the findings JSON
// is carried inside the chat completion's message content.
function relayOutput(jsonText: string) {
  return Response.json({ choices: [{ message: { content: jsonText } }] });
}

beforeEach(() => {
  vi.stubEnv('LLM_API_KEY', undefined);
  vi.stubEnv('LLM_MODEL', undefined);
  vi.stubEnv('LLM_BASE_URL', undefined);
  vi.stubEnv('GEMINI_API_KEY', undefined);
  vi.stubEnv('GEMINI_MODEL', undefined);
  vi.stubEnv('GEMINI_RELAY_BASE_URL', undefined);
  vi.stubEnv('VITE_GEMINI_API_KEY', 'legacy-test-key');
  vi.stubEnv('VITE_GEMINI_MODEL', 'legacy-test-model');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('posts only message text from the browser and uses the configured key and model on the server', async () => {
  const requests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    requests.push(url);
    if (url === '/api/llm') {
      expect(JSON.parse(String(init.body))).toEqual({ input });
      expect(new Headers(init.headers).has('x-goog-api-key')).toBe(false);
      return handler(new Request(`${site}${url}`, init));
    }
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/legacy-test-model:generateContent');
    expect(new Headers(init.headers).get('x-goog-api-key')).toBe('legacy-test-key');
    return modelOutput(JSON.stringify({ findings: [finding] }));
  }));

  expect(await new LlmProvider().extractFindings(input)).toEqual([{ ...finding, item_key: null }]);
  expect(requests).toHaveLength(2);
});

it('routes the same extraction through an OpenAI-compatible relay when GEMINI_RELAY_BASE_URL is set', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'relay-test-key');
  vi.stubEnv('GEMINI_RELAY_BASE_URL', 'https://api.chatanywhere.org/v1/');
  const upstream = vi.fn<typeof fetch>().mockResolvedValue(
    relayOutput(JSON.stringify({ findings: [finding] })),
  );
  vi.stubGlobal('fetch', upstream);

  const response = await handler(request({ input }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ findings: [{ ...finding, item_key: null }] });

  const [url, init] = upstream.mock.calls[0];
  expect(url).toBe('https://api.chatanywhere.org/v1/chat/completions');
  // The relay key is a Bearer credential on the relay endpoint — nothing is
  // sent to Google when relay mode is on.
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer relay-test-key');
  expect(new Headers(init?.headers).get('x-goog-api-key')).toBeNull();
  const sent = JSON.parse(String(init?.body));
  expect(sent.model).toBe('legacy-test-model');
  expect(sent.response_format).toEqual({ type: 'json_object' });
  expect(sent.messages).toEqual([
    { role: 'system', content: expect.stringContaining('grounded scoping filter') },
    { role: 'user', content: input },
  ]);
});

it('prefers server-only configuration and retries malformed model output once', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'server-test-key');
  vi.stubEnv('GEMINI_MODEL', 'server-test-model');
  const upstream = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(modelOutput('null'))
    .mockResolvedValueOnce(modelOutput('{"findings":[]}'));
  vi.stubGlobal('fetch', upstream);

  const response = await handler(request({ input, model: 'ignored-model', apiKey: 'ignored-key' }));
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ findings: [] });
  expect(upstream).toHaveBeenCalledTimes(2);
  for (const [url, init] of upstream.mock.calls) {
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/server-test-model:generateContent');
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('server-test-key');
  }
});

it.each([
  { status: 400, reason: 'API_KEY_INVALID', guidance: 'check the key', kind: 'credentials' },
  { status: 403, reason: 'PERMISSION_DENIED', guidance: 'check API and model access', kind: 'access' },
  { status: 404, reason: 'NOT_FOUND', guidance: 'check the model setting', kind: 'model' },
])('returns safe guidance when Google responds with $status', async ({ status, reason, guidance, kind }) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    error: { details: [{ reason }], message: 'private provider details' },
  }, { status })));

  const response = await handler(request());
  expect(response.status).toBe(503);
  const body = await response.text();
  expect(body).toContain(guidance);
  expect(body).not.toContain('private provider details');
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('LLM rejected the request', { kind, status });
});

it('blocks cross-origin, oversized and low-context input before spending quota', async () => {
  const upstream = vi.fn();
  vi.stubGlobal('fetch', upstream);
  expect((await handler(request({ input }, 'https://another.example'))).status).toBe(403);
  expect((await handler(request({ input: 'word '.repeat(1501) }))).status).toBe(413);
  const lowContext = await handler(request({ input: 'Hi' }));
  expect(await lowContext.json()).toEqual({ findings: [] });
  expect(upstream).not.toHaveBeenCalled();
});

it('fails closed after two invalid schema responses', async () => {
  const upstream = vi.fn(async () => modelOutput('{"findings":[{}]}'));
  vi.stubGlobal('fetch', upstream);
  const response = await handler(request());
  expect(response.status).toBe(502);
  expect(upstream).toHaveBeenCalledTimes(2);
});

it('reports quota and configuration errors without exposing upstream details', async () => {
  const upstream = vi.fn(async () => new Response('private provider details', { status: 429 }));
  vi.stubGlobal('fetch', upstream);
  const response = await handler(request());
  expect(response.status).toBe(429);
  expect(await response.text()).not.toContain('private provider details');
  vi.stubEnv('VITE_GEMINI_API_KEY', undefined);
  expect((await handler(request())).status).toBe(503);
  expect(upstream).toHaveBeenCalledTimes(1);
});

it('shows a useful error when the CDN throttles requests before the function runs', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('Too Many Requests', { status: 429 })));
  await expect(new LlmProvider().extractFindings(input)).rejects.toThrow('too many requests');
});


it.each([
  ['not JSON', 'LLM returned invalid JSON. Please try again.'],
  ['{"findings":[{}]}', 'findings[0]: category must be a string, not null or omitted.'],
])('diagnoses invalid relay output without logging its content: %s', async (content, reason) => {
  vi.stubEnv('GEMINI_RELAY_BASE_URL', 'https://api.chatanywhere.org/v1');
  const upstream = vi.fn().mockImplementation(async () => relayOutput(content));
  vi.stubGlobal('fetch', upstream);
  expect((await handler(request())).status).toBe(502);
  expect(upstream).toHaveBeenCalledTimes(2);
  expect(console.warn).toHaveBeenCalledWith('LLM request failed or returned invalid findings', {
    kind: 'output', reason,
  });
});

it('does not log arbitrary transport error messages', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('private upstream details')));
  expect((await handler(request())).status).toBe(502);
  expect(console.warn).toHaveBeenCalledWith('LLM request failed or returned invalid findings', {
    kind: 'transport', reason: 'Request failed before valid findings were received.',
  });
});


it.each([
  ['not JSON', 'LLM returned invalid JSON. Please try again.'],
  [{ item_key: 'website' }, 'item_key must be a checklist key or empty string (got: "website").'],
  [{ item_key: 'page count' }, null],
  [{ item_key: 'deadline' }, null],
  [{ category: 'dates and timeline' }, null],
  [{ category: 'Date & Timeline' }, null],
  [{ status: 'Unclear', clarification_question: '' }, 'Unclear and Missing require a nonempty clarification_question.'],
  [{ exact_quote: null }, 'exact_quote must be a string, not null or omitted.'],
])('validates relay findings with normalization and safe retry: %s → %s', async (invalidFieldOrText, expectedRule) => {
  vi.stubEnv('GEMINI_RELAY_BASE_URL', 'https://api.chatanywhere.org/v1');

  let fields: Record<string, unknown>;
  if (typeof invalidFieldOrText === 'string' && invalidFieldOrText.startsWith('{')) {
    fields = JSON.parse(invalidFieldOrText);
  } else {
    fields = { ...finding, ...(typeof invalidFieldOrText === 'string' ? {} : invalidFieldOrText) };
  }

  const willRetry = expectedRule !== null;
  const upstream = vi.fn();
  vi.stubGlobal('fetch', upstream);

  if (typeof invalidFieldOrText === 'string' && !invalidFieldOrText.startsWith('{')) {
    upstream
      .mockResolvedValueOnce(relayOutput(invalidFieldOrText))
      .mockResolvedValueOnce(relayOutput(JSON.stringify({ findings: [finding] })));
  } else if (willRetry) {
    upstream
      .mockResolvedValueOnce(relayOutput(JSON.stringify({ findings: [fields] })))
      .mockResolvedValueOnce(relayOutput(JSON.stringify({ findings: [finding] })));
  } else {
    upstream.mockResolvedValue(relayOutput(JSON.stringify({ findings: [fields] })));
  }

  const response = await handler(request());
  if (willRetry) {
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ findings: [{ ...finding, item_key: null }] });
    expect(upstream).toHaveBeenCalledTimes(2);
    const retryBody = JSON.parse(upstream.mock.calls[1][1].body);
    expect(retryBody.messages[2]).toEqual({ role: 'system', content: expect.stringContaining(expectedRule) });
  } else {
    expect(response.status).toBe(200);
    // Normalized results won't match the base finding object — just check they parsed and returned
    const body = await response.json();
    expect(body.findings).toHaveLength(1);
    expect(body.findings[0].category).toBeDefined();
    expect(body.findings[0].status).toBe('Confirmed');
    expect(upstream).toHaveBeenCalledTimes(1);
  }
});


it('uses generic LLM settings in preference to legacy settings', async () => {
  vi.stubEnv('LLM_API_KEY', 'generic-key');
  vi.stubEnv('LLM_MODEL', 'gpt-4.1-mini');
  vi.stubEnv('LLM_BASE_URL', 'https://api.chatanywhere.org/v1');
  vi.stubEnv('GEMINI_RELAY_BASE_URL', 'https://legacy.example/v1');
  const upstream = vi.fn().mockResolvedValue(relayOutput('{"findings":[]}'));
  vi.stubGlobal('fetch', upstream);
  expect((await handler(request())).status).toBe(200);
  const [url, init] = upstream.mock.calls[0];
  expect(url).toBe('https://api.chatanywhere.org/v1/chat/completions');
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer generic-key');
  expect(JSON.parse(init.body).model).toBe('gpt-4.1-mini');
});

it('defaults relay requests to gpt-4.1-mini', async () => {
  vi.stubEnv('LLM_BASE_URL', 'https://api.chatanywhere.org/v1');
  vi.stubEnv('VITE_GEMINI_MODEL', undefined);
  const upstream = vi.fn().mockResolvedValue(relayOutput('{"findings":[]}'));
  vi.stubGlobal('fetch', upstream);
  expect((await handler(request())).status).toBe(200);
  expect(JSON.parse(upstream.mock.calls[0][1].body).model).toBe('gpt-4.1-mini');
});
