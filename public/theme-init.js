// Apply the stored theme before first paint. Storage may be disabled in private browsing.
(function () {
  try {
    const dark = localStorage.getItem('etqan_theme') === 'dark';
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  } catch {
    // The initial light theme remains usable without storage.
  }
})();
