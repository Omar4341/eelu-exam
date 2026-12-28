import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as workerEntry from '../worker/src';
import type { WorkerEnv } from '../worker/src/security';

const day = 'public, max-age=86400';
const month = 'public, max-age=2592000';
const year = 'public, max-age=31536000, immutable';
const immutablePaths = [
  '/team/*',
  '/etqan-logo.png',
  '/etqan-logo.webp',
  '/etqan-logo-180.webp',
  '/etqan-logo-96.webp',
  '/admin-mascot.webp',
  '/student-mascot.webp',
];
const monthPaths = ['/theme-init.js'];
const dayPaths = ['/robots.txt', '/llms.txt'];

describe('Static asset caching', () => {
  it('exports only the Worker handler and callable entry points supported by workerd', () => {
    expect(workerEntry.default.fetch).toBeTypeOf('function');
    for (const [name, value] of Object.entries(workerEntry)) {
      if (name !== 'default') expect(value, name).toBeTypeOf('function');
    }
  });

  it('has exactly one matching cache rule per Worker exclusion and no HTML cache rule', () => {
    const config = readFileSync('wrangler.toml', 'utf8');
    const patterns = JSON.parse(config.match(/^run_worker_first\s*=\s*(\[[^\]]+\])/m)![1]) as string[];
    const rules = readFileSync('public/_headers', 'utf8').replace(/\r/g, '').trim().split(/\r?\n\s*\r?\n/)
      .map(rule => rule.split(/\r?\n\s+Cache-Control:\s+/));
    expect(rules.shift()).toEqual([
      '/*\n  Strict-Transport-Security: max-age=31536000; includeSubDomains; preload\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Resource-Policy: same-origin',
    ]);
    const expected = [
      ...immutablePaths.map(path => [path, year]),
      ...monthPaths.map(path => [path, month]),
      ...dayPaths.map(path => [path, day]),
    ];
    expect(rules.sort()).toEqual(expected.sort());
    expect(patterns.sort()).toEqual(['/*', ...expected.map(([path]) => '!' + path)].sort());
  });

  it('applies the same TTLs on the Worker fallback while HTML stays revalidated', async () => {
    const worker = workerEntry.createWorkerHandler();
    const env: WorkerEnv = {
      ENVIRONMENT: 'staging', APP_ORIGIN: 'https://school.example',
      SUPABASE_URL: 'https://database.example', SUPABASE_SERVICE_ROLE_KEY: 'test-placeholder',
      ASSETS: { fetch: async () => new Response('asset') },
    };
    for (const [path, cache] of [
      ['/assets/main-hash.js', year],
      ['/etqan-logo-180.webp', year],
      ['/team/omar-sm.webp', year],
      ['/theme-init.js', month],
      ['/robots.txt', day],
      ['/llms.txt', day],
      ['/admin', 'no-cache'],
      ['/reset-password', 'no-store'],
    ]) {
      const res = await worker.fetch(new Request(env.APP_ORIGIN + path), env);
      expect(res.headers.get('Cache-Control')).toBe(cache);
      expect(res.headers.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains; preload');
      expect(res.headers.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    }

    // Regression guard: missing hashed JS chunk that hits SPA HTML fallback MUST return 404 + no-store
    // so browsers and edge caches never poison-cache HTML under a .js URL as immutable!
    const htmlFallbackEnv: WorkerEnv = {
      ...env,
      ASSETS: {
        fetch: async () =>
          new Response('<!doctype html><html></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }),
      },
    };
    const missingChunk = await worker.fetch(
      new Request(env.APP_ORIGIN + '/assets/StaleChunk-abc123.js'),
      htmlFallbackEnv
    );
    expect(missingChunk.status).toBe(404);
    expect(missingChunk.headers.get('Cache-Control')).toBe('no-store');
  });
});
