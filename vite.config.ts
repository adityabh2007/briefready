/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { llmApiPlugin } from './render/dev-plugin';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  envPrefix: [],
  plugins: [react(), llmApiPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(here, 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'render/**/*.test.mts'],
  },
});
