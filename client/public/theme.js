// Apply the saved theme before first paint to avoid a flash.
// (A separate file, not an inline script, so the Content-Security-Policy can forbid inline scripts.)
(function () {
  try {
    var t = localStorage.getItem('devx-theme');
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
