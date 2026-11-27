import React, { Suspense, lazy, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { TenantProvider } from './context/TenantContext.js';
import { LandingPageView } from './components/landing/LandingPageView.js';
import { RegisterChurchPage } from './components/landing/RegisterChurchPage.js';
import { getPublicPage, getRegisterPlanFromLocation } from './utils/landingRoute.js';
import './index.css';

const AuthenticatedApp = lazy(() => import('./AuthenticatedApp.js'));

const RootRouter: React.FC = () => {
  const { lockApp } = useAuth();
  const [publicPage, setPublicPage] = useState<'landing' | 'register' | 'app'>(() =>
    getPublicPage()
  );

  useEffect(() => {
    const syncRoute = () => setPublicPage(getPublicPage());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  if (publicPage === 'landing') {
    return (
      <LandingPageView
        onNavigateLogin={(slug) => {
          lockApp();
          window.location.hash = slug ? `#/c/${encodeURIComponent(slug)}` : '#/login';
          setPublicPage('app');
        }}
        onNavigateRegister={(plan) => {
          window.location.hash = plan
            ? `#/register?plan=${encodeURIComponent(plan)}`
            : '#/register';
          window.scrollTo({ top: 0, behavior: 'auto' });
          setPublicPage('register');
        }}
        onNavigateApp={() => {
          window.location.hash = '#/dashboard';
          setPublicPage('app');
        }}
      />
    );
  }

  if (publicPage === 'register') {
    return (
      <RegisterChurchPage
        initialPlan={getRegisterPlanFromLocation()}
        onNavigateLanding={(sectionId) => {
          window.location.hash = sectionId ? `#${sectionId}` : '#/landing';
          window.scrollTo({ top: 0, behavior: 'auto' });
          setPublicPage('landing');
        }}
        onNavigateLogin={(slug) => {
          lockApp();
          window.location.hash = slug ? `#/c/${encodeURIComponent(slug)}` : '#/login';
          setPublicPage('app');
        }}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F4F7FF] text-[#101C4D] text-sm font-medium">
          Loading DycsonLedger...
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
