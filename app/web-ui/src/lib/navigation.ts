const routes = new Set(['/', '/login', '/wallet', '/checkout', '/admin', '/admin/inventory', '/admin/payments']);

export function navigate(path: string, replace = false) {
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export function handleNavigation(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const link = target.closest('a[href]');
  if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download')) return;
  const url = new URL(link.href, window.location.href);
  const pathname = url.pathname.replace(/\/$/, '') || '/';
  const orderRoute = /^\/(?:admin\/)?orders\/[0-9a-f-]{36}$/i.test(pathname);
  const walletDetailRoute = /^\/wallet\/(?:topups|transactions)\/[0-9a-f-]{36}$/i.test(pathname);
  if (url.origin !== window.location.origin || (!routes.has(pathname) && !orderRoute && !walletDetailRoute) || url.hash) return;
  event.preventDefault();
  if (url.pathname + url.search !== window.location.pathname + window.location.search) {
    navigate(url.pathname + url.search);
  }
}
