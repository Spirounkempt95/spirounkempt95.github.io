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
  const valid = value => Number.isSafeInteger(value) && value >= 0;
  async function request(url, wait, missingIsZero = false) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), wait);
    try {
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', signal: controller.signal
      });
      const data = await response.json();
      if (missingIsZero && response.status === 404 && data.error === 'Key not found') return { value: 0 };
      if (response.ok) return data;
    } catch {
      // An unavailable service is not a zero reading.
    } finally {
      clearTimeout(timeout);
    }
    return null;
  }

  // Read one snapshot for the whole page. Pages also holds the last deployed copy
  // for visitors who cannot reach GitHub's raw file host.
  const branch = 'https://raw.githubusercontent.com/duhaitao784-cmyk/' + site + '/view-backups/views.json';
  let snapshot;
  async function loadSnapshot() {
    for (const url of [branch, '/view-backup.json']) {
      const data = await request(url, 3500);
      if (data?.site === site && [1, 2].includes(data.schema) && data.posts &&
          typeof data.posts === 'object' && !Array.isArray(data.posts)) return data.posts;
    }
    return null;
  }

  async function showCount(label, id, record = false) {
    // A failed hit may have been recorded. Never retry it or use it for checks.
    const key = 'post-' + id;
    const action = record ? 'hit' : 'get';
    const [live, posts] = await Promise.all([
      request('https://abacus.jasoncameron.dev/' + action + '/' + site + '/' + key, 9000, !record),
      snapshot ??= loadSnapshot()
    ]);
    const saved = posts?.[key];
    const base = saved?.offset ?? 0;
    const floor = saved?.views;
    const hasBackup = valid(floor) && valid(base) && base <= floor;
    const total = valid(live?.value) && valid(base) ? base + live.value : null;
    // Only the serialized backup job can advance the base. Until it confirms
    // a decrease, keep the saved total visible without inventing a reset.
    if (!posts || (floor !== undefined && !hasBackup) || (!hasBackup && !valid(total))) {
      label.textContent = '浏览量暂不可用';
      label.title = '暂时无法核对累计浏览量';
    } else if (!valid(total) || total < floor) {
      label.textContent = format.format(floor) + ' 次浏览';
      label.title = '上次备份的累计浏览量 · GitHub';
    } else {
      label.textContent = format.format(total) + ' 次浏览';
      label.title = hasBackup ? '累计浏览量 · 已核对 GitHub 备份' : '累计浏览量 · Abacus';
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
    snapshot = undefined;
    for (const label of rows.keys()) {
      const box = label.getBoundingClientRect();
      if (box.height && box.top < innerHeight && box.bottom > 0) enqueue(label);
    }
  });
})();

