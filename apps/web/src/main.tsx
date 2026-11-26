import React, { Suspense, lazy, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { TenantProvider } from './context/TenantContext.js';
import { LandingPageView } from './components/landing/LandingPageView.js';
import './index.css';

const AuthenticatedApp = lazy(() => import('./AuthenticatedApp.js'));

const LANDING_HASH_ROUTES = new Set([
  'landing',
  'how-it-works',
  'features',
  'reports',
  'security',
  'pricing',
  'register',
  'faq',
]);

function isLandingLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const hashClean = (window.location.hash || '').split('?')[0]?.replace(/^#\/?/, '') || '';
  if (hashClean) {
    return LANDING_HASH_ROUTES.has(hashClean);
  }
  const path = window.location.pathname.replace(/^\/+/, '');
  return path === 'landing';
}

const RootRouter: React.FC = () => {
  const { lockApp } = useAuth();
  const [onLanding, setOnLanding] = useState<boolean>(() => isLandingLocation());

  useEffect(() => {
    const syncRoute = () => setOnLanding(isLandingLocation());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  if (onLanding) {
    return (
      <LandingPageView
        onNavigateLogin={(slug) => {
          lockApp();
          window.location.hash = slug ? `#/c/${encodeURIComponent(slug)}` : '#/login';
          setOnLanding(false);
        }}
        onNavigateApp={() => {
          window.location.hash = '#/dashboard';
          setOnLanding(false);
        }}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F4F7FF] text-[#101C4D] text-sm font-medium">
          Loading EcclesiaBooks GH...
        </div>
      }
    >
      <AuthenticatedApp />
    </Suspense>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <TenantProvider>
        <RootRouter />
      </TenantProvider>
    </AuthProvider>
  </React.StrictMode>
);
