import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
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
import { App } from '../src/App.js';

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

  it('enforces required 12+ character admin password and confirmation on registration', async () => {
    render(
      <LandingWrapper>
        <LandingPageView onNavigateLogin={() => {}} />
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
});
