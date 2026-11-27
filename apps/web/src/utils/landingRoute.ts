const LANDING_ANCHOR_ROUTES = new Set([
  'landing',
  'top',
  'main-content',
  'how-it-works',
  'features',
  'reports',
  'security',
  'pricing',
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
  'faq',
]);

export type LocationLike = Pick<Location, 'hash' | 'pathname' | 'search'>;
export type RegisterPlanParam = 'single_assembly' | 'multi_branch';

function getCleanHash(loc: LocationLike): { rawHash: string; hashClean: string } {
  const rawHash = (loc.hash || '').split('?')[0] || '';
  return { rawHash, hashClean: rawHash.replace(/^#\/?/, '') };
}

/**
 * Determines whether the current URL targets the dedicated public registration page.
 */
export function isRegisterLocation(loc?: LocationLike): boolean {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target) return false;

  const { hashClean } = getCleanHash(target);
  if (hashClean) {
    return hashClean === 'register';
  }

  const path = (target.pathname || '').replace(/^\/+|\/+$/g, '');
  return path === 'register';
}

/**
 * Reads an optional subscription plan pre-selection from the registration route query string.
 */
export function getRegisterPlanFromLocation(loc?: LocationLike): RegisterPlanParam {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target) return 'single_assembly';

  const hashQuery = (target.hash || '').includes('?') ? (target.hash || '').split('?')[1] : '';
  const hashPlan = new URLSearchParams(hashQuery).get('plan');
  const searchPlan = new URLSearchParams(target.search || '').get('plan');
  const candidate = hashPlan || searchPlan;
  return candidate === 'multi_branch' ? 'multi_branch' : 'single_assembly';
}

/**
 * Determines whether the current URL should display the public landing page
 * instead of mounting the authenticated accounting workspace or registration page.
 */
export function isLandingLocation(loc?: LocationLike): boolean {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target) return false;

  if (isRegisterLocation(target)) {
    return false;
  }

  const { rawHash, hashClean } = getCleanHash(target);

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

/**
 * Resolves which public entry surface should mount at the current location.
 */
export function getPublicPage(loc?: LocationLike): 'landing' | 'register' | 'app' {
  if (isRegisterLocation(loc)) return 'register';
  if (isLandingLocation(loc)) return 'landing';
  return 'app';
}
