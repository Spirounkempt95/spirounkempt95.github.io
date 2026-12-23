(() => {
  const version = new URL(document.currentScript.src).searchParams.get('v');
  const root = document.documentElement;
  const icon = document.getElementById('mode-icon');
  const paths = {
    light: icon.getAttribute('d'),
    dark: 'M20.5 14.1A9 9 0 0 1 9.9 3.5 9 9 0 1 0 20.5 14.1Z',
    auto: 'M3 11a9 9 0 0 1 16-5l2 3m0-5v5h-5M21 13a9 9 0 0 1-16 5l-2-3m0 5v-5h5'
  };
  function setMode(mode) {
    root.dataset.colorMode = mode;
    icon.setAttribute('d', paths[mode]);
  }
  setMode(root.dataset.colorMode);
  document.getElementById('archive-theme').addEventListener('click', () => {
    const mode = root.dataset.colorMode;
    setMode(mode === 'light' ? 'dark' : mode === 'dark' ? 'auto' : 'light');
    try { localStorage.setItem('meek_theme', root.dataset.colorMode); } catch {}
  });
  document.getElementById('archive-copyright').textContent = new Date().getFullYear();

  // Gmeek already uses the blog's configured time zone and puts newer posts
  // first, including entries published on the same day. Skip label metadata.
  function collectPosts(data) {
    return Object.entries(data)
      .filter(([id, post]) => /^P\d+$/.test(id) && post &&
        typeof post.postTitle === 'string' && /^post\/[^/?#]+\.html$/.test(post.postUrl) &&
        /^\d{4}-\d{2}-\d{2}$/.test(post.createdDate))
      .map(([, post]) => post)
      .sort((a, b) => b.createdDate.localeCompare(a.createdDate));
  }

  function add(parent, type, text, className) {
    const element = document.createElement(type);
    if (text) element.textContent = text;
    if (className) element.className = className;
    parent.appendChild(element);
    return element;
  }

  function render(posts) {
    const fragment = document.createDocumentFragment();
    let year, list;
    for (const post of posts) {
      const date = post.createdDate;
      if (date.slice(0, 4) !== year) {
        year = date.slice(0, 4);
        const section = add(fragment, 'section', '', 'archive-year');
        add(section, 'h2', year);
        list = add(section, 'ul');
      }
      const link = add(add(list, 'li'), 'a', '', 'archive-item');
      link.href = post.postUrl + (version ? '?v=' + encodeURIComponent(version) : '');
      add(link, 'time', date.slice(5)).dateTime = date;
      add(link, 'span', post.postTitle, 'archive-name');
    }
    document.getElementById('archive-years').replaceChildren(fragment);
    document.getElementById('archive-count').textContent = '共 ' + posts.length + ' 篇';
  }

  const status = document.getElementById('archive-status');
  async function load() {
    try {
      const response = await fetch('postList.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const posts = collectPosts(await response.json());
      render(posts);
      if (posts.length) status.remove();
      else status.textContent = '暂时还没有文章。';
    } catch {
      status.textContent = '文章清单暂时无法加载，';
      add(status, 'a', '重新加载').href = 'archive.html';
      status.append(' 或 ');
      add(status, 'a', '前往搜索页').href = 'tag.html';
    }
  }
  load();
})();
