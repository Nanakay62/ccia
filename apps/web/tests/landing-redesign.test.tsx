import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import { AuthProvider } from '../src/context/AuthContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { ToastProvider } from '../src/context/ToastContext.js';
import { SyncProvider } from '../src/context/SyncContext.js';
import { TenantProvider } from '../src/context/TenantContext.js';
import { LedgerProvider } from '../src/context/LedgerContext.js';
import { CashbookProvider } from '../src/context/CashbookContext.js';
import { SecurityEventsProvider } from '../src/context/SecurityEventsContext.js';
import { GivingProvider } from '../src/context/GivingContext.js';
import { ExpensesProvider } from '../src/context/ExpensesContext.js';
import { TithesProvider } from '../src/context/TithesContext.js';
import { FixedAssetsProvider } from '../src/context/FixedAssetsContext.js';
import { BudgetProvider } from '../src/context/BudgetContext.js';
import { PayrollProvider } from '../src/context/PayrollContext.js';
import { ReportsProvider } from '../src/context/ReportsContext.js';
import { OfferingsProvider } from '../src/context/OfferingsContext.js';
import { ApprovalProvider } from '../src/context/ApprovalContext.js';
import { LandingPageView } from '../src/components/landing/LandingPageView.js';
import { RegisterChurchPage } from '../src/components/landing/RegisterChurchPage.js';
import { App } from '../src/App.js';
import {
  isLandingLocation,
  isRegisterLocation,
  getRegisterPlanFromLocation,
} from '../src/utils/landingRoute.js';

const LandingWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <DemoProvider>
      <ToastProvider>
        <SyncProvider>
          <TenantProvider>{children}</TenantProvider>
        </SyncProvider>
      </ToastProvider>
    </DemoProvider>
  </AuthProvider>
);

const FullAppWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <DemoProvider>
      <ToastProvider>
        <SyncProvider>
          <TenantProvider>
            <ApprovalProvider>
              <LedgerProvider>
                <CashbookProvider>
                  <SecurityEventsProvider>
                    <GivingProvider>
                      <ExpensesProvider>
                        <BudgetProvider>
                          <PayrollProvider>
                            <ReportsProvider>
                              <OfferingsProvider>
                                <TithesProvider>
                                  <FixedAssetsProvider>{children}</FixedAssetsProvider>
                                </TithesProvider>
                              </OfferingsProvider>
                            </ReportsProvider>
                          </PayrollProvider>
                        </BudgetProvider>
                      </ExpensesProvider>
                    </GivingProvider>
                  </SecurityEventsProvider>
                </CashbookProvider>
              </LedgerProvider>
            </ApprovalProvider>
          </TenantProvider>
        </SyncProvider>
      </ToastProvider>
    </DemoProvider>
  </AuthProvider>
);

describe('Public Landing Page Redesign & Security Checks', () => {
  beforeEach(() => {
    localStorage.clear();
    window.location.hash = '#/landing';
  });

  afterEach(() => {
    cleanup();
  });

  it('removes Super Admin, /c/* tenant links, Demo button, TODO text, and forbidden technical jargon', () => {
    const { container } = render(
      <LandingWrapper>
        <LandingPageView onNavigateLogin={() => {}} />
      </LandingWrapper>
    );

    const text = container.textContent || '';

    // Zero Super Admin links in public navigation
    expect(screen.queryByText(/Super Admin/i)).toBeNull();

    // Zero public tenant links
    expect(text).not.toContain('/c/calvary-crystal');
    expect(text).not.toContain('/c/grace-hq');
    expect(text).not.toContain('/c/grace-legon');

    // Zero "See a demo church" button
    expect(screen.queryByText(/See a demo church/i)).toBeNull();

    // Zero TODO placeholders
    expect(text.toUpperCase()).not.toContain('TODO');

    // Zero forbidden technical wording
    expect(text).not.toMatch(/IndexedDB/i);
    expect(text).not.toMatch(/tenant-namespaced/i);
    expect(text).not.toMatch(/\bprovision\b/i);
    expect(text).not.toMatch(/3-layer isolation/i);
    expect(text).not.toMatch(/white-label/i);
    expect(text).not.toMatch(/\bSaaS\b/i);
    expect(text).not.toContain('/c/slug');

    // Required plain-English wording & sections present
    expect(text).toContain('your church’s own web address');
    expect(text).toContain('Add as many branches as you need');
    expect(text).not.toContain('Unlimited Branch Assemblies');
  });

  it('enforces required 12+ character admin password and confirmation on the dedicated registration page', async () => {
    render(
      <LandingWrapper>
        <RegisterChurchPage onNavigateLogin={() => {}} />
      </LandingWrapper>
    );

    fireEvent.change(screen.getByLabelText(/Church full name/i), {
      target: { value: 'Grace Chapel Tema' },
    });
    fireEvent.change(screen.getByLabelText(/Administrator or treasurer email/i), {
      target: { value: 'treasurer@gracechapeltema.org' },
    });
    fireEvent.change(screen.getByLabelText(/Admin password/i), {
      target: { value: 'shortpass' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: 'shortpass' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create church workspace/i }));
    });

    expect(screen.getByText(/Password must be at least 12 characters long/i)).toBeDefined();
    expect(screen.queryByText(/Your church workspace is ready/i)).toBeNull();
  });

  it('allows attaching a church logo on RegisterChurchPage and stores it on the provisioned church', async () => {
    render(
      <LandingWrapper>
        <RegisterChurchPage onNavigateLogin={() => {}} />
      </LandingWrapper>
    );

    const fileInput = screen.getByLabelText(/Church logo \(optional\)/i) as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'grace-crest.png', {
      type: 'image/png',
    });

    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Attached: grace-crest\.png/i)).toBeDefined();
    });
    const previewImg = screen.getByAltText(/logo preview/i) as HTMLImageElement;
    expect(previewImg.src).toContain('data:image/png;base64');

    fireEvent.change(screen.getByLabelText(/Church full name/i), {
      target: { value: 'Crestline Chapel Accra' },
    });
    fireEvent.change(screen.getByLabelText(/Administrator or treasurer email/i), {
      target: { value: 'admin@crestline.org' },
    });
    fireEvent.change(screen.getByLabelText(/Admin password/i), {
      target: { value: 'CrestlineStrong2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: 'CrestlineStrong2026!' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create church workspace/i }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Your church workspace is ready/i)).toBeDefined();
    });

    const churches = JSON.parse(localStorage.getItem('church_saas_churches_v1') || '[]') as Array<{
      slug: string;
      logoUrl: string | null;
    }>;
    const created = churches.find((c) => c.slug === 'crestline-chapel-accra');
    expect(created).toBeDefined();
    expect(created?.logoUrl).toContain('data:image/png;base64');
  });

  it('switches report tabs and opens accessible mobile menu', () => {
    render(
      <LandingWrapper>
        <LandingPageView onNavigateLogin={() => {}} />
      </LandingWrapper>
    );

    const voucherTab = screen.getByRole('tab', { name: /Payment voucher/i });
    fireEvent.click(voucherTab);
    expect(voucherTab.getAttribute('aria-selected')).toBe('true');

    const menuBtn = screen.getByRole('button', { name: /Open menu/i });
    fireEvent.click(menuBtn);
    expect(menuBtn.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuBtn.getAttribute('aria-expanded')).toBe('false');
  });

  it('blocks public unauthenticated access to #/super-admin route', () => {
    window.location.hash = '#/super-admin';

    render(
      <FullAppWrapper>
        <App />
      </FullAppWrapper>
    );

    // Public/non-super-admin users must NOT reach Super Admin control plane
    expect(screen.queryByText(/Super Admin SaaS Control Plane/i)).toBeNull();
    expect(screen.queryByText(/Super Admin Access Required/i)).toBeNull();
    // Should render standard church sign-in screen instead (with no public Super Admin link)
    expect(screen.queryByRole('button', { name: /^Super Admin$/i })).toBeNull();
  });

  it('routes default root URL, landing paths, and landing anchors to the landing page while preserving app routes', () => {
    // Default root URL and explicit landing paths
    expect(isLandingLocation({ pathname: '/', hash: '', search: '' })).toBe(true);
    expect(isLandingLocation({ pathname: '/landing', hash: '', search: '' })).toBe(true);
    expect(isLandingLocation({ pathname: '/landing/', hash: '', search: '' })).toBe(true);
    expect(isLandingLocation({ pathname: '/', hash: '#/landing', search: '' })).toBe(true);
    expect(isLandingLocation({ pathname: '/', hash: '#', search: '' })).toBe(true);
    expect(isLandingLocation({ pathname: '/', hash: '#/', search: '' })).toBe(true);

    // Landing section anchors
    for (const anchor of ['#top', '#main-content', '#how-it-works', '#reports', '#pricing', '#faq']) {
      expect(isLandingLocation({ pathname: '/', hash: anchor, search: '' })).toBe(true);
    }

    // Dedicated register route
    expect(isLandingLocation({ pathname: '/register', hash: '', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/', hash: '#/register', search: '' })).toBe(false);
    expect(isRegisterLocation({ pathname: '/register', hash: '', search: '' })).toBe(true);
    expect(isRegisterLocation({ pathname: '/register/', hash: '', search: '' })).toBe(true);
    expect(isRegisterLocation({ pathname: '/', hash: '#/register', search: '' })).toBe(true);
    expect(isRegisterLocation({ pathname: '/', hash: '#/register?plan=multi_branch', search: '' })).toBe(true);
    expect(getRegisterPlanFromLocation({ pathname: '/', hash: '#/register?plan=multi_branch', search: '' })).toBe('multi_branch');
    expect(getRegisterPlanFromLocation({ pathname: '/', hash: '#/register', search: '' })).toBe('single_assembly');

    // App, login, super-admin, and demo URLs
    expect(isLandingLocation({ pathname: '/login', hash: '', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/c/calvary-crystal', hash: '', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/super-admin', hash: '', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/', hash: '#/login', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/', hash: '#/c/calvary-crystal', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/', hash: '#/dashboard', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/', hash: '#/reports', search: '' })).toBe(false);
    expect(isLandingLocation({ pathname: '/', hash: '', search: '?demo=true' })).toBe(false);
  });

  it('uses sticky header without overflow-x-hidden and navigates hero CTA to the dedicated registration page', () => {
    const onNavigateRegister = vi.fn();
    const { container } = render(
      <LandingWrapper>
        <LandingPageView onNavigateLogin={() => {}} onNavigateRegister={onNavigateRegister} />
      </LandingWrapper>
    );

    const root = container.querySelector('.landing-page')!;
    expect(root.className).toContain('overflow-x-clip');
    expect(root.className).not.toContain('overflow-x-hidden');

    const header = container.querySelector('header')!;
    expect(header.className).toContain('sticky');
    expect(header.className).toContain('top-0');

    // Registration form fields do not live inline on landing page anymore
    expect(container.querySelector('#reg-church-name')).toBeNull();

    fireEvent.click(screen.getAllByRole('link', { name: /Register your church/i })[0]!);
    expect(onNavigateRegister).toHaveBeenCalledTimes(1);
  });

  it('renders eager 2x WebP hero screenshots in generic laptop and phone frames without the legacy glass card', () => {
    const { container } = render(
      <LandingWrapper>
        <LandingPageView onNavigateLogin={() => {}} />
      </LandingWrapper>
    );

    expect(container.querySelector('.landing-glass-phone')).toBeNull();

    const laptopImg = container.querySelector(
      'img[src="/images/landing/hero-dashboard-laptop.webp"]'
    ) as HTMLImageElement | null;
    const phoneImg = container.querySelector(
      'img[src="/images/landing/hero-counting-phone.webp"]'
    ) as HTMLImageElement | null;

    expect(laptopImg).not.toBeNull();
    expect(phoneImg).not.toBeNull();

    expect(laptopImg?.getAttribute('loading')).toBe('eager');
    expect(laptopImg?.getAttribute('width')).toBe('1600');
    expect(laptopImg?.getAttribute('height')).toBe('878');
    expect(laptopImg?.getAttribute('alt')).toContain('Demo Assembly');

    expect(phoneImg?.getAttribute('loading')).toBe('eager');
    expect(phoneImg?.getAttribute('width')).toBe('640');
    expect(phoneImg?.getAttribute('height')).toBe('1280');
    expect(phoneImg?.getAttribute('alt')).toContain('Demo Assembly');
  });
});
