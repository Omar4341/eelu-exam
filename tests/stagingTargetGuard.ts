/**
 * Pure production-refusal guard for live Staging SQL/RLS integration tests.
 * Ensures the test runner can NEVER accidentally run against Production.
 */

export interface StagingGuardInput {
  allowRun?: string;
  projectEnv?: string;
  nodeEnv?: string;
  stagingUrl?: string;
  productionUrlFromConfig?: string | null;
}

export function extractProductionSupabaseUrlFromWrangler(wranglerToml: string): string | null {
  const prodSectionIdx = wranglerToml.indexOf('[env.production.vars]');
  if (prodSectionIdx === -1) return null;
  const afterProd = wranglerToml.slice(prodSectionIdx);
  const nextSectionIdx = afterProd.indexOf('\n[', 1);
  const block = nextSectionIdx === -1 ? afterProd : afterProd.slice(0, nextSectionIdx);
  const match = /^\s*SUPABASE_URL\s*=\s*"([^"]+)"/m.exec(block);
  if (!match) return null;
  const raw = match[1].trim();
  if (!raw || raw.includes('REPLACE_WITH_')) return null;
  return raw.replace(/\/+$/, '').toLowerCase();
}

export function assertSafeStagingTarget(input: StagingGuardInput): {
  ok: true;
  normalizedUrl: string;
} {
  if (input.nodeEnv?.trim().toLowerCase() === 'production') {
    throw new Error('REFUSED: Staging integration tests cannot run when NODE_ENV=production.');
  }
  if (input.allowRun?.trim().toLowerCase() !== 'true') {
    throw new Error('REFUSED: Set STAGING_TEST_ALLOW_RUN=true in local .env.staging.test to run.');
  }
  if (input.projectEnv?.trim().toLowerCase() !== 'staging') {
    throw new Error('REFUSED: STAGING_PROJECT_ENV must be explicitly set to "staging".');
  }

  const rawUrl = (input.stagingUrl ?? '').trim();
  if (!rawUrl || rawUrl.includes('REPLACE_WITH_')) {
    throw new Error('REFUSED: STAGING_SUPABASE_URL is missing or still a placeholder.');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('REFUSED: STAGING_SUPABASE_URL is not a valid URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
    throw new Error('REFUSED: STAGING_SUPABASE_URL must use https.');
  }

  const normalizedUrl = parsed.origin.toLowerCase();
  const hostLower = parsed.hostname.toLowerCase();

  // Refuse if URL looks like a production project ref or matches [env.production.vars]
  if (/\bprod(uction)?\b/.test(hostLower) || hostLower.includes('-prod')) {
    throw new Error('REFUSED: Target URL hostname looks like a production Supabase project.');
  }
  if (
    input.productionUrlFromConfig &&
    normalizedUrl === input.productionUrlFromConfig.replace(/\/+$/, '').toLowerCase()
  ) {
    throw new Error('REFUSED: Target URL matches [env.production.vars].SUPABASE_URL in wrangler.toml!');
  }

  return { ok: true, normalizedUrl };
}
