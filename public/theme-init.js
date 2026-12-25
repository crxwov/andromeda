try {
  var storedScheme = localStorage.getItem('deep-profile:color-scheme');
  var meta = document.querySelector('meta[name="color-scheme"]');
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var resolved = storedScheme === 'light' || storedScheme === 'dark' ? storedScheme : 'dark';
  if (meta) meta.setAttribute('content', resolved);
  if (themeMeta) themeMeta.setAttribute('content', resolved === 'light' ? '#f3f1ec' : '#070709');
} catch (e) {}
