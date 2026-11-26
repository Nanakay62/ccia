import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { AuthProvider } from '../src/context/AuthContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { ToastProvider } from '../src/context/ToastContext.js';
import { SyncProvider } from '../src/context/SyncContext.js';
import { TenantProvider } from '../src/context/TenantContext.js';
import { LedgerProvider, INITIAL_ACCOUNTS, useLedger } from '../src/context/LedgerContext.js';
import { CashbookProvider } from '../src/context/CashbookContext.js';
import { SecurityEventsProvider } from '../src/context/SecurityEventsContext.js';
import { GivingProvider } from '../src/context/GivingContext.js';
import { ExpensesProvider } from '../src/context/ExpensesContext.js';
import { TithesProvider } from '../src/context/TithesContext.js';
import { FixedAssetsProvider } from '../src/context/FixedAssetsContext.js';
import { DoctorView } from '../src/components/doctor/DoctorView.js';
import { TrialBalanceView } from '../src/components/ledger/TrialBalanceView.js';
import { createJournalEntry, type JournalEntry } from '@church/domain';

const FullProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <DemoProvider>
      <ToastProvider>
        <SyncProvider>
          <TenantProvider>
            <LedgerProvider>
              <CashbookProvider>
                <SecurityEventsProvider>
                  <GivingProvider>
                    <ExpensesProvider>
                      <TithesProvider>
                        <FixedAssetsProvider>{children}</FixedAssetsProvider>
                      </TithesProvider>
                    </ExpensesProvider>
                  </GivingProvider>
                </SecurityEventsProvider>
              </CashbookProvider>
            </LedgerProvider>
          </TenantProvider>
        </SyncProvider>
      </ToastProvider>
    </DemoProvider>
  </AuthProvider>
);

const CrossFundHarness: React.FC = () => {
  const { addEntry } = useLedger();

  const postCrossFundEntry = () => {
    // Raw cross-fund entry (e.g., from legacy import or corrupted sync without interfund clearing)
    const entry: JournalEntry = {
      id: 'je-cross-fund-16k',
      branchId: '00000000-0000-0000-0000-000000000001',
      documentNumber: 'JE-CF-16000',
      entryDate: '2026-10-21',
      entryType: 'STANDARD',
      narration: 'Cross-fund transfer posted without interfund clearing',
      lineCount: 2,
      totalDebitGhs: 1600000n,
      totalCreditGhs: 1600000n,
      isReversal: false,
      createdBy: 'Treasurer',
      deviceId: 'DEV-TEST',
      createdAt: '2026-10-21T10:00:00Z',
      lines: [
        {
          id: 'cf-l1',
          journalEntryId: 'je-cross-fund-16k',
          accountId: 'acct-1030',
          fundId: 'fund-gen',
          lineNumber: 1,
          originalCurrency: 'GHS',
          originalAmount: 1600000n,
          exchangeRate: '1.0000',
          debitAmountGhs: 1600000n,
          creditAmountGhs: 0n,
          roundingDifferencePesewas: 0n,
          description: 'Debit Bank in General Fund',
        },
        {
          id: 'cf-l2',
          journalEntryId: 'je-cross-fund-16k',
          accountId: 'acct-4040',
          fundId: 'fund-bld',
          lineNumber: 2,
          originalCurrency: 'GHS',
          originalAmount: 1600000n,
          exchangeRate: '1.0000',
          debitAmountGhs: 0n,
          creditAmountGhs: 1600000n,
          roundingDifferencePesewas: 0n,
          description: 'Credit Pledge Income in Building Fund',
        },
      ],
    };
    addEntry(entry);
  };

  return (
    <div>
      <button type="button" onClick={postCrossFundEntry}>
        Post Cross Fund 16k
      </button>
      <DoctorView />
    </div>
  );
};

const DoublePostHarness: React.FC = () => {
  const { addEntry } = useLedger();

  const postDuplicateVouchers = () => {
    for (let i = 1; i <= 2; i++) {
      addEntry(
        createJournalEntry({
          id: `je-dup-pv-${i}`,
          branchId: '00000000-0000-0000-0000-000000000001',
          documentNumber: 'PV-2026-9999',
          entryDate: '2026-10-22',
          narration: `Duplicate voucher disbursement #${i}`,
          createdBy: 'Treasurer',
          deviceId: 'DEV-TEST',
          lines: [
            {
              id: `dp-l1-${i}`,
              accountId: 'acct-5020',
              fundId: 'fund-gen',
              originalCurrency: 'GHS',
              originalAmount: 50000n,
              exchangeRate: '1.0000',
              isDebit: true,
              description: 'Utilities',
            },
            {
              id: `dp-l2-${i}`,
              accountId: 'acct-1030',
              fundId: 'fund-gen',
              originalCurrency: 'GHS',
              originalAmount: 50000n,
              exchangeRate: '1.0000',
              isDebit: false,
              description: 'Bank',
            },
          ],
        })
      );
    }
  };

  return (
    <div>
      <button type="button" onClick={postDuplicateVouchers}>
        Post Duplicate Voucher
      </button>
      <DoctorView />
    </div>
  );
};

const UnmappedAccountTrialBalanceHarness: React.FC = () => {
  const { addEntry } = useLedger();

  const postPettyCashAndUnmapped = () => {
    addEntry(
      createJournalEntry({
        id: 'je-petty-imprest',
        branchId: '00000000-0000-0000-0000-000000000001',
        documentNumber: 'JE-PC-1060',
        entryDate: '2026-10-23',
        narration: 'Petty cash imprest top-up',
        createdBy: 'Treasurer',
        deviceId: 'DEV-TEST',
        lines: [
          {
            id: 'pc-l1',
            accountId: 'acct-1060',
            fundId: 'fund-gen',
            originalCurrency: 'GHS',
            originalAmount: 100000n,
            exchangeRate: '1.0000',
            isDebit: true,
            description: 'Petty Cash Imprest',
          },
          {
            id: 'pc-l2',
            accountId: 'acct-1030',
            fundId: 'fund-gen',
            originalCurrency: 'GHS',
            originalAmount: 100000n,
            exchangeRate: '1.0000',
            isDebit: false,
            description: 'Bank GHS',
          },
        ],
      })
    );
  };

  return (
    <div>
      <button type="button" onClick={postPettyCashAndUnmapped}>
        Post Petty Cash Entry
      </button>
      <TrialBalanceView />
    </div>
  );
};

describe('Integrity Diagnostics & Trial Balance Fixes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('includes acct-1060 Petty Cash (Imprest) in INITIAL_ACCOUNTS and keeps Trial Balance balanced', () => {
    expect(INITIAL_ACCOUNTS.some((a) => a.id === 'acct-1060' && a.code === '1060')).toBe(true);

    render(
      <FullProviders>
        <UnmappedAccountTrialBalanceHarness />
      </FullProviders>
    );

    fireEvent.click(screen.getByRole('button', { name: /Post Petty Cash Entry/i }));

    expect(screen.getByText(/Petty Cash \(Imprest\)/i)).toBeDefined();
    expect(screen.getByText(/Balanced\./i)).toBeDefined();
  });

  it('detects per-fund GHS 16,000.00 imbalance, fails Check #9, and formats Open entry drawer accurately', async () => {
    render(
      <FullProviders>
        <CrossFundHarness />
      </FullProviders>
    );

    // Initially clean and no hardcoded Kofi Mensah run history row
    expect(screen.getByText(/All 17 checks passed/i)).toBeDefined();
    expect(screen.queryByText(/Kofi Mensah \(Treasurer\)/i)).toBeNull();

    // Post a balanced cross-fund entry (GHS 16,000.00)
    fireEvent.click(screen.getByRole('button', { name: /Post Cross Fund 16k/i }));

    // Must detect fund-level imbalance rather than showing "All 17 checks passed" or "Out of balance by GHS 0.00"
    expect(screen.queryByText(/All 17 checks passed/i)).toBeNull();
    expect(screen.getByText(/Fund accounting out of balance by GHS 16,000\.00/i)).toBeDefined();
    expect(screen.getByText(/Fund Out of Balance: General Fund/i)).toBeDefined();
    expect(screen.getByText(/Fund Out of Balance: Building Fund/i)).toBeDefined();

    // Expand Checks performed and verify Check #9 shows Failed
    fireEvent.click(screen.getByRole('button', { name: /Checks performed/i }));
    const fundCheckRow = screen.getByText(/Fund accounting strictly balances/i).closest('tr');
    expect(fundCheckRow?.textContent).toContain('Failed');

    // Open entry drawer and verify amount is formatted as 16,000.00 (not 160.00)
    const openEntryBtns = screen.getAllByRole('button', { name: /Open entry/i });
    fireEvent.click(openEntryBtns[0]!);
    expect(screen.getAllByText(/16,000\.00/).length).toBeGreaterThan(0);

    // Click Run again and verify run history records the fresh discrepancy count
    const runAgainBtn = screen.getAllByRole('button', { name: /Run again/i })[0]!;
    fireEvent.click(runAgainBtn);

    await waitFor(() => {
      expect(screen.getByText(/Discrepancy detected/i)).toBeDefined();
    });
  });

  it('actively runs sub-ledger Check #14 in live mode and flags double-posted payment vouchers', () => {
    render(
      <FullProviders>
        <DoublePostHarness />
      </FullProviders>
    );

    fireEvent.click(screen.getByRole('button', { name: /Post Duplicate Voucher/i }));

    expect(screen.getByText(/Double-Posted Payment Voucher: PV-2026-9999/i)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /Checks performed/i }));
    const doublePostRow = screen
      .getByText(/No double posting of counting sheets or vouchers/i)
      .closest('tr');
    expect(doublePostRow?.textContent).toContain('Failed');
  });
});
