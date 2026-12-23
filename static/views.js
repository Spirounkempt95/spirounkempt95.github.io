// Public page views. A post is identified by its GitHub issue number only.
// A title edit, query string, fragment or theme change must not split a counter.
(() => {
  const site = 'duhaitao784-cmyk.github.io';
  if (location.hostname !== site) return;

  function postId(url) {
    const { origin, pathname } = new URL(url, location.href);
    return origin === location.origin && /^\/post\/(\d+)\.html$/.exec(pathname)?.[1];
  }

  const format = new Intl.NumberFormat('zh-CN');
  async function showCount(label, id, record = false) {
    // Do not retry an uncertain hit: it may already have been recorded.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const action = record ? 'hit' : 'get';
      const response = await fetch('https://abacus.jasoncameron.dev/' + action + '/' + site + '/post-' + id, {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', signal: controller.signal
      });
      const data = await response.json();
      const missing = !record && response.status === 404 && data.error === 'Key not found';
      const value = missing ? 0 : data.value;
      if ((!response.ok && !missing) || !Number.isSafeInteger(value) || value < 0) throw new Error('Invalid view count');
      label.textContent = format.format(value) + ' 次浏览';
      label.title = '累计页面浏览次数 · Abacus';
    } catch {
      label.textContent = '浏览量暂不可用';
      label.title = '计数服务暂时没有响应';
    } finally {
      clearTimeout(timeout);
    }
  }

  function addCount(container, inList) {
    const label = document.createElement('span');
    label.className = inList ? 'Label view-count' : 'view-count';
    label.textContent = '… 次浏览';
    container.append(label);
    return label;
  }

  const body = document.getElementById('postBody');
  const current = postId(location.href);
  if (body && current) {
    // Reuse an existing dated byline, keeping the article text untouched.
    const byline = body.querySelector(':scope > p:first-child > em:only-child');
    let meta;
    if (byline && /^\s*\d{4}\s*年/.test(byline.textContent)) {
      meta = byline.parentElement;
    } else {
      meta = document.createElement('div');
      body.before(meta);
    }
    meta.classList.add('post-meta');
    const label = addCount(meta, false);
    const record = () => showCount(label, current, true);
    if (document.prerendering) document.addEventListener('prerenderingchange', record, { once: true });
    else record();
    return;
  }

  // Index, search and year archive are read-only. Load visible rows first
  // and pace long lists so scrolling never fires hundreds of requests.
  const list = document.querySelector('#archive-years, #content nav.SideNav');
  if (!list) return;
  const pending = new Map();
  const rows = new Map();
  let timer;
  function drain() {
    if (!pending.size) { timer = null; return; }
    const [label, id] = pending.entries().next().value;
    pending.delete(label);
    showCount(label, id);
    timer = setTimeout(drain, 480);
  }
  function enqueue(label) {
    pending.set(label, rows.get(label));
    if (!timer) drain();
  }
  const visible = 'IntersectionObserver' in window && new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) enqueue(entry.target);
      else pending.delete(entry.target);
    }
  });
  function populate() {
    for (const link of list.querySelectorAll('a.SideNav-item, a.archive-item')) {
      const id = postId(link.href);
      const archive = link.classList.contains('archive-item');
      const parent = archive ? link : (link.closest('article') || link).querySelector('.listLabels');
      if (!id || !parent || parent.querySelector('.view-count')) continue;
      const label = addCount(parent, !archive);
      rows.set(label, id);
      if (visible) visible.observe(label);
      else enqueue(label);
    }
    return rows.size;
  }
  if (!populate()) {
    const observer = new MutationObserver(() => { if (populate()) observer.disconnect(); });
    observer.observe(list, { childList: true });
  }
  // Refresh visible totals after returning from an article via Back.
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    for (const label of rows.keys()) {
      const box = label.getBoundingClientRect();
      if (box.height && box.top < innerHeight && box.bottom > 0) enqueue(label);
    }
  });
})();
