import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import {
  buildTenantManifest,
  evaluateSubscriptionAccess,
  generateOfferingPresetCategories,
  slugifyChurchName,
} from '@church/domain';
import { AuthProvider, useAuth } from '../src/context/AuthContext.js';
import { TenantProvider, useTenant } from '../src/context/TenantContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { SyncProvider } from '../src/context/SyncContext.js';
import { LedgerProvider, useLedger } from '../src/context/LedgerContext.js';
import { GivingProvider } from '../src/context/GivingContext.js';
import { ExpensesProvider, useExpenses } from '../src/context/ExpensesContext.js';
import { ToastProvider } from '../src/context/ToastContext.js';
import { RouterProvider, useRouter } from '../src/context/RouterContext.js';
import { CountingSheetView } from '../src/components/giving/CountingSheetView.js';
import { LandingPageView } from '../src/components/landing/LandingPageView.js';
import { RegisterChurchPage } from '../src/components/landing/RegisterChurchPage.js';
import { LockScreen } from '../src/components/LockScreen.js';
import { SuperAdminView } from '../src/components/superadmin/SuperAdminView.js';
import { ChurchLetterhead } from '../src/components/common/ChurchLetterhead.js';
import {
  getStorageKey,
  getTenantIndexedDbName,
  loadFromStore,
  saveToStore,
} from '../src/utils/database.js';

const FullProviderWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <TenantProvider>
      <DemoProvider>
        <SyncProvider>
          <LedgerProvider>
            <GivingProvider>
              <ExpensesProvider>
                <ToastProvider>
                  <RouterProvider>{children}</RouterProvider>
                </ToastProvider>
              </ExpensesProvider>
            </GivingProvider>
          </LedgerProvider>
        </SyncProvider>
      </DemoProvider>
    </TenantProvider>
  </AuthProvider>
);

describe('Multi-Tenant White-Label SaaS Refactor', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. generates Standard, Charismatic, and Custom offering presets cleanly', () => {
    const std = generateOfferingPresetCategories('church-a', 'STANDARD');
    expect(std.map((c) => c.name)).toEqual(['Tithes', 'General Offering']);

    const charis = generateOfferingPresetCategories('church-b', 'CHARISMATIC');
    expect(charis.map((c) => c.name)).toEqual([
      'Tithes',
      'General Offering',
      'Seed Faith',
      'First Fruit',
    ]);

    const custom = generateOfferingPresetCategories('church-c', 'CUSTOM');
    expect(custom).toEqual([]);
  });

  it('2. namespaces offline IndexedDB & storage keys per church_id without cross-tenant contamination', () => {
    expect(getTenantIndexedDbName('church-111')).toBe('cashbook_offline_church-111');
    expect(getTenantIndexedDbName('church-222')).toBe('cashbook_offline_church-222');

    saveToStore('draft_sheet', false, { total: 500 }, 'church-111');
    saveToStore('draft_sheet', false, { total: 999 }, 'church-222');

    expect(getStorageKey('draft_sheet', false, 'church-111')).toContain('cashbook_offline_church-111_');
    expect(loadFromStore<{ total: number }>('draft_sheet', false, { total: 0 }, 'church-111').total).toBe(500);
    expect(loadFromStore<{ total: number }>('draft_sheet', false, { total: 0 }, 'church-222').total).toBe(999);
  });

  it('3. renders dynamic offering categories on CountingSheetView instead of hardcoded fields', () => {
    const DynamicCategoryTester: React.FC = () => {
      const { addOfferingCategory } = useTenant();
      return (
        <div>
          <button
            type="button"
            onClick={() =>
              addOfferingCategory({
                name: 'Harvest Thanksgiving',
                isRestricted: true,
                hqRemittancePercent: 10,
              })
            }
          >
            Seed Custom Stream
          </button>
          <CountingSheetView />
        </div>
      );
    };

    render(
      <FullProviderWrapper>
        <DynamicCategoryTester />
      </FullProviderWrapper>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Seed Custom Stream' }));
    expect(screen.getByText('Harvest Thanksgiving')).toBeDefined();
    expect(screen.getAllByText('10% HQ').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Harvest Thanksgiving amount')).toBeDefined();
    expect(screen.getByLabelText('Harvest Thanksgiving channel')).toBeDefined();
  });

  it('4. enforces voucher approval workflow: DRAFT/PENDING vouchers do not post to ledger until APPROVED', () => {
    let voucherOps: ReturnType<typeof useExpenses> | null = null;
    let ledgerOps: ReturnType<typeof useLedger> | null = null;

    const VoucherTester: React.FC = () => {
      voucherOps = useExpenses();
      ledgerOps = useLedger();
      return null;
    };

    render(
      <FullProviderWrapper>
        <VoucherTester />
      </FullProviderWrapper>
    );

    const initialEntriesCount = ledgerOps!.entries.length;

    // Create a PENDING_APPROVAL voucher: must NOT post to ledger
    let createdId = '';
    act(() => {
      const res = voucherOps!.createPaymentVoucher({
        payeeName: 'ECG Accra',
        fundId: 'fund-gen',
        expenseAccountId: 'acct-5020',
        expenseAccountName: 'Utilities',
        purpose: 'Prepaid power meter',
        paymentMethod: 'MOMO',
        currency: 'GHS',
        grossAmountPesewas: 150000n,
        withholdingTaxRate: 0,
        status: 'PENDING_APPROVAL',
      });
      createdId = res.voucher.id;
      expect(res.voucher.status).toBe('PENDING_APPROVAL');
      expect(res.journalEntryId).toBe('');
    });
    expect(ledgerOps!.entries.length).toBe(initialEntriesCount);

    // Approve voucher: NOW it posts to ledger
    act(() => {
      const approved = voucherOps!.approvePaymentVoucher(createdId);
      expect(approved.voucher.status).toBe('APPROVED');
      expect(approved.journalEntryId).toBeTruthy();
    });
    expect(ledgerOps!.entries.length).toBe(initialEntriesCount + 1);
  });

  it('5. blocks write operations when a church subscription expires while preserving read access', () => {
    const expiredEval = evaluateSubscriptionAccess({
      name: 'Maranatha Chapel',
      subscriptionStatus: 'past_due',
      subscriptionExpiresAt: '2026-01-01T00:00:00Z',
    });
    expect(expiredEval.canRead).toBe(true);
    expect(expiredEval.canWrite).toBe(false);
    expect(expiredEval.isExpired).toBe(true);

    const activeEval = evaluateSubscriptionAccess({
      name: 'Grace Legon',
      subscriptionStatus: 'active',
      subscriptionExpiresAt: '2099-01-01T00:00:00Z',
    });
    expect(activeEval.canRead).toBe(true);
    expect(activeEval.canWrite).toBe(true);
    expect(activeEval.isExpired).toBe(false);
  });

  it('6. builds white-label PWA manifest and updates ChurchLetterhead when switching church', () => {
    const manifest = buildTenantManifest({
      id: 'c-legon',
      name: 'Grace Assembly — Legon Branch',
      shortName: 'Grace Legon',
      slug: 'grace-legon',
      primaryColor: '#0f4c81',
      logoUrl: 'https://cdn.example.org/logos/c-legon/logo.png',
    });

    expect(manifest.name).toBe('Grace Assembly — Legon Branch');
    expect(manifest.short_name).toBe('Grace Legon');
    expect(manifest.start_url).toBe('/c/grace-legon');
    expect(manifest.theme_color).toBe('#0f4c81');
    expect(manifest.icons[0]!.src).toBe('https://cdn.example.org/logos/c-legon/logo.png');

    const BrandSwitchTester: React.FC = () => {
      const { switchChurch } = useAuth();
      return (
        <div>
          <button
            type="button"
            onClick={() => switchChurch('00000000-0000-0000-0000-000000000002', 'Grace Legon', 'grace-legon')}
          >
            Switch to Grace Legon
          </button>
          <ChurchLetterhead documentTitle="Monthly Cashbook Statement" />
        </div>
      );
    };

    render(
      <FullProviderWrapper>
        <BrandSwitchTester />
      </FullProviderWrapper>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Grace Legon' }));
    expect(screen.getByText('Grace Assembly — Legon Branch')).toBeDefined();
  });

  it('7. renders public LandingPageView CTA and RegisterChurchPage to create a trial church with 12-char admin password', async () => {
    const onNavigateRegister = vi.fn();
    render(
      <FullProviderWrapper>
        <LandingPageView
          onNavigateLogin={() => {}}
          onNavigateRegister={onNavigateRegister}
          onNavigateApp={() => {}}
        />
      </FullProviderWrapper>
    );

    expect(screen.getAllByText(/DycsonLedger/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Simple pricing in Ghana Cedis/i)).toBeDefined();
    expect(screen.getByAltText(/Demo Assembly church accounting dashboard/i)).toBeDefined();
    expect(screen.getByAltText(/Demo Assembly Sunday counting sheet on an Android phone/i)).toBeDefined();

    // FAQ accordion toggle on LandingPageView
    const securityFaqBtn = screen.getByRole('button', {
      name: /Is our data safe and separated from other churches\?/i,
    });
    fireEvent.click(securityFaqBtn);
    expect(securityFaqBtn.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Start multi-branch trial/i }));
    expect(onNavigateRegister).toHaveBeenCalledWith('multi_branch');

    cleanup();

    render(
      <FullProviderWrapper>
        <RegisterChurchPage initialPlan="single_assembly" onNavigateLogin={() => {}} />
      </FullProviderWrapper>
    );

    fireEvent.change(screen.getByPlaceholderText(/Victory Sanctuary Accra/i), {
      target: { value: 'New Covenant Temple' },
    });
    expect(screen.getByText(/\/c\/new-covenant-temple/i)).toBeDefined();

    fireEvent.change(screen.getByLabelText(/Administrator or treasurer email/i), {
      target: { value: 'treasurer@newcovenant.org' },
    });
    fireEvent.change(screen.getByLabelText(/Admin password/i), {
      target: { value: 'NewCovenant2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: 'NewCovenant2026!' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create church workspace/i }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Your church workspace is ready/i)).toBeDefined();
    });
    expect(screen.getAllByText(/\/c\/new-covenant-temple/i).length).toBeGreaterThanOrEqual(1);
    expect(slugifyChurchName('Grace Assembly — Legon!')).toBe('grace-assembly-legon');
  });

  it('8. renders SuperAdminView when switched to Super Admin and shows ledger summary & statuses', () => {
    render(
      <FullProviderWrapper>
        <SuperAdminView onBackToApp={() => {}} onOpenBrandedLogin={() => {}} />
      </FullProviderWrapper>
    );

    // Initially blocked for regular Treasurer role
    expect(screen.getByText(/Super Admin Access Required/i)).toBeDefined();

    // Switch to Super Admin
    fireEvent.click(screen.getByRole('button', { name: /Switch to Super Admin/i }));
    expect(screen.getByText(/Super Admin SaaS Control Plane/i)).toBeDefined();
    expect(screen.getByLabelText(/Platform portfolio summary/i)).toBeDefined();
    expect(screen.getByText(/Monthly Recurring Revenue/i)).toBeDefined();
    expect(screen.getAllByText(/Maranatha Chapel Tema/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Expiring soon/i).length).toBeGreaterThanOrEqual(1);
  });

  it('9. requires slug confirmation and reason before expiring a church license and logs immutable audit trail', () => {
    render(
      <FullProviderWrapper>
        <SuperAdminView onBackToApp={() => {}} onOpenBrandedLogin={() => {}} />
      </FullProviderWrapper>
    );

    fireEvent.click(screen.getByRole('button', { name: /Switch to Super Admin/i }));

    // Open Expire modal for the first active church (Calvary Crystal Church)
    const expireButtons = screen.getAllByRole('button', { name: /^Expire$/i });
    fireEvent.click(expireButtons[0]);

    expect(screen.getByText(/Expire church license/i)).toBeDefined();

    // Attempt confirm with wrong slug
    fireEvent.change(screen.getByLabelText(/Type church slug/i), {
      target: { value: 'wrong-slug' },
    });
    fireEvent.change(screen.getByLabelText(/Reason \(logged to audit trail\)/i), {
      target: { value: 'Unpaid annual invoice' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Expire license$/i }));
    expect(screen.getByRole('alert')).toBeDefined();

    // Enter correct slug for Calvary Crystal Church ('calvary-crystal')
    fireEvent.change(screen.getByLabelText(/Type church slug/i), {
      target: { value: 'calvary-crystal' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Expire license$/i }));

    expect(screen.getByText(/Church license marked read-only \(past_due\) and logged\./i)).toBeDefined();

    // Check Audit Logs tab
    fireEvent.click(screen.getByRole('button', { name: /Audit Logs/i }));
    expect(screen.getAllByText(/EXPIRE_CHURCH_LICENSE/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Unpaid annual invoice/i)).toBeDefined();
  });

  it('10. records a structured GHS license renewal payment and extends subscription expiry', () => {
    render(
      <FullProviderWrapper>
        <SuperAdminView onBackToApp={() => {}} onOpenBrandedLogin={() => {}} />
      </FullProviderWrapper>
    );

    fireEvent.click(screen.getByRole('button', { name: /Switch to Super Admin/i }));

    const renewButtons = screen.getAllByRole('button', { name: /^Renew$/i });
    fireEvent.click(renewButtons[0]);

    expect(screen.getByText(/Renew license & record payment/i)).toBeDefined();
    fireEvent.change(screen.getByLabelText(/Amount paid \(GHS\)/i), {
      target: { value: '3000.00' },
    });
    fireEvent.change(screen.getByLabelText(/Payment reference/i), {
      target: { value: 'MTN-MOMO-998811' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Record payment & renew/i }));

    expect(screen.getByText(/Payment recorded and church license extended\./i)).toBeDefined();

    // Switch to Payments tab and confirm reference appears
    fireEvent.click(screen.getByRole('button', { name: /^Payments \(/i }));
    expect(screen.getByText(/MTN-MOMO-998811/i)).toBeDefined();
  });

  it('11. navigates to full-page ChurchDetailPage with 6 tabs, notes, and Open App support reason', () => {
    const onBackToApp = vi.fn();
    let capturedSessionActive = false;
    const SessionProbe: React.FC = () => {
      const { superAdminSession } = useTenant();
      capturedSessionActive = superAdminSession.active;
      return null;
    };

    render(
      <FullProviderWrapper>
        <SessionProbe />
        <SuperAdminView onBackToApp={onBackToApp} onOpenBrandedLogin={() => {}} />
      </FullProviderWrapper>
    );

    fireEvent.click(screen.getByRole('button', { name: /Switch to Super Admin/i }));

    // Open ChurchDetailPage via View details
    const detailButtons = screen.getAllByRole('button', { name: /View details/i });
    fireEvent.click(detailButtons[0]);

    // Verify detail tabs exist
    expect(screen.getByRole('tab', { name: /^Overview$/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /^Users & Roles/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /^Offering Streams/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /^Payments/i })).toBeDefined();
    expect(screen.getByRole('tab', { name: /^Activity/i })).toBeDefined();
    const notesTab = screen.getByRole('tab', { name: /^Notes/i });
    fireEvent.click(notesTab);

    fireEvent.change(screen.getByPlaceholderText(/Record call outcomes/i), {
      target: { value: 'Confirmed MoMo receipt with Deacon Mensah.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save note/i }));
    expect(screen.getByText(/Confirmed MoMo receipt with Deacon Mensah\./i)).toBeDefined();

    // Open Workspace requires support reason
    fireEvent.click(screen.getByRole('tab', { name: /^Overview$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Open App/i }));
    fireEvent.change(screen.getByLabelText(/Support reason \*/i), {
      target: { value: 'Checking October trial balance discrepancy' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Open workspace$/i }));

    expect(onBackToApp).toHaveBeenCalledTimes(1);
    expect(capturedSessionActive).toBe(true);
  });

  it('12. registers a trial blank-slate church with confirmed password and signs into /c/[slug] directly to dashboard', async () => {
    const TrialFlowHarness: React.FC = () => {
      const { route, navigate } = useRouter();
      const { isLocked, lockApp, currentUser } = useAuth();
      const { activeChurch, activeOfferingCategories } = useTenant();

      return (
        <div>
          <span data-testid="route-type">{route.type}</span>
          <span data-testid="lock-state">{isLocked ? 'LOCKED' : 'UNLOCKED'}</span>
          <span data-testid="active-slug">{activeChurch.slug}</span>
          <span data-testid="user-slug">{currentUser.churchSlug}</span>
          <span data-testid="cat-count">{activeOfferingCategories.length}</span>
          {route.type === 'landing' && (
            <LandingPageView
              onNavigateLogin={(slug) => {
                lockApp();
                navigate(slug ? `#/c/${encodeURIComponent(slug)}` : '#/login');
              }}
              onNavigateRegister={(plan) =>
                navigate(plan ? `#/register?plan=${encodeURIComponent(plan)}` : '#/register')
              }
              onNavigateApp={() => navigate('#/dashboard')}
            />
          )}
          {route.type === 'register' && (
            <RegisterChurchPage
              initialPlan={route.plan}
              onNavigateLanding={() => navigate('#/landing')}
              onNavigateLogin={(slug) => {
                lockApp();
                navigate(slug ? `#/c/${encodeURIComponent(slug)}` : '#/login');
              }}
            />
          )}
          {route.type === 'login' && <LockScreen />}
        </div>
      );
    };

    window.location.hash = '#/register';

    render(
      <FullProviderWrapper>
        <TrialFlowHarness />
      </FullProviderWrapper>
    );

    fireEvent.change(screen.getByLabelText(/Church full name/i), {
      target: { value: 'Zion Blank Slate Chapel' },
    });
    fireEvent.change(screen.getByLabelText(/Administrator or treasurer email/i), {
      target: { value: 'admin@zionblankslate.org' },
    });
    fireEvent.change(screen.getByLabelText(/Offering streams starter preset/i), {
      target: { value: 'CUSTOM' },
    });
    fireEvent.change(screen.getByLabelText(/Admin password/i), {
      target: { value: 'ZionChapel2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: 'mismatch-password' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create church workspace/i }));
    });
    expect(screen.getByText(/Passwords do not match/i)).toBeDefined();

    // Fix confirmation password & submit
    fireEvent.change(screen.getByLabelText(/Confirm password/i), {
      target: { value: 'ZionChapel2026!' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Create church workspace/i }));
    });
    await waitFor(() => {
      expect(screen.getByText(/Your church workspace is ready/i)).toBeDefined();
    });

    // Navigate to branded /c/zion-blank-slate-chapel portal
    fireEvent.click(screen.getByRole('button', { name: /Sign in to your church workspace/i }));
    expect(screen.getByTestId('route-type').textContent).toBe('login');
    expect(screen.getByTestId('lock-state').textContent).toBe('LOCKED');

    // Should open directly to password Online Sign-In with prefilled admin email
    const emailInput = screen.getByLabelText(/Email address/i) as HTMLInputElement;
    expect(emailInput.value).toBe('admin@zionblankslate.org');

    fireEvent.change(screen.getByPlaceholderText(/Enter password/i), {
      target: { value: 'ZionChapel2026!' },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sign in online/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('lock-state').textContent).toBe('UNLOCKED');
    });
    expect(screen.getByTestId('route-type').textContent).toBe('tab');
    expect(screen.getByTestId('active-slug').textContent).toBe('zion-blank-slate-chapel');
    expect(screen.getByTestId('user-slug').textContent).toBe('zion-blank-slate-chapel');
    expect(screen.getByTestId('cat-count').textContent).toBe('0');
  });

  it('13. routes church admins and invited members to their own church workspace from generic #/login without exposing other churches', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    let tenantOps: ReturnType<typeof useTenant> | null = null;

    const LoginRedirectHarness: React.FC = () => {
      authOps = useAuth();
      tenantOps = useTenant();
      const { route } = useRouter();
      return (
        <div>
          <span data-testid="route-type">{route.type}</span>
          <span data-testid="lock-state">{authOps.isLocked ? 'LOCKED' : 'UNLOCKED'}</span>
          <span data-testid="active-slug">{tenantOps.activeChurch.slug}</span>
          <span data-testid="user-role">{authOps.currentUser.role}</span>
          <span data-testid="user-email">{authOps.currentUser.email}</span>
          {route.type === 'login' && <LockScreen />}
        </div>
      );
    };

    window.location.hash = '#/login';

    render(
      <FullProviderWrapper>
        <LoginRedirectHarness />
      </FullProviderWrapper>
    );

    // Register a new church + an invited team member for that church
    let createdChurch!: ReturnType<ReturnType<typeof useTenant>['provisionChurch']>;
    act(() => {
      createdChurch = tenantOps!.provisionChurch({
        name: 'Bethel Chapel Accra',
        shortName: 'Bethel Accra',
        slug: 'bethel-accra',
        subscriptionTier: 'single_assembly',
        preset: 'STANDARD',
        adminEmail: 'treasurer@bethelaccra.org',
        adminPassword: 'BethelSecure2026!',
      });
      authOps!.registerTeamMemberLogin({
        churchId: createdChurch.id,
        churchSlug: createdChurch.slug,
        churchName: createdChurch.name,
        fullName: 'Sister Abena Boateng',
        email: 'counter@bethelaccra.org',
        password: 'CounterPass2026!',
        role: 'Counter',
      });
      authOps!.lockApp();
    });

    // Generic login must not list any churches in a dropdown
    expect(screen.queryByLabelText(/Church Workspace/i)).toBeNull();
    expect(screen.queryByText(/Grace Assembly/i)).toBeNull();
    expect(screen.queryByText(/Bethel Chapel Accra/i)).toBeNull();

    // 1. Church admin signs in on generic #/login -> redirected straight to bethel-accra workspace
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'treasurer@bethelaccra.org' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Enter password/i), {
      target: { value: 'BethelSecure2026!' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sign in online/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('lock-state').textContent).toBe('UNLOCKED');
    });
    expect(screen.getByTestId('route-type').textContent).toBe('tab');
    expect(screen.getByTestId('active-slug').textContent).toBe('bethel-accra');
    expect(screen.getByTestId('user-email').textContent).toBe('treasurer@bethelaccra.org');

    // 2. Log out and sign in as an invited member -> redirected straight to bethel-accra with Counter role
    await act(async () => {
      await authOps!.logout();
    });
    await waitFor(() => {
      expect(screen.getByTestId('route-type').textContent).toBe('login');
    });

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'counter@bethelaccra.org' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Enter password/i), {
      target: { value: 'CounterPass2026!' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sign in online/i }));
    });

    await waitFor(() => {
      expect(screen.getByTestId('lock-state').textContent).toBe('UNLOCKED');
    });
    expect(screen.getByTestId('active-slug').textContent).toBe('bethel-accra');
    expect(screen.getByTestId('user-role').textContent).toBe('Counter');
    expect(screen.getByTestId('user-email').textContent).toBe('counter@bethelaccra.org');
  });
});
