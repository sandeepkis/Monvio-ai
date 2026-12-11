(function () {
  function sameTabUrl(rawUrl) {
    if (!rawUrl || rawUrl === '#') return '';
    try {
      return new URL(rawUrl, window.location.href).href;
    } catch (e) {
      return '';
    }
  }

  function normalizeTargets() {
    document.querySelectorAll('a[target]').forEach(function (link) {
      link.removeAttribute('target');
      var rel = link.getAttribute('rel') || '';
      if (rel.indexOf('noopener') !== -1 || rel.indexOf('noreferrer') !== -1) {
        link.removeAttribute('rel');
      }
    });
  }

  var nativeOpen = window.open;
  window.open = function (url, target) {
    var href = sameTabUrl(url);
    if (href) {
      try {
        var parsed = new URL(href);
        if (parsed.origin !== window.location.origin || target === '_blank') {
          return nativeOpen.apply(window, arguments);
        }
      } catch (e) {}
      window.location.assign(href);
      return window;
    }
    return nativeOpen.apply(window, arguments);
  };

  function routeAnchorEvent(event) {
    var link = event.target.closest && event.target.closest('a[href]');
    if (!link) return;
    if (event.defaultPrevented) return;

    var rawHref = link.getAttribute('href') || '';
    if (!rawHref || rawHref.charAt(0) === '#') return;

    var href = sameTabUrl(rawHref);
    if (!href) return;

    event.preventDefault();
    window.location.assign(href);
  }

  document.addEventListener('click', routeAnchorEvent);
  document.addEventListener('auxclick', routeAnchorEvent);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', normalizeTargets);
  } else {
    normalizeTargets();
  }
})();
