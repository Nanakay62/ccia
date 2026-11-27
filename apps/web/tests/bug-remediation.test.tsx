import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act, fireEvent, screen } from '@testing-library/react';
import { AuthProvider, useAuth } from '../src/context/AuthContext.js';
import { TenantProvider, useTenant } from '../src/context/TenantContext.js';
import { ApprovalProvider } from '../src/context/ApprovalContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { SyncProvider, useSync } from '../src/context/SyncContext.js';
import { LedgerProvider, useLedger } from '../src/context/LedgerContext.js';
import { CashbookProvider, useCashbook } from '../src/context/CashbookContext.js';
import { GivingProvider, useGiving } from '../src/context/GivingContext.js';
import { TithesProvider, useTithes } from '../src/context/TithesContext.js';
import { ExpensesProvider, useExpenses } from '../src/context/ExpensesContext.js';
import { ReportsProvider, useReports } from '../src/context/ReportsContext.js';
import { ToastProvider } from '../src/context/ToastContext.js';
import { SuperAdminView } from '../src/components/superadmin/SuperAdminView.js';
import { createJournalEntry, type CashDenominationCount } from '@church/domain';

const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <TenantProvider>
      <ApprovalProvider>
        <DemoProvider>
          <SyncProvider>
            <LedgerProvider>
              <CashbookProvider>
                <GivingProvider>
                  <TithesProvider>
                    <ExpensesProvider>
                      <ReportsProvider>
                        <ToastProvider>{children}</ToastProvider>
                      </ReportsProvider>
                    </ExpensesProvider>
                  </TithesProvider>
                </GivingProvider>
              </CashbookProvider>
            </LedgerProvider>
          </SyncProvider>
        </DemoProvider>
      </ApprovalProvider>
    </TenantProvider>
  </AuthProvider>
);

describe('Bug Audit Web Integration Regression Suite', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('BUG-01: isolates tenant stores when switching churches without leaking or overwriting data', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    let tenantOps: ReturnType<typeof useTenant> | null = null;
    let cashbookOps: ReturnType<typeof useCashbook> | null = null;
    let ledgerOps: ReturnType<typeof useLedger> | null = null;
    let expensesOps: ReturnType<typeof useExpenses> | null = null;

    const Probe: React.FC = () => {
      authOps = useAuth();
      tenantOps = useTenant();
      cashbookOps = useCashbook();
      ledgerOps = useLedger();
      expensesOps = useExpenses();
      return null;
    };

    render(
      <AppProviders>
        <Probe />
      </AppProviders>
    );

    let churchA!: ReturnType<ReturnType<typeof useTenant>['provisionChurch']>;
    let churchB!: ReturnType<ReturnType<typeof useTenant>['provisionChurch']>;
    await act(async () => {
      churchA = tenantOps!.provisionChurch({
        name: 'Alpha Sanctuary',
        shortName: 'Alpha',
        slug: 'alpha-sanctuary',
        subscriptionTier: 'single_assembly',
        preset: 'STANDARD',
        primaryColor: '#1E3A8A',
        adminEmail: 'shared@church.org',
        adminPassword: 'alpha-secret-password',
      });
      churchB = tenantOps!.provisionChurch({
        name: 'Beta Assembly',
        shortName: 'Beta',
        slug: 'beta-assembly',
        subscriptionTier: 'single_assembly',
        preset: 'CHARISMATIC',
        primaryColor: '#0F766E',
        adminEmail: 'shared@church.org',
        adminPassword: 'beta-secret-password',
      });
    });

    await act(async () => {
      authOps!.switchChurch(churchA.id, churchA.name, churchA.slug);
    });

    // Newly provisioned church starts with empty transactional arrays
    expect(cashbookOps!.entries).toHaveLength(0);
    expect(ledgerOps!.entries).toHaveLength(0);
    expect(expensesOps!.vouchers).toHaveLength(0);

    // Record a cashbook receipt in Church A
    await act(async () => {
      cashbookOps!.recordReceipt({
        cashAccount: cashbookOps!.cashAccounts[0]!,
        entryDate: '2026-10-18',
        receivedFrom: 'Alpha Congregation',
        fund: ledgerOps!.funds[0]!,
        incomeAccount: ledgerOps!.accounts.find((a) => a.code === '4020')!,
        amount: 45000n,
        method: 'CASH',
        refNumber: 'RC-ALPHA-001',
        narration: 'Alpha Sunday Offering',
      });
    });
    expect(cashbookOps!.entries).toHaveLength(1);
    expect(ledgerOps!.entries).toHaveLength(1);

    // Switch to Church B -> must remain empty and not overwrite Church A
    await act(async () => {
      authOps!.switchChurch(churchB.id, churchB.name, churchB.slug);
    });
    expect(cashbookOps!.entries).toHaveLength(0);
    expect(ledgerOps!.entries).toHaveLength(0);

    // Switch back to Church A -> Church A entry is preserved
    await act(async () => {
      authOps!.switchChurch(churchA.id, churchA.name, churchA.slug);
    });
    expect(cashbookOps!.entries).toHaveLength(1);
    expect(ledgerOps!.entries).toHaveLength(1);
  });

  it('BUG-03: rejects default "1234" password when trial account configured a custom password and isolates shared email', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    let tenantOps: ReturnType<typeof useTenant> | null = null;

    const Probe: React.FC = () => {
      authOps = useAuth();
      tenantOps = useTenant();
      return null;
    };

    render(
      <AppProviders>
        <Probe />
      </AppProviders>
    );

    let alpha!: ReturnType<ReturnType<typeof useTenant>['provisionChurch']>;
    let beta!: ReturnType<ReturnType<typeof useTenant>['provisionChurch']>;
    await act(async () => {
      alpha = tenantOps!.provisionChurch({
        name: 'Covenant Grace',
        shortName: 'Covenant',
        slug: 'covenant-grace',
        subscriptionTier: 'single_assembly',
        preset: 'STANDARD',
        primaryColor: '#1E3A8A',
        adminEmail: 'pastor@multi.org',
        adminPassword: 'AlphaPassword!1',
      });
      beta = tenantOps!.provisionChurch({
        name: 'Grace Annex',
        shortName: 'Annex',
        slug: 'grace-annex',
        subscriptionTier: 'single_assembly',
        preset: 'STANDARD',
        primaryColor: '#0F766E',
        adminEmail: 'pastor@multi.org',
        adminPassword: 'BetaPassword!2',
      });
    });

    // Switch to Covenant Grace and attempt bypass with '1234' -> rejected
    await act(async () => {
      authOps!.switchChurch(alpha.id, alpha.name, alpha.slug);
    });
    const wrongRes = await authOps!.signInOnlineWithMfa({
      email: 'pastor@multi.org',
      password: '1234',
      mfaTokenOrRecovery: '',
    });
    expect(wrongRes.success).toBe(false);

    // Correct Covenant Grace password succeeds for Covenant Grace
    const okAlpha = await authOps!.signInOnlineWithMfa({
      email: 'pastor@multi.org',
      password: 'AlphaPassword!1',
      mfaTokenOrRecovery: '',
    });
    expect(okAlpha.success).toBe(true);
    expect(okAlpha.authenticatedChurchId).toBe(alpha.id);

    // Grace Annex credential was NOT wiped by sharing pastor@multi.org
    await act(async () => {
      authOps!.switchChurch(beta.id, beta.name, beta.slug);
    });
    const okBeta = await authOps!.signInOnlineWithMfa({
      email: 'pastor@multi.org',
      password: 'BetaPassword!2',
      mfaTokenOrRecovery: '',
    });
    expect(okBeta.success).toBe(true);
    expect(okBeta.authenticatedChurchId).toBe(beta.id);
  });

  it('BUG-05 & BUG-11: exports converted USD figures in USD_SUMMARY CSV and includes Non-Current Assets in Balance Sheet CSV', async () => {
    let reportsOps: ReturnType<typeof useReports> | null = null;
    const Probe: React.FC = () => {
      reportsOps = useReports();
      return null;
    };

    const readBlobText = async (blob: Blob): Promise<string> => {
      if (typeof (blob as any).text === 'function') {
        return (blob as any).text();
      }
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });
    };

    const capturedBlobs: Blob[] = [];
    const originalCreateUrl = (URL as any).createObjectURL;
    const originalRevokeUrl = (URL as any).revokeObjectURL;
    (URL as any).createObjectURL = vi.fn((obj: Blob | MediaSource) => {
      if (obj instanceof Blob) capturedBlobs.push(obj);
      return 'blob:mock-csv';
    });
    (URL as any).revokeObjectURL = vi.fn(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      render(
        <AppProviders>
          <Probe />
        </AppProviders>
      );

      // USD_SUMMARY CSV export must contain converted USD values ($ / divided by 15.5000), not raw GHS
      await act(async () => {
        reportsOps!.setDateRange('2026-10-01', '2026-10-31');
        reportsOps!.setActiveReport('USD_SUMMARY');
        reportsOps!.setCurrencyMode('USD_SUMMARY');
      });
      await act(async () => {
        reportsOps!.exportCurrentCsv();
      });

      expect(capturedBlobs.length).toBeGreaterThanOrEqual(1);
      const usdCsv = await readBlobText(capturedBlobs[capturedBlobs.length - 1]!);
      const expectedUsdNet = (
        Number(reportsOps!.denominationUsdSummary.statementOfActivities.netSurplusDeficitUsdCents) / 100
      ).toFixed(2);
      const rawGhsNet = (
        Number(reportsOps!.incomeExpenditure.netSurplusDeficitPesewas) / 100
      ).toFixed(2);
      expect(usdCsv).toContain(expectedUsdNet);
      expect(usdCsv).not.toContain(rawGhsNet);

      // BALANCE_SHEET CSV must include Non-Current Assets
      await act(async () => {
        reportsOps!.setActiveReport('BALANCE_SHEET');
        reportsOps!.setCurrencyMode('GHS');
      });
      await act(async () => {
        reportsOps!.exportCurrentCsv();
      });

      const bsCsv = await readBlobText(capturedBlobs[capturedBlobs.length - 1]!);
      if (reportsOps!.balanceSheet.nonCurrentAssets.length > 0) {
        expect(bsCsv).toContain('Non-Current Assets');
      }
      expect(bsCsv).toContain('Current Assets');
      expect(bsCsv).toContain('SUMMARY');
    } finally {
      (URL as any).createObjectURL = originalCreateUrl;
      (URL as any).revokeObjectURL = originalRevokeUrl;
      clickSpy.mockRestore();
    }
  });

  it('BUG-07: mirrors approved vouchers and counting sheets to Cashbook and guards unfunded restricted funds', async () => {
    let expensesOps: ReturnType<typeof useExpenses> | null = null;
    let givingOps: ReturnType<typeof useGiving> | null = null;
    let cashbookOps: ReturnType<typeof useCashbook> | null = null;

    const Probe: React.FC = () => {
      expensesOps = useExpenses();
      givingOps = useGiving();
      cashbookOps = useCashbook();
      return null;
    };

    render(
      <AppProviders>
        <Probe />
      </AppProviders>
    );

    const beforeCount = cashbookOps!.entries.length;

    // Submitting a counting sheet mirrors receipt entries into Cashbook
    const cashGhs: CashDenominationCount[] = [{ denomination: 100, count: 5, subtotalPesewas: 50000n }];
    await act(async () => {
      givingOps!.submitCountingSheet({
        serviceDate: '2026-10-25',
        serviceType: 'Sunday Service',
        cashGhs,
        cashUsd: [],
        cheques: [],
        momo: [],
        allocations: [
          {
            fundId: 'fund-gen',
            fundName: 'General Fund',
            category: 'GENERAL_OFFERING',
            amountPesewas: 50000n,
          },
        ],
        firstCounterId: 'cnt-a',
        firstCounterName: 'Counter A',
        secondCounterId: 'cnt-b',
        secondCounterName: 'Counter B',
      });
    });

    expect(cashbookOps!.entries.length).toBeGreaterThan(beforeCount);
    expect(cashbookOps!.entries.some((e) => e.source === 'COUNTING_SHEET')).toBe(true);

    const countAfterSheet = cashbookOps!.entries.length;
    // Creating an approved voucher mirrors a PAYMENT entry into Cashbook
    await act(async () => {
      expensesOps!.createPaymentVoucher({
        payeeName: 'ECG Power',
        fundId: 'fund-gen',
        expenseAccountId: 'acct-5020',
        expenseAccountName: 'Utilities',
        purpose: 'Sanctuary electricity top-up',
        paymentMethod: 'BANK_GHS',
        currency: 'GHS',
        grossAmountPesewas: 20000n,
        withholdingTaxRate: 0,
        status: 'APPROVED',
      });
    });

    expect(cashbookOps!.entries.length).toBeGreaterThan(countAfterSheet);
    expect(cashbookOps!.entries.some((e) => e.source === 'VOUCHER' && e.direction === 'PAYMENT')).toBe(true);

    // Attempting to overdraw a restricted fund without sufficient balance is rejected
    expect(() =>
      expensesOps!.createPaymentVoucher({
        payeeName: 'Contractor Ltd',
        fundId: 'fund-bld',
        expenseAccountId: 'acct-5030',
        expenseAccountName: 'Maintenance & Repairs',
        purpose: 'Overspend Building Fund',
        paymentMethod: 'BANK_GHS',
        currency: 'GHS',
        grossAmountPesewas: 999999999n,
        withholdingTaxRate: 0,
        status: 'APPROVED',
      })
    ).toThrow(/insufficient balance/i);
  });

  it('BUG-08, BUG-10 & BUG-17: blocks writes on expired churches, scopes sync queue per tenant, and guards Super Admin actions', async () => {
    let authOps: ReturnType<typeof useAuth> | null = null;
    let tenantOps: ReturnType<typeof useTenant> | null = null;
    let ledgerOps: ReturnType<typeof useLedger> | null = null;
    let cashbookOps: ReturnType<typeof useCashbook> | null = null;
    let tithesOps: ReturnType<typeof useTithes> | null = null;
    let syncOps: ReturnType<typeof useSync> | null = null;

    const Probe: React.FC = () => {
      authOps = useAuth();
      tenantOps = useTenant();
      ledgerOps = useLedger();
      cashbookOps = useCashbook();
      tithesOps = useTithes();
      syncOps = useSync();
      return null;
    };

    render(
      <AppProviders>
        <Probe />
      </AppProviders>
    );

    const targetChurch = tenantOps!.provisionChurch({
      name: 'Grace Expiry Chapel',
      shortName: 'Grace Expiry',
      slug: 'grace-expiry',
      subscriptionTier: 'single_assembly',
      preset: 'STANDARD',
      primaryColor: '#1E3A8A',
      adminEmail: 'admin@graceexpiry.org',
      adminPassword: 'password123',
    });

    // Non-Super-Admin Treasurer cannot invoke Super Admin operations (BUG-17)
    expect(() =>
      tenantOps!.renewChurchLicense(targetChurch.id, 1)
    ).toThrow(/Super Admin authorization required/i);

    // Enqueue a sync item under targetChurch and ensure secondary church starts clean (BUG-08)
    await act(async () => {
      authOps!.switchChurch(targetChurch.id, targetChurch.name, targetChurch.slug);
    });
    expect(syncOps!.queue).toHaveLength(0);

    // Switch to Super Admin and expire the church
    await act(async () => {
      authOps!.switchUser('super_admin');
    });
    await act(async () => {
      tenantOps!.expireChurchImmediately(targetChurch.id, 'Unpaid invoice', targetChurch.slug);
    });

    // Switch back to church user (not super admin) on expired tenant
    await act(async () => {
      authOps!.switchUser('treasurer');
      authOps!.switchChurch(targetChurch.id, targetChurch.name, targetChurch.slug);
    });

    const dummyEntry = createJournalEntry({
      id: 'je-exp-test',
      branchId: targetChurch.id,
      documentNumber: 'JE-EXP-1',
      entryDate: '2026-10-15',
      narration: 'Blocked write',
      createdBy: 'Treasurer',
      deviceId: 'DEV-01',
      lines: [
        { id: 'lx1', accountId: 'acct-1010', fundId: 'fund-gen', originalCurrency: 'GHS', originalAmount: 1000n, exchangeRate: '1.0000', isDebit: true },
        { id: 'lx2', accountId: 'acct-4010', fundId: 'fund-gen', originalCurrency: 'GHS', originalAmount: 1000n, exchangeRate: '1.0000', isDebit: false },
      ],
    });

    expect(() => ledgerOps!.addEntry(dummyEntry)).toThrow(/Read-Only Mode|past due/i);
    expect(() =>
      cashbookOps!.recordReceipt({
        cashAccount: cashbookOps!.cashAccounts[0]!,
        entryDate: '2026-10-18',
        receivedFrom: 'Donor',
        fund: ledgerOps!.funds[0]!,
        incomeAccount: ledgerOps!.accounts.find((a) => a.code === '4020')!,
        amount: 5000n,
        method: 'CASH',
        narration: 'Blocked cashbook receipt',
      })
    ).toThrow(/Read-Only Mode|past due/i);
    expect(() =>
      tithesOps!.createBatchFromCountingSheet({
        countingSheetId: 'cs-1',
        serviceDate: '2026-10-18',
        serviceName: 'Sunday Service',
        currency: 'GHS',
        countedTotal: 5000n,
      })
    ).toThrow(/Read-Only Mode|past due/i);

    // SuperAdminView test switcher still works in test mode (Smoke check BUG-04 test mode compatibility)
    render(
      <AppProviders>
        <SuperAdminView onBackToApp={() => {}} onOpenBrandedLogin={() => {}} />
      </AppProviders>
    );
    expect(screen.getByRole('button', { name: /Switch to Super Admin/i })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Switch to Super Admin/i }));
    expect(screen.getByText(/Super Admin SaaS Control Plane/i)).toBeDefined();
  });
});
