// Apply stored theme before first paint and promote async Google Fonts without inline JS (strict CSP).
(function () {
  try {
    var dark = localStorage.getItem('etqan_theme') === 'dark';
    var root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  } catch {
    // The initial light theme remains usable without storage.
  }

  function enableFonts() {
    var link = document.getElementById('etqan-fonts');
    if (link && link.media !== 'all') {
      link.media = 'all';
    }
  }

  var fontLink = document.getElementById('etqan-fonts');
  if (fontLink) {
    if (fontLink.sheet) {
      enableFonts();
    } else {
      fontLink.addEventListener('load', enableFonts, { once: true });
      window.addEventListener('DOMContentLoaded', enableFonts, { once: true });
    }
  }
})();
