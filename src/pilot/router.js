import { useSyncExternalStore } from 'react';

/** Canonical path routes, with compatibility for previously emailed hash links. */
export function parse(hash = window.location.hash) {
  const raw = hash.startsWith('#/')
    ? hash.slice(1)
    : window.location.pathname + window.location.search;
  const [path, query = ''] = raw.split('?');
  return {
    path,
    segments: path.split('/').filter(Boolean),
    query: Object.fromEntries(new URLSearchParams(query)),
  };
}

export function navigate(to, { replace = false } = {}) {
  if (!to.startsWith('/') || to.startsWith('//')) throw new Error('Internal route required');
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * Links stay plain `<a href>`: this turns a plain click on an in-app link into a
 * client-side visit, so the page is not reloaded and the session not re-verified.
 * New tabs, downloads, files, other sites and `#` links keep the browser's behavior.
 */
let visit = 0;
export const visitId = () => visit;
export function isAppLink(anchor, location = window.location) {
  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#') || anchor.target || anchor.hasAttribute('download')) return false;
  const url = new URL(anchor.href, location.href);
  return (
    url.origin === location.origin &&
    !url.hash &&
    !/^\/(api|assets|guide|brand)\//.test(url.pathname) &&
    !/\.[a-z0-9]+$/i.test(url.pathname)
  );
}
export function startRouter() {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest?.('a[href]');
    if (!anchor || !isAppLink(anchor)) return;
    event.preventDefault();
    visit += 1;
    const to = anchor.pathname + anchor.search;
    navigate(to, { replace: to === window.location.pathname + window.location.search });
    window.scrollTo(0, 0);
    document.getElementById('px-main')?.focus({ preventScroll: true });
  });
  // Back and forward open the page afresh, as a link does.
  window.addEventListener('popstate', (event) => {
    if (event.isTrusted) visit += 1;
  }, { capture: true });
}

function subscribe(update) {
  window.addEventListener('hashchange', update);
  window.addEventListener('popstate', update);
  return () => {
    window.removeEventListener('hashchange', update);
    window.removeEventListener('popstate', update);
  };
}

export function useRoute() {
  // Redirect effects can run before a parent passive subscription is mounted.
  // React rechecks this snapshot at subscription time, avoiding a blank page.
  useSyncExternalStore(subscribe, () => `${visit} ${window.location.href}`);
  return parse();
}

/** Converts a legacy `?invite=` link (sent by earlier builds) into the pilot route. */
export function migrateLegacyLinks() {
  const params = new URLSearchParams(window.location.search);
  const invite = params.get('invite');
  if (invite) {
    window.history.replaceState(null, '', `${window.location.pathname}#/accept-invite?token=${encodeURIComponent(invite)}`);
  }
}
