export function detectInitialRoute(
  pathname?: string,
  hash?: string,
  entryAttr?: string
): 'library' | 'admin' {
  if (entryAttr !== undefined) {
    if (entryAttr === 'admin') return 'admin';
  } else if (typeof document !== 'undefined' && document.body?.dataset?.entry === 'admin') {
    return 'admin';
  }

  const rawPath =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const currentHash =
    hash ?? (typeof window !== 'undefined' ? window.location.hash : '');

  const path = rawPath.replace(/\/+$/, '');
  if (
    path.endsWith('/admin') ||
    path.endsWith('/admin/index.html') ||
    currentHash === '#/admin'
  ) {
    return 'admin';
  }
  return 'library';
}

export function getBasePath(pathname?: string): string {
  const raw =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');

  let clean = raw;
  if (clean.endsWith('/index.html')) {
    clean = clean.slice(0, -'index.html'.length);
  }

  if (clean.endsWith('/admin/')) {
    clean = clean.slice(0, -'admin/'.length);
  } else if (clean.endsWith('/admin')) {
    clean = clean.slice(0, -'admin'.length);
  }

  if (!clean) return '/';
  return clean.endsWith('/') ? clean : `${clean}/`;
}

export function isGithubPagesHost(hostname?: string): boolean {
  const host = (
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  )
    .trim()
    .toLowerCase();
  return host.endsWith('.github.io');
}

export function getAppRootPath(pathname?: string, hostname?: string): string {
  const rawPath =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  if (isGithubPagesHost(hostname)) {
    const first = rawPath.split('/').filter(Boolean)[0];
    return first ? `/${first}/` : '/';
  }
  return '/';
}

export function detectNotFoundPath(
  pathname?: string,
  hash?: string,
  hostname?: string
): string | null {
  const rawPath =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const currentHash =
    hash ?? (typeof window !== 'undefined' ? window.location.hash : '');
  const host = (
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  )
    .trim()
    .toLowerCase();

  const normalizedHash = currentHash.trim().toLowerCase();
  if (normalizedHash.startsWith('#/')) {
    if (
      normalizedHash === '#/admin' ||
      normalizedHash === '#/' ||
      normalizedHash === '#/guestbook' ||
      normalizedHash === '#/it-dept' ||
      normalizedHash === '#/quiz' ||
      normalizedHash === '#/quotes' ||
      normalizedHash === '#/catalog' ||
      normalizedHash === '#/news' ||
      normalizedHash === '#/contact' ||
      normalizedHash === '#/site-map'
    ) {
      return null;
    }
    return normalizedHash.slice(1);
  }

  const cleanPath = rawPath.replace(/\/+$/, '') || '/';
  const lowerClean = cleanPath.toLowerCase();
  if (
    lowerClean === '/' ||
    lowerClean === '/index.html' ||
    lowerClean === '/admin' ||
    lowerClean === '/admin/index.html'
  ) {
    return null;
  }

  const explicitMissingPaths = ['/404', '/not-found', '/sys-lost', '/cs30'];
  const segments = cleanPath.split('/').filter(Boolean);

  if (isGithubPagesHost(host)) {
    if (segments.length === 1) {
      return explicitMissingPaths.includes(lowerClean) ? lowerClean : null;
    }
    const sub = segments.slice(1).map((s) => s.toLowerCase());
    if (
      (sub.length === 1 && (sub[0] === 'index.html' || sub[0] === 'admin')) ||
      (sub.length === 2 && sub[0] === 'admin' && sub[1] === 'index.html')
    ) {
      return null;
    }
    return `/${segments.slice(1).join('/')}`;
  }

  if (host) {
    // On localhost, preview hosts, or custom domains, any non-app path is a 404.
    return cleanPath;
  }

  // Hostname omitted (unit test without DOM): preserve trailing-slash single-segment repo root safety.
  for (const suffix of explicitMissingPaths) {
    if (lowerClean.endsWith(suffix)) {
      return suffix;
    }
  }
  if (segments.length === 1 && rawPath.endsWith('/')) {
    return null;
  }
  return cleanPath;
}

export function detectHashSection(
  hash?: string
): 'guestbook' | 'it-dept' | 'quiz' | 'quotes' | 'catalog' | 'news' | 'contact' | 'site-map' | null {
  const currentHash =
    (hash ?? (typeof window !== 'undefined' ? window.location.hash : ''))
      .trim()
      .toLowerCase();
  if (currentHash === '#/guestbook') return 'guestbook';
  if (currentHash === '#/it-dept') return 'it-dept';
  if (currentHash === '#/quiz') return 'quiz';
  if (currentHash === '#/quotes') return 'quotes';
  if (currentHash === '#/catalog') return 'catalog';
  if (currentHash === '#/news') return 'news';
  if (currentHash === '#/contact') return 'contact';
  if (currentHash === '#/site-map') return 'site-map';
  return null;
}

export function isFsocietyHiddenRoute(
  pathname?: string,
  hash?: string,
  hostname?: string
): boolean {
  const rawPath =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const currentHash = (
    hash ?? (typeof window !== 'undefined' ? window.location.hash : '')
  )
    .trim()
    .toLowerCase();
  const host = (
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  )
    .trim()
    .toLowerCase();

  if (currentHash === '#/fsociety' || currentHash === '#/fsociety/') {
    return true;
  }

  const clean = rawPath.replace(/\/+$/, '').toLowerCase();
  const segments = clean.split('/').filter(Boolean);

  if (isGithubPagesHost(host)) {
    return segments.length === 2 && segments[1] === 'fsociety';
  }

  if (host) {
    return clean === '/fsociety';
  }

  // Hostname omitted: match /fsociety (no trailing slash) or /repo/fsociety
  if (segments.length === 1 && segments[0] === 'fsociety' && !rawPath.endsWith('/')) {
    return true;
  }
  return segments.length === 2 && segments[1] === 'fsociety';
}
