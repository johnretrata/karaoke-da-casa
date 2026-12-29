  };
  if (document.documentElement) comecar();
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); comecar(); } }).observe(document, { childList: true });
})();
