/** @vitest-environment jsdom */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider } from '../src/context/AuthContext.js';
import { DemoProvider } from '../src/context/DemoContext.js';
import { LedgerProvider } from '../src/context/LedgerContext.js';
import { SyncProvider } from '../src/context/SyncContext.js';
import { GivingProvider } from '../src/context/GivingContext.js';
import { ExpensesProvider } from '../src/context/ExpensesContext.js';
import { ReportsProvider, useReports } from '../src/context/ReportsContext.js';
import { ReportsView } from '../src/components/reports/ReportsView.js';
import { DashboardOverview } from '../src/components/dashboard/DashboardOverview.js';
import { createJournalEntry } from '@church/domain';

import { ToastProvider } from '../src/context/ToastContext.js';

// Mock window.URL.createObjectURL and HTMLAnchorElement.prototype.click
beforeEach(() => {
  window.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  window.URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

const TestAppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>
    <DemoProvider>
      <SyncProvider>
        <LedgerProvider>
          <GivingProvider>
            <ExpensesProvider>
              <ReportsProvider>
                <ToastProvider>{children}</ToastProvider>
              </ReportsProvider>
            </ExpensesProvider>
          </GivingProvider>
        </LedgerProvider>
      </SyncProvider>
    </DemoProvider>
  </AuthProvider>
);

describe('Phase 6: Financial Reports & Statements UI', () => {
  it('renders ReportsView and displays Statement of Income and Expenditure', () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    expect(screen.getByText('Reports')).toBeDefined();
    expect(screen.getByText('Statement of Income and Expenditure')).toBeDefined();
    expect(screen.getByText('Calvary Crystal Church')).toBeDefined();
    expect(screen.getByText('Total income')).toBeDefined();
    expect(screen.getByText('Total expenditure')).toBeDefined();
    expect(screen.getByText(/Net operating surplus/i)).toBeDefined();
  });

  it('navigates to Balance Sheet and shows Assets and Fund Balances', () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    const balSheetTab = screen.getByRole('button', { name: /Balance Sheet/i });
    fireEvent.click(balSheetTab);

    expect(screen.getByText(/Statement of Financial Position \(Balance Sheet\)/i)).toBeDefined();
    expect(screen.getByText('Total Assets')).toBeDefined();
    expect(screen.getAllByText(/Total Liabilities & Fund Balances/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Current & Fixed Assets/i)).toBeDefined();
  });

  it('navigates to Fund Balances and verifies Restricted vs Unrestricted breakdown', () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    const fundBalTab = screen.getByRole('button', { name: /Fund Balances/i });
    fireEvent.click(fundBalTab);

    expect(screen.getByText(/Fund Balance Report \(Restricted vs\. Unrestricted\)/i)).toBeDefined();
    expect(screen.getAllByText(/General Fund/i)[0]).toBeDefined();
    expect(screen.getAllByText(/Building Fund/i)[0]).toBeDefined();
  });

  it('navigates to Budget vs Actual and displays variance comparisons', () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    const budgetTab = screen.getByRole('button', { name: /Budget vs\. Actual/i });
    fireEvent.click(budgetTab);

    expect(screen.getByText(/Departmental Budget vs\. Actual Expenditure/i)).toBeDefined();
    expect(screen.getByText('Annual Budget')).toBeDefined();
    expect(screen.getByText('Actual To Date')).toBeDefined();
    expect(screen.getAllByText(/FAVOURABLE/i).length).toBeGreaterThanOrEqual(1);
  });

  it('toggles currency to USD Summary and renders denominational disclosure footnote', () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    const usdToggle = screen.getByRole('button', { name: 'USD Summary' });
    fireEvent.click(usdToggle);

    expect(screen.getByText(/USD Reporting View:/i)).toBeDefined();
    expect(screen.getByText(/Month-End Closing Rate/i)).toBeDefined();

    // Switch to USD Summary tab
    const usdReportTab = screen.getByRole('button', { name: /USD Summary Report/i });
    fireEvent.click(usdReportTab);

    expect(screen.getByText(/Denominational Financial Summary \(USD Translation\)/i)).toBeDefined();
    expect(screen.getByText(/USD Total Revenue/i)).toBeDefined();
    expect(screen.getByText(/denominational reporting purposes only/i)).toBeDefined();
  });

  it('triggers offline export buttons (PDF, Excel, CSV) without errors', async () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    // Open unified export dropdown menu
    const exportMenuBtn = screen.getByRole('button', { name: /Export/i });
    fireEvent.click(exportMenuBtn);

    const pdfBtn = screen.getByRole('button', { name: /Export PDF/i });
    const excelBtn = screen.getByRole('button', { name: /Export Excel/i });
    const csvBtn = screen.getByRole('button', { name: /CSV/i });

    // Click CSV
    fireEvent.click(csvBtn);
    expect(window.URL.createObjectURL).toHaveBeenCalled();

    // Click Excel
    fireEvent.click(excelBtn);

    // Click PDF
    fireEvent.click(pdfBtn);

    await waitFor(() => {
      expect(window.URL.createObjectURL).toHaveBeenCalled();
    });
  });

  it('handles separation of duties sign-off workflow (DRAFT -> CERTIFIED -> APPROVED)', () => {
    render(
      <TestAppProviders>
        <ReportsView />
      </TestAppProviders>
    );

    // Initial state is DRAFT
    expect(screen.getByText(/DRAFT, not yet certified/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Certify statement/i })).toBeDefined();

    // Certify as Treasurer
    fireEvent.click(screen.getByRole('button', { name: /Certify statement/i }));
    expect(screen.getByText(/CERTIFIED by Kofi Mensah \(Treasurer\)/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Approve statement/i })).toBeDefined();

    // Approve as Senior Pastor
    fireEvent.click(screen.getByRole('button', { name: /Approve statement/i }));
    expect(screen.getByText(/APPROVED by Rev\. Emmanuel Addo \(Senior Pastor/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /View in Issued reports/i })).toBeDefined();
  });
});

describe('Phase 6: Executive Dashboard Component', () => {
  it('renders DashboardOverview with KPIs, Fund Allocation Bar, and quick action buttons', () => {
    const handleNavigate = vi.fn();
    render(
      <TestAppProviders>
        <DashboardOverview onNavigate={handleNavigate} />
      </TestAppProviders>
    );

    expect(screen.getByText('Financial Administration Dashboard')).toBeDefined();
    expect(screen.getByText('Total Giving & Income')).toBeDefined();
    expect(screen.getByText('Liquid Cash & Bank')).toBeDefined();
    expect(screen.getByText('Fund Integrity & Restricted Capital Protection')).toBeDefined();

    const countingBtn = screen.getByRole('heading', { name: 'Counting Sheet' });
    fireEvent.click(countingBtn);
    expect(handleNavigate).toHaveBeenCalledWith('counting');
  });

  it('defaults ReportsContext to current calendar month so DashboardOverview surfaces current-month entries immediately on mount', () => {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const lastDay = String(new Date(Date.UTC(y, now.getUTCMonth() + 1, 0)).getUTCDate()).padStart(2, '0');
    const expectedStart = `${y}-${m}-01`;
    const expectedEnd = `${y}-${m}-${lastDay}`;
    const entryDate = `${y}-${m}-10`;

    localStorage.setItem(
      'church_live_entries',
      JSON.stringify([
        {
          ...createJournalEntry({
            id: 'je-curr-month-income',
            branchId: '00000000-0000-0000-0000-000000000001',
            documentNumber: 'CS-CURR-01',
            entryDate,
            narration: 'Current month test offering',
            createdBy: 'Treasurer',
            deviceId: 'DEV-01',
            lines: [
              { id: 'l1', accountId: 'acct-1010', fundId: 'fund-gen', originalCurrency: 'GHS', originalAmount: 123400n, exchangeRate: '1.0000', isDebit: true },
              { id: 'l2', accountId: 'acct-4010', fundId: 'fund-gen', originalCurrency: 'GHS', originalAmount: 123400n, exchangeRate: '1.0000', isDebit: false },
            ],
          }),
          totalDebitGhs: '123400n',
          totalCreditGhs: '123400n',
          lines: [
            { id: 'l1', journalEntryId: 'je-curr-month-income', accountId: 'acct-1010', fundId: 'fund-gen', lineNumber: 1, originalCurrency: 'GHS', originalAmount: '123400n', exchangeRate: '1.0000', debitAmountGhs: '123400n', creditAmountGhs: '0n', roundingDifferencePesewas: '0n', description: 'Cash' },
            { id: 'l2', journalEntryId: 'je-curr-month-income', accountId: 'acct-4010', fundId: 'fund-gen', lineNumber: 2, originalCurrency: 'GHS', originalAmount: '123400n', exchangeRate: '1.0000', debitAmountGhs: '0n', creditAmountGhs: '123400n', roundingDifferencePesewas: '0n', description: 'Tithes' },
          ],
        },
      ])
    );

    let capturedStart = '';
    let capturedEnd = '';
    const Probe: React.FC = () => {
      const r = useReports();
      capturedStart = r.periodStart;
      capturedEnd = r.periodEnd;
      return <DashboardOverview onNavigate={() => {}} />;
    };

    render(
      <TestAppProviders>
        <Probe />
      </TestAppProviders>
    );

    expect(capturedStart).toBe(expectedStart);
    expect(capturedEnd).toBe(expectedEnd);
    expect(screen.getAllByText(/1,234\.00/).length).toBeGreaterThanOrEqual(1);
    localStorage.clear();
  });
});
