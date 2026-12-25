import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Step 5 Security — Route Guard, Lazy Admin Bundle & Removal of localStorage State Mode', () => {
  it('guards /admin behind RequireAdmin + AdminMfaGate and lazy-loads AdminPage', () => {
    const appSource = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    expect(appSource).toMatch(/lazy\(\s*\(\)\s*=>\s*import\(['"]\.\/pages\/AdminPage['"]\)/);
    expect(appSource).toContain('<RequireAdmin>');
    expect(appSource).toContain('<AdminMfaGate>');
    expect(appSource).toMatch(/path="\/admin"[\s\S]*?<RequireAdmin>[\s\S]*?<AdminPage\s*\/>/);
  });

  it('removes full-state localStorage persistence mode from AppContext', () => {
    const ctxSource = fs.readFileSync(path.resolve('src/context/AppContext.tsx'), 'utf8');
    // Only harmless UI dark/light theme preference (`etqan_theme`) may touch localStorage
    expect(ctxSource).not.toContain('STATE_STORAGE_KEY');
    expect(ctxSource).not.toContain('etqan_state_v2');
    expect(ctxSource).not.toContain('localStorage.setItem(STORAGE_KEY');
    expect(ctxSource).not.toContain('localStorage.getItem(STORAGE_KEY');
  });
});
