import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Ensure async Google Fonts stylesheet always activates even if /theme-init.js was cached
const etqanFonts = document.getElementById('etqan-fonts') as HTMLLinkElement | null;
if (etqanFonts && etqanFonts.media !== 'all') {
  etqanFonts.media = 'all';
}

// Auto-recover when a freshly deployed build invalidates an older lazy-loaded JS chunk hash (15s loop guard)
window.addEventListener('vite:preloadError', (event) => {
  const key = 'etqan_chunk_reload_ts';
  const last = Number(sessionStorage.getItem(key) || '0');
  if (!Number.isFinite(last) || Date.now() - last > 15_000) {
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
