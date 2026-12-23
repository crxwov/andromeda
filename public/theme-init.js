try {
  var storedScheme = localStorage.getItem('deep-profile:color-scheme');
  if (storedScheme === 'light' || storedScheme === 'dark') {
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', storedScheme);
  }
} catch (e) {}
