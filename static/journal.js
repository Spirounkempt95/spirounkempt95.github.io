// Use the same selector on Gmeek pages and the standalone archive. Keep
// "auto" on the root so CSS reacts to system changes without a reload.
(() => {
  const original = document.getElementById('themeSwitch')?.closest('button, a')
    || document.getElementById('archive-theme');
  if (!original) return;

  const key = 'meek_theme';
  const modes = [
    ['light', '浅色模式', 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z'],
    ['dark', '深色模式', 'M20.5 14.1A9 9 0 0 1 9.9 3.5a9 9 0 1 0 10.6 10.6Z'],
    ['auto', '跟随系统', 'M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 17v4m-4 0h8']
  ];
  const icon = path => '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><path d="' + path + '"/></svg>';

  // Replace the old clickable link/button together with its cycling handler.
  const picker = document.createElement('div');
  picker.className = 'theme-picker';
  picker.innerHTML = '<button type="button" class="circle" aria-haspopup="menu" ' +
    'aria-controls="theme-menu" aria-expanded="false"></button>' +
    '<div id="theme-menu" role="menu" aria-label="主题模式" hidden></div>';
  const trigger = picker.firstElementChild;
  const menu = picker.lastElementChild;
  const options = modes.map(([mode, name, path]) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.tabIndex = -1;
    item.setAttribute('role', 'menuitemradio');
    item.innerHTML = icon(path) + name;
    item.addEventListener('click', () => {
      apply(mode);
      try { localStorage.setItem(key, mode); } catch {}
      close(true);
    });
    menu.append(item);
    return item;
  });

  let selected;
  function apply(value) {
    selected = Math.max(0, modes.findIndex(([mode]) => mode === value));
    const [mode, name, path] = modes[selected];
    document.documentElement.dataset.colorMode = mode;
    trigger.innerHTML = icon(path);
    trigger.title = '切换主题，当前为' + name;
    trigger.setAttribute('aria-label', trigger.title);
    options.forEach((item, i) => item.setAttribute('aria-checked', String(i === selected)));
  }
  function open(index) {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    options[index].focus({ preventScroll: true });
  }
  function close(restoreFocus = false) {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  trigger.addEventListener('click', () => menu.hidden ? open(selected) : close(true));
  picker.addEventListener('keydown', event => {
    const i = options.indexOf(event.target);
    const n = options.length;
    if (event.key === 'Escape' && !menu.hidden) close(true);
    else if (event.key === 'ArrowDown') open((i + 1) % n);
    else if (event.key === 'ArrowUp') open(i < 0 ? n - 1 : (i + n - 1) % n);
    else if (event.key === 'Home' && !menu.hidden) open(0);
    else if (event.key === 'End' && !menu.hidden) open(n - 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  function dismiss(event) {
    if (!menu.hidden && !picker.contains(event.target)) close();
  }
  document.addEventListener('click', dismiss);
  document.addEventListener('focusin', dismiss);
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    close();
    try { apply(localStorage.getItem(key)); } catch {}
  });
  apply(document.documentElement.dataset.colorMode);
  original.replaceWith(picker);
})();

// Version local article links alongside the stylesheet. Previously visited
// posts may still have the old theme embedded in cached HTML.
(() => {
  const list = document.querySelector("#content nav.SideNav");
  const version = new URL(document.currentScript.src).searchParams.get("v");
  if (!list || !version) return;

  function updateLinks() {
    for (const item of list.querySelectorAll("a.SideNav-item[href]")) {
      const url = new URL(item.href);
      if (url.origin !== location.origin || !url.pathname.startsWith("/post/")) continue;
      url.searchParams.set("v", version);
      item.href = url.href;
    }
  }

  updateLinks();
  // Gmeek creates search results when postList.json finishes loading.
  if (document.getElementById("taglabel")) {
    new MutationObserver(updateLinks).observe(list, { childList: true });
  }
})();
