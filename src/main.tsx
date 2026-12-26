import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Ensure async Google Fonts stylesheet always activates even if /theme-init.js was cached
const etqanFonts = document.getElementById('etqan-fonts') as HTMLLinkElement | null;
if (etqanFonts && etqanFonts.media !== 'all') {
  etqanFonts.media = 'all';
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
