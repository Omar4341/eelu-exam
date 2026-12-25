// Build-time allow-list. Never copy the entire process environment into the client.
export const publicNames = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_TURNSTILE_SITE_KEY'];

// This is a configuration check, not authentication. Supabase verifies credentials on the server.
function isPublicKey(value: string) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  const parts = value.split('.');
  if (parts.length !== 3 || !parts.every(part => /^[a-zA-Z0-9_-]+$/.test(part))) return false;
  try {
    const data = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(data))?.role === 'anon';
  } catch {
    return false;
  }
}

export function publicDefinitions(env: Record<string, string | undefined>, requireBackend = false) {
  const url = env.VITE_SUPABASE_URL?.trim() ?? '';
  const key = env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
  const siteKey = env.VITE_TURNSTILE_SITE_KEY?.trim() ?? '';
  if (requireBackend || url || key) {
    let origin: string | undefined;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' && (url === parsed.origin || url === parsed.origin + '/')) origin = parsed.origin;
    } catch {
      // Avoid including any supplied configuration value in the build error.
    }
    if (!origin || !isPublicKey(key)) {
      throw new Error('Configure VITE_SUPABASE_URL and a public Supabase publishable or anon key.');
    }
  }
  return {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(url),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(key),
    'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(siteKey),
  };
}
