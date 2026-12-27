try {
  localStorage.setItem('deep-profile:color-scheme', 'dark');
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', 'dark');
  }
} catch (e) {}
