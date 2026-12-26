import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Ensure async Google Fonts stylesheet always activates even if /theme-init.js was cached
const etqanFonts = document.getElementById('etqan-fonts') as HTMLLinkElement | null;
if (etqanFonts && etqanFonts.media !== 'all') {
  etqanFonts.media = 'all';
}

// Auto-recover once when a freshly deployed build invalidates an older lazy-loaded JS chunk hash
window.addEventListener('vite:preloadError', (event) => {
  const key = 'etqan_chunk_reload_v1';
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    event.preventDefault();
    window.location.reload();
  }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
