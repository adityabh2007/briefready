import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../netlify/functions/gemini.mts';

/**
 * Render-hostable server for BriefReady — one Node service that serves both
 * the static bundle and the Gemini bridge, with no framework dependency.
 *
 * Design goal: reuse the exact code path already tested for Netlify. The
 * `/api/gemini` route delegates to `netlify/functions/gemini.mts`, the same
 * Web API handler (`Request` in, `Response` out) that Netlify runs. It already
 * enforces the origin check, input validation, and the Gemini call with
 * credential isolation — so hosting on Render only changes *where* the process
 * runs and *which* env vars are set, not the logic.
 *
 * Env vars (all optional; the app still works with bundled samples):
 *   GEMINI_API_KEY, GEMINI_MODEL, VITE_GEMINI_API_KEY, VITE_GEMINI_MODEL,
 *   GOOGLE_GEMINI_BASE_URL, NETLIFY_AI_GATEWAY_KEY — same names as the Netlify
 *   function reads, so moving between hosts is just moving env vars.
 *
 *   GEMINI_RELAY_BASE_URL — optional OpenAI-compatible relay base (e.g.
 *   https://api.chatanywhere.org/v1). When set, the same extraction runs
 *   through the relay's /chat/completions with Bearer auth instead of
 *   Google's API, so GEMINI_API_KEY can hold the relay's key. The
 *   credential-isolation guard still applies.
 *
 * `BRIEFREADY_DIST` points at the built static bundle (default: ../dist).
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = process.env.BRIEFREADY_DIST
  ? path.resolve(process.env.BRIEFREADY_DIST)
  : path.resolve(here, '..', 'dist');

// Mirror the Netlify function's request cap (~96KB) so oversized bodies are
// rejected before they reach the handler or the model.
const MAX_REQUEST_BYTES = 96_000;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function mimeFor(target: string): string {
  const ext = path.extname(target).toLowerCase();
  return MIME[ext] ?? 'application/octet-stream';
}

/** Resolve `rel` under `base`, rejecting any `../` that would escape it. */
function safeJoin(base: string, rel: string): string | null {
  const resolved = path.normalize(path.join(base, rel));
  return resolved === base || resolved.startsWith(base + path.sep) ? resolved : null;
}

/** Absolute URL of the incoming request as the browser sees it (behind a proxy). */
function absoluteUrl(req: IncomingMessage, pathname: string): string {
  const host = req.headers.host ?? 'localhost';
  // Render (and most proxies) forward the real scheme via x-forwarded-proto;
  // fall back to http for local runs.
  const proto = (req.headers['x-forwarded-proto']?.toString().split(',')[0].trim()) || 'http';
  return `${proto}://${host}${pathname}`;
}

async function bridgeGemini(req: IncomingMessage, res: ServerResponse, pathname: string) {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json', Allow: 'POST' });
    res.end(JSON.stringify({ error: 'Use POST to submit a message.' }));
    return;
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) break; // stop reading; handler will 413
    chunks.push(chunk as Buffer);
  }
  const body = Buffer.concat(chunks);

  // Build the Web Request the handler expects: absolute URL (the handler runs
  // `new URL(request.url).origin`), forwarded JSON content-type, and the real
  // browser Origin so the handler's cross-origin check behaves as on Netlify.
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (req.headers.origin) headers['origin'] = req.headers.origin;

  const webRequest = new Request(absoluteUrl(req, pathname), {
    method: 'POST',
    headers,
    body: new Uint8Array(body),
  });

  const response = await handler(webRequest);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
}

function serveStatic(res: ServerResponse, pathname: string) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const candidate = safeJoin(distDir, rel);
  const isFile = candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile();
  // SPA fallback: any path that isn't a real file serves index.html.
  const target = isFile ? (candidate as string) : path.join(distDir, 'index.html');
  const isIndex = target.endsWith('index.html');

  fs.readFile(target, (err, data) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('BriefReady static bundle not found — run `npm run build` before starting.');
      return;
    }
    res.writeHead(200, {
      'Content-Type': mimeFor(target),
      // index.html must always revalidate; hashed assets can be cached.
      'Cache-Control': isIndex ? 'no-cache' : 'public, max-age=300',
    });
    res.end(data);
  });
}

/** A configured-but-not-listening HTTP server. Tests call this without binding a port. */
export function createBriefReadyServer() {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (url.pathname === '/api/gemini') {
      bridgeGemini(req, res, url.pathname).catch((error: unknown) => {
        console.error('Gemini bridge failed', error);
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Gemini could not be reached. Try a bundled sample.' }));
      });
      return;
    }

    try {
      serveStatic(res, decodeURIComponent(url.pathname));
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Internal error');
    }
  });
}
