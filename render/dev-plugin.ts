/**
 * Vite dev plugin that handles /api/llm in-process during `npm run dev`.
 *
 * Without this, the Vite dev server returns 404 for /api/llm because that
 * route only exists on the Node.js production server (render/server.mts).
 * This plugin reuses the same handler so dev and prod behave identically.
 *
 * Vite loads .env into import.meta.env but the shared handler reads
 * process.env, so we bridge them here.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ViteDevServer } from 'vite';
import handler from './llm.mts';

const here = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile(filepath: string): void {
  try {
    const raw = fs.readFileSync(filepath, 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      // Strip wrapping quotes
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // .env not present — handler will return a helpful error if LLM is called without a key.
  }
}

// Load .env and .env.local relative to this file so process.env is populated
// when the shared handler runs inside Vite's middleware context.
loadEnvFile(path.join(here, '..', '.env'));
loadEnvFile(path.join(here, '..', '.env.local'));

export function llmApiPlugin() {
  return {
    name: 'briefready-llm-api',
    configureServer(_server: ViteDevServer) {
      _server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
        if (url.pathname !== '/api/llm' || req.method !== 'POST') {
          return next();
        }

        const headers: Record<string, string> = { 'content-type': 'application/json' };
        if (req.headers.origin) headers['origin'] = req.headers.origin;

        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = Buffer.concat(chunks);

        try {
          const response = await handler(
            new Request(`http://${req.headers.host}${url.pathname}`, {
              method: 'POST',
              headers,
              body: new Uint8Array(body),
              signal: AbortSignal.timeout(55_000),
            }),
          );
          res.statusCode = response.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(await response.text());
        } catch {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ error: 'LLM could not be reached. Try a bundled sample.' }));
        }
      });
    },
  };
}
