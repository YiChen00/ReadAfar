// Apply saved preferences before CSS is loaded so every screen starts in the same palette.
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const palettes = ['editorial','forest','slate','sepia','night','white'];
  const modes = ['palette','day','night','system'];
  let palette, mode;
  function read(key, choices) {
    try {
      const value = localStorage.getItem('folio.' + key);
      if (choices.includes(value)) return value;
    } catch { /* Keep the initial palette when local storage is unavailable. */ }
    return choices[0];
  }
  function save(key, value) {
    try { localStorage.setItem('folio.' + key, value); } catch { /* This tab still works. */ }
  }
  function apply() {
    // A palette may have a naturally dark surface. The manual day and night
    // controls change brightness without discarding the chosen hue.
    const resolved = mode === 'system' ? (system.matches ? 'night' : 'day')
      : mode === 'palette' ? (palette === 'night' ? 'night' : 'day') : mode;
    root.dataset.modePreference = mode;
    root.dataset.theme = resolved;
    root.dataset.palette = palette;
    const trigger = document.getElementById('palette-button');
    if (!trigger) return;
    for (const button of document.querySelectorAll('[data-mode]'))
      button.setAttribute('aria-pressed', String(button.dataset.mode === resolved));
    for (const button of document.querySelectorAll('[data-tone]')) {
      const chosen = button.dataset.tone === palette;
      button.setAttribute('aria-pressed', String(chosen));
      if (chosen) trigger.title = '主题配色 · ' + button.getAttribute('aria-label');
    }
    document.getElementById('auto-mode').checked = mode === 'system';
  }
  function setMode(next) {
    mode = next;
    save('theme',mode);
    apply();
  }
  function setPalette(next) {
    palette = next;
    // Selecting Deep Immersion in daylight also enables its original dark canvas.
    // Leaving it restores daylight unless the user explicitly turned on night mode.
    if (next === 'night' && mode === 'day') {
      mode = 'palette';
      save('theme',mode);
    }
    save('palette',palette);
    apply();
  }
  function restore() {
    palette = read('palette',palettes);
    mode = read('theme',modes);
    apply();
  }
  restore();
  addEventListener('storage', e => {
    if (e.key === null || e.key === 'folio.theme' || e.key === 'folio.palette') restore();
  });
  system.addEventListener('change', () => { if (mode === 'system') apply(); });
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    const menu = document.getElementById('palette');
    const trigger = document.getElementById('palette-button');
    for (const button of document.querySelectorAll('[data-mode]'))
      button.onclick = () => setMode(button.dataset.mode);
    document.getElementById('auto-mode').onchange = e =>
      setMode(e.target.checked ? 'system' : root.dataset.theme);
    for (const button of menu.querySelectorAll('[data-tone]')) {
      button.onclick = () => {
        setPalette(button.dataset.tone);
        menu.hidePopover();
        trigger.focus({preventScroll:true});
      };
    }
    menu.addEventListener('toggle', () => {
      const open = menu.matches(':popover-open');
      trigger.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    });
  });
})();
