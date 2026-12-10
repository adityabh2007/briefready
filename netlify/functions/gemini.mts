import type { Config } from '@netlify/functions';
import { extractGeminiFindings, GeminiHttpError, GeminiOutputError } from '../lib/gemini';
import { SourceBuffer } from '../../src/pipeline/sourceBuffer';

const MAX_INPUT_LENGTH = 16_000;
const MAX_REQUEST_LENGTH = MAX_INPUT_LENGTH * 6 + 32;
const SHORTEN_MESSAGE = 'Please shorten your message to 1,500 words and 16,000 characters before sending.';

function json(body: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function getGoogleApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  const gatewayKey = process.env.NETLIFY_AI_GATEWAY_KEY?.trim();
  const isGatewayConfig = Boolean(process.env.GOOGLE_GEMINI_BASE_URL?.trim() || (key && key === gatewayKey));
  return (!isGatewayConfig && key) || process.env.VITE_GEMINI_API_KEY?.trim();
}

export default async function handler(request: Request) {
  if (request.method !== 'POST') return json({ error: 'Use POST to submit a message.' }, 405, { Allow: 'POST' });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'Submit messages from BriefReady.' }, 403);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json({ error: 'Send the message as JSON.' }, 415);
  }
  if (Number(request.headers.get('content-length')) > MAX_REQUEST_LENGTH) return json({ error: SHORTEN_MESSAGE }, 413);

  let input: unknown;
  try {
    const body = await request.text();
    if (body.length > MAX_REQUEST_LENGTH) return json({ error: SHORTEN_MESSAGE }, 413);
    input = JSON.parse(body)?.input;
  } catch {
    return json({ error: 'Send a valid message.' }, 400);
  }
  if (typeof input !== 'string' || !input.trim()) return json({ error: 'Enter a message before building a brief.' }, 400);
  if (input.length > MAX_INPUT_LENGTH) return json({ error: SHORTEN_MESSAGE }, 413);

  const source = new SourceBuffer(input);
  try {
    source.validateInput();
  } catch {
    return json({ error: SHORTEN_MESSAGE }, 413);
  }
  if (!source.hasContext()) return json({ findings: [] });

  const apiKey = getGoogleApiKey();
  const model = (process.env.GEMINI_MODEL?.trim() || process.env.VITE_GEMINI_MODEL?.trim() || 'gemini-2.5-flash').replace(/^models\//, '');
  if (!apiKey) return json({ error: 'Gemini is not configured for this site. You can still try a bundled sample.' }, 503);

  // OpenAI-compatible relay mode: when GEMINI_RELAY_BASE_URL is set (e.g.
  // https://api.chatanywhere.org/v1), the configured key is sent to the relay
  // instead of Google. The credential-isolation guard above still decides
  // which key string is selected, so a Netlify AI Gateway key is never what
  // reaches the relay.
  const relayBaseUrl = process.env.GEMINI_RELAY_BASE_URL?.trim() || undefined;
  const provider = relayBaseUrl ? 'the Gemini relay' : 'Google';

  // Free-tier structured-output responses can exceed the old 25s budget (the
  // live 504s fired at exactly this ceiling). 55s gives headroom; if this
  // account's Function execution limit is lower, the platform will cut the run
  // short first — check the Netlify logs after a deploy and lower the timeout
  // to match.
  const timeout = AbortSignal.timeout(55_000);
  try {
    const findings = await extractGeminiFindings(input, {
      apiKey,
      model,
      relayBaseUrl,
      signal: AbortSignal.any([request.signal, timeout]),
    });
    return json({ findings });
  } catch (error) {
    if (timeout.aborted) {
      console.warn('Gemini request timed out');
      return json({ error: 'Gemini took too long to respond. Try again in a moment.' }, 504);
    }
    if (error instanceof GeminiHttpError) {
      console.warn('Gemini rejected the request', { kind: error.kind, status: error.status });
      switch (error.kind) {
        case 'credentials':
          return json({ error: `${provider} rejected the site’s Gemini credentials. The site owner needs to check the key.` }, 503);
        case 'access':
          return json({ error: `${provider} denied this site access to Gemini. The site owner needs to check API and model access.` }, 503);
        case 'model':
          return json({ error: 'The configured Gemini model is unavailable. The site owner needs to check the model setting.' }, 503);
        case 'quota':
          return json({ error: 'Gemini’s shared quota has been reached. Try again later or use a bundled sample.' }, 429);
      }
    } else {
      console.warn('Gemini request failed or returned invalid findings', {
        kind: error instanceof GeminiOutputError ? 'output' : 'transport',
        reason: error instanceof GeminiOutputError ? error.message : 'Request failed before valid findings were received.',
      });
    }
    return json({ error: 'Gemini could not analyze this message right now. Try again or use a bundled sample.' }, 502);
  }
}

export const config: Config = {
  path: '/api/gemini',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
