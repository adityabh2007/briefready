import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createBriefReadyServer } from './app.mts';

// Stub the handler's environment so the bridge tests never hit the network:
// no GEMINI_API_KEY => the function returns 503 "not configured" instantly,
// which proves the bridge forwarded to the real handler logic.

describe('Render bridge (render/app.mts)', () => {
  const server = createBriefReadyServer();
  let port: number;
  let base: string;

  beforeEach(() => {
    vi.stubEnv('LLM_API_KEY', undefined);
    vi.stubEnv('GEMINI_API_KEY', undefined);
    vi.stubEnv('VITE_GEMINI_API_KEY', undefined);
  });

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        port = (server.address() as { port: number }).port;
        base = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(() => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));

  it('serves the built SPA (index.html fallback) with the right content type', async () => {
    if (!fs.existsSync(path.join(path.resolve(import.meta.dirname, '..', 'dist'), 'index.html'))) {
      // dist/ is a build artifact; skip the static assertion if it is absent
      // (CI runs `npm run build` first, so it is present there).
      return;
    }
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('BriefReady');
  });

  it('rejects GET /api/llm with 405 and the handler’s message', async () => {
    const res = await fetch(`${base}/api/llm`);
    expect(res.status).toBe(405);
    expect(await res.json()).toEqual({ error: 'Use POST to submit a message.' });
  });

  it('POST /api/llm reaches the real handler (503 when no key is configured)', async () => {
    const res = await fetch(`${base}/api/llm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: 'Hi! Can you build me a modern looking website quickly?' }),
    });
    // No key configured in this test => the bridge proves itself by
    // forwarding to the real handler, which fails fast with the configured
    // 503 — proving the Request/Response plumbing works.
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/not configured/);
  });

  it('returns relay findings through the HTTP bridge behind the Render proxy', async () => {
    vi.stubEnv('LLM_API_KEY', 'test-relay-key');
    vi.stubEnv('LLM_BASE_URL', 'https://relay.example/v1');
    vi.stubEnv('LLM_MODEL', 'test-model');
    const httpFetch = globalThis.fetch;
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      choices: [{ message: { content: '{"findings":[]}' } }],
    }));
    vi.stubGlobal('fetch', upstream);
    const res = await httpFetch(`${base}/api/llm`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base.replace('http:', 'https:'),
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({ input: 'We need a website for our new business launch.' }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ findings: [] });
    expect(upstream).toHaveBeenCalledExactlyOnceWith('https://relay.example/v1/chat/completions', expect.objectContaining({
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-relay-key' },
      body: expect.stringContaining('"model":"test-model"'),
    }));
  });

  it('blocks cross-origin POSTs in the API handler', async () => {
    const res = await fetch(`${base}/api/llm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ input: 'build me a website with a contact form' }),
    });
    expect(res.status).toBe(403);
  });
});
