import { resolveSignoffTokenFromLocation } from './signoffStore';

export type AppPage =
  | 'home'
  | 'workspace'
  | 'simulator'
  | 'tripwire'
  | 'briefs'
  | 'ledger'
  | 'guide'
  | 'signoff'
  | 'not_found';

export interface ResolvedRoute {
  page: AppPage;
  path: string;
  token?: string;
}

export const NAV_ROUTES: Array<{
  page: Exclude<AppPage, 'signoff' | 'not_found' | 'simulator' | 'tripwire'>;
  label: string;
  shortLabel: string;
  path: string;
  description: string;
}> = [
  { page: 'home', label: 'Home', shortLabel: 'Home', path: '/', description: 'Quick tools, samples & recent briefs' },
  { page: 'workspace', label: 'Verify Brief', shortLabel: 'Verify', path: '/verify', description: 'Check briefs, run Simulator & Tripwire' },
  { page: 'briefs', label: 'Saved Briefs', shortLabel: 'Briefs', path: '/briefs', description: 'Reopen, compare & manage briefs' },
  { page: 'ledger', label: 'Token Ledger', shortLabel: 'Ledger', path: '/ledger', description: 'Common requirements by industry' },
  { page: 'guide', label: 'Help Guide', shortLabel: 'Guide', path: '/guide', description: 'Simple steps & team escalation' },
];

export function routeToPath(page: Exclude<AppPage, 'signoff' | 'not_found'>): string {
  switch (page) {
    case 'home':
      return '/';
    case 'workspace':
      return '/verify';
    case 'simulator':
      return '/simulator';
    case 'tripwire':
      return '/tripwire';
    case 'briefs':
      return '/briefs';
    case 'ledger':
      return '/ledger';
    case 'guide':
      return '/guide';
  }
}

function normalizePathname(raw: string): string {
  const cleaned = raw.replace(/\/+$/, '');
  return cleaned || '/';
}

/**
 * Resolves the active page from window.location.
 * Supports both History API paths (/, /verify, /briefs, /ledger, /signoff/:token)
 * and hash routes (#/briefs, #signoff/:token).
 */
export function resolveAppRoute(): ResolvedRoute {
  const signoffToken = resolveSignoffTokenFromLocation();
  if (signoffToken) {
    return {
      page: 'signoff',
      path: `/signoff/${signoffToken}`,
      token: signoffToken,
    };
  }

  // Optional hash-style page routing fallback (e.g. #/briefs)
  const hash = window.location.hash || '';
  if (hash.startsWith('#/')) {
    const hashPath = normalizePathname(hash.slice(1).split('?')[0]);
    const matched = matchStaticPath(hashPath);
    if (matched) return matched;
  }

  const pathname = normalizePathname(window.location.pathname || '/');
  return matchStaticPath(pathname) ?? { page: 'not_found', path: pathname };
}

function matchStaticPath(pathname: string): ResolvedRoute | null {
  switch (pathname) {
    case '/':
    case '/home':
      return { page: 'home', path: '/' };
    case '/verify':
    case '/workspace':
      return { page: 'workspace', path: '/verify' };
    case '/simulator':
    case '/gap-simulator':
      return { page: 'simulator', path: '/simulator' };
    case '/tripwire':
    case '/scope-tripwire':
      return { page: 'tripwire', path: '/tripwire' };
    case '/briefs':
    case '/saved-briefs':
      return { page: 'briefs', path: '/briefs' };
    case '/ledger':
    case '/token-ledger':
      return { page: 'ledger', path: '/ledger' };
    case '/guide':
    case '/helpline':
      return { page: 'guide', path: '/guide' };
    default:
      return null;
  }
}

export function navigateTo(path: string, opts?: { replace?: boolean }): void {
  const target = path.startsWith('/') ? path : `/${path}`;
  const current = window.location.pathname + window.location.search;
  if (current === target && !window.location.hash) return;

  if (opts?.replace) {
    window.history.replaceState({}, '', target);
  } else {
    window.history.pushState({}, '', target);
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
}
