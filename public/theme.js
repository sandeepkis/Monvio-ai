(() => {
  const STORAGE_KEY = 'monivo-theme-mode';
  const root = document.documentElement;

  const normalize = (value) => value === 'light' ? 'light' : 'dark';
  const readMode = () => {
    try { return normalize(localStorage.getItem(STORAGE_KEY) || root.dataset.theme); }
    catch { return normalize(root.dataset.theme); }
  };

  function applyMode(mode) {
    const next = normalize(mode);
    root.dataset.theme = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    const button = document.getElementById('monivo-theme-toggle');
    if (button) {
      button.textContent = next === 'dark' ? '☼  Light mode' : '◐  Dark mode';
      button.setAttribute('aria-label', `Switch to ${next === 'dark' ? 'light' : 'dark'} mode`);
      button.setAttribute('aria-pressed', String(next === 'light'));
      button.title = `Switch to ${next === 'dark' ? 'light' : 'dark'} mode`;
    }
  }

  function addToggle() {
    if (!document.body || document.getElementById('monivo-theme-toggle')) return;
    const button = document.createElement('button');
    button.id = 'monivo-theme-toggle';
    button.className = 'theme-toggle';
    button.type = 'button';
    button.addEventListener('click', () => applyMode(root.dataset.theme === 'dark' ? 'light' : 'dark'));
    document.body.appendChild(button);
    applyMode(readMode());
  }

  applyMode(readMode());
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addToggle, { once: true });
  } else {
    addToggle();
  }
})();
