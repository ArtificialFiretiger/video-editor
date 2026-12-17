export interface AppLocation {
  pathname: string;
  search: string;
}

/**
 * Strips Vite's configured BASE_URL (e.g. '/videoeditor/') from a URL pathname
 * so internal route matching always produces '/', '/editor', '/player', '/gallery', etc.
 */
function stripConfiguredBase(rawPathname: string): string {
  const baseEnv = import.meta.env.BASE_URL || '/';
  const baseNoSlash =
    baseEnv === '/' || baseEnv === './' || baseEnv === '.'
      ? ''
      : baseEnv.replace(/\/+$/, '');

  let path = rawPathname || '/';
  if (baseNoSlash) {
    if (path === baseNoSlash || path === `${baseNoSlash}/`) {
      path = '/';
    } else if (path.startsWith(`${baseNoSlash}/`)) {
      path = path.slice(baseNoSlash.length) || '/';
    }
  }

  // Also strip '/index.html' if opened directly on static hosting
  if (path === '/index.html') {
    path = '/';
  }

  if (!path.startsWith('/')) {
    path = `/${path}`;
  }

  return path;
}

/**
 * Normalizes an internal route string like '/gallery', 'gallery', or '/player/123?autoplay=1'.
 */
export function normalizeAppTarget(target: string): {
  pathname: string;
  search: string;
  full: string;
} {
  const cleanTarget = (target || '/').trim();
  const [rawPathPart, ...searchParts] = cleanTarget.split('?');
  let pathname = rawPathPart.startsWith('#') ? rawPathPart.slice(1) : rawPathPart;
  if (!pathname.startsWith('/')) {
    pathname = `/${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  const search = searchParts.length > 0 ? `?${searchParts.join('?')}` : '';
  return {
    pathname,
    search,
    full: `${pathname}${search}`,
  };
}

/**
 * Converts an internal route into a base-independent hash href (e.g. '#/gallery', '#/player').
 * Hash URLs never depend on root '/' base URLs and work under any subpath like /videoeditor.
 */
export function toAppHref(target: string): string {
  const { full } = normalizeAppTarget(target);
  return `#${full}`;
}

/**
 * Reads the active route from window.location.hash first (e.g. '#/gallery'),
 * falling back to pathname minus Vite's configured base path for direct entry URLs.
 */
export function getRouteFromLocation(): AppLocation {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '' };
  }

  const hash = window.location.hash || '';
  if (hash.startsWith('#/') || hash === '#') {
    const inside = hash.length > 1 ? hash.slice(1) : '/';
    const parsed = normalizeAppTarget(inside);
    return {
      pathname: parsed.pathname,
      search: parsed.search,
    };
  }

  const strippedPath = stripConfiguredBase(window.location.pathname || '/');
  const parsed = normalizeAppTarget(`${strippedPath}${window.location.search || ''}`);
  return {
    pathname: parsed.pathname,
    search: parsed.search,
  };
}

/**
 * Navigates using hash-based routing so links never depend on root base URLs.
 */
export function navigateToRoute(target: string): AppLocation {
  const parsed = normalizeAppTarget(target);
  const nextHash = `#${parsed.full}`;
  if (typeof window !== 'undefined') {
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo(0, 0);
  }
  return {
    pathname: parsed.pathname,
    search: parsed.search,
  };
}

/**
 * Updates the current hash route via history.replaceState without altering the deployment subpath.
 */
export function replaceAppRoute(target: string): void {
  if (typeof window === 'undefined') return;
  const parsed = normalizeAppTarget(target);
  const nextHash = `#${parsed.full}`;
  const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState({}, '', nextUrl);
  }
}
