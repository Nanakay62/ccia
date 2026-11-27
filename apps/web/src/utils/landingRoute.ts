const LANDING_ANCHOR_ROUTES = new Set([
  'landing',
  'top',
  'main-content',
  'how-it-works',
  'features',
  'reports',
  'security',
  'pricing',
  'register',
  'faq',
]);

// Exclude 'reports' from slash routes so '#/reports' resolves to the in-app Reports tab.
const LANDING_SLASH_ROUTES = new Set([
  'landing',
  'top',
  'main-content',
  'how-it-works',
  'features',
  'security',
  'pricing',
  'register',
  'faq',
]);

export type LocationLike = Pick<Location, 'hash' | 'pathname' | 'search'>;

/**
 * Determines whether the current URL should display the public landing page
 * instead of mounting the authenticated accounting workspace.
 */
export function isLandingLocation(loc?: LocationLike): boolean {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target) return false;

  const rawHash = (target.hash || '').split('?')[0] || '';
  const hashClean = rawHash.replace(/^#\/?/, '');

  if (hashClean) {
    if (rawHash.startsWith('#/')) {
      return LANDING_SLASH_ROUTES.has(hashClean);
    }
    return LANDING_ANCHOR_ROUTES.has(hashClean);
  }

  if (new URLSearchParams(target.search || '').get('demo') === 'true') {
    return false;
  }

  const path = (target.pathname || '').replace(/^\/+|\/+$/g, '');
  return path === '' || path === 'landing';
}
