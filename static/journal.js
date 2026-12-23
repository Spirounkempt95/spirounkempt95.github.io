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
