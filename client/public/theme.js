// Runs before the page paints (a separate file, not an inline script, so the
// Content-Security-Policy can forbid inline scripts).
(function () {
  // 1. Apply the saved theme to avoid a flash.
  try {
    var t = localStorage.getItem('devx-theme');
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }

  // 2. The installable app is for phones and tablets only: computers get no
  //    manifest, so browsers don't offer to install the site there.
  var ua = navigator.userAgent || '';
  var mobile =
    /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|Opera Mini/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS reports as Mac
  document.documentElement.dataset.device = mobile ? 'mobile' : 'desktop';
  if (mobile) {
    var link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/manifest.webmanifest';
    document.head.appendChild(link);
  }
})();
