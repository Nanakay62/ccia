/**
 * ReportsContext.
 * Coordinates real-time offline generation and export (PDF, Excel, CSV)
 * of all 11 financial statements and reporting views.
 */

import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import type {
  IncomeExpenditureReport,
  BalanceSheetReport,
  FundBalanceReport,
  BudgetVsActualReport,
  CashFlowReport,
  GivingSummaryReport,
  PledgeStatusReport,
  BankReconciliationReport,
  AuditLogReport,
  DenominationUsdSummaryReport,
  TrialBalanceReport,
  AuditLogEntry,
} from '@church/domain';
import {
  generateIncomeExpenditureStatement,
  generateBalanceSheet,
  generateFundBalanceReport,
  generateCashFlowSummary,
  generateBudgetVsActualReport,
  generateGivingSummaryReport,
  generatePledgeStatusReport,
  generateBankReconciliationReport,
  generateAuditLogReport,
  generateDenominationUsdSummaryReport,
} from '@church/domain';
import { useLedger } from './LedgerContext.js';
import { useGiving } from './GivingContext.js';
import { useAuth } from './AuthContext.js';
import { useTenant } from './TenantContext.js';
import { useSync } from './SyncContext.js';
import { isDefaultTenant } from '../utils/database.js';
import { defaultChurchSettings } from '../config/churchSettings.js';
import { exportReportToPdf } from '../utils/exports/pdf.js';
import { exportReportToExcel } from '../utils/exports/excel.js';
import { exportReportToWord } from '../utils/exports/word.js';
import { generateCsv, downloadCsv } from '../utils/exports/csv.js';

export type ReportType =
  | 'INCOME_EXPENDITURE'
  | 'BALANCE_SHEET'
  | 'FUND_BALANCE'
  | 'BUDGET_VS_ACTUAL'
  | 'CASH_FLOW'
  | 'GIVING_SUMMARY'
  | 'PLEDGE_STATUS'
  | 'TRIAL_BALANCE'
  | 'BANK_RECONCILIATION'
  | 'AUDIT_LOG'
  | 'SOD_EXCEPTIONS'
  | 'USD_SUMMARY'
  | 'ISSUED_REPORTS';

export interface ReportSignoff {
  name: string;
  role: string;
  date: string;
  timestamp: string;
}

export interface IssuedReportSnapshot {
  id: string;
  reportType: ReportType;
  title: string;
  periodText: string;
  documentNumber: string;
  currency: 'GHS' | 'USD';
  preparedBy: ReportSignoff;
  certifiedBy: ReportSignoff;
  approvedBy: ReportSignoff;
  issuedAt: string;
  totalIncomeGhs?: string;
  totalExpenseGhs?: string;
  netSurplusGhs?: string;
}

export interface ReportsContextValue {
  readonly activeReport: ReportType;
  readonly setActiveReport: (report: ReportType) => void;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly asOfDate: string;
  readonly setDateRange: (start: string, end: string) => void;
  readonly currencyMode: 'GHS' | 'USD_SUMMARY';
  readonly setCurrencyMode: (mode: 'GHS' | 'USD_SUMMARY') => void;
  readonly usdExchangeRate: string;
  readonly setUsdExchangeRate: (rate: string) => void;
  readonly usdRateBasis: 'CLOSING_RATE' | 'PERIOD_AVERAGE';
  readonly setUsdRateBasis: (basis: 'CLOSING_RATE' | 'PERIOD_AVERAGE') => void;
  readonly selectedFundId: string;
  readonly setSelectedFundId: (id: string) => void;

  // Report status and sign-off workflow (Section 4.3)
  readonly reportStatus: 'DRAFT' | 'CERTIFIED' | 'APPROVED';
  readonly preparedBy: ReportSignoff;
  readonly certifiedBy: ReportSignoff | null;
  readonly approvedBy: ReportSignoff | null;
  readonly issuedReports: readonly IssuedReportSnapshot[];
  readonly certifyReport: () => void;
  readonly approveReport: () => void;
  readonly logReportAudit: (action: string, details?: string) => void;

  // 11 Financial & Operational Reports
  readonly incomeExpenditure: IncomeExpenditureReport;
  readonly balanceSheet: BalanceSheetReport;
  readonly fundBalance: FundBalanceReport;
  readonly budgetVsActual: BudgetVsActualReport;
  readonly cashFlow: CashFlowReport;
  readonly givingSummary: GivingSummaryReport;
  readonly pledgeStatus: PledgeStatusReport;
  readonly trialBalance: TrialBalanceReport;
  readonly bankReconciliation: BankReconciliationReport;
  readonly auditLogReport: AuditLogReport;
  readonly denominationUsdSummary: DenominationUsdSummaryReport;

  // Export handlers
  readonly exportCurrentPdf: () => Promise<void>;
  readonly exportCurrentExcel: () => Promise<void>;
  readonly exportCurrentWord: () => void;
  readonly exportCurrentCsv: () => void;
}

const ReportsContext = createContext<ReportsContextValue | null>(null);

function getCurrentMonthBounds(anchor: Date = new Date()): { start: string; end: string } {
  const y = anchor.getUTCFullYear();
  const m = anchor.getUTCMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return {
    start: `${y}-${pad(m + 1)}-01`,
    end: `${y}-${pad(m + 1)}-${pad(lastDay)}`,
  };
}

export const ReportsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { accounts, funds, entries, trialBalance } = useLedger();
  const { members, pledges, givingRecords, countingSheets } = useGiving();
  const { currentUser } = useAuth();
  const { activeChurch, activeChurchId } = useTenant();
  const { enqueueItem } = useSync();
  const tenantChurchName = activeChurch.name;
  const tenantBranchName = activeChurch.shortName;
  const tenantTaxRegNumber = isDefaultTenant(activeChurchId) ? defaultChurchSettings.taxRegNumber : '';

  const [initialMonth] = useState(() => getCurrentMonthBounds());
  const [activeReport, setActiveReport] = useState<ReportType>('INCOME_EXPENDITURE');
  const [periodStart, setPeriodStart] = useState(initialMonth.start);
  const [periodEnd, setPeriodEnd] = useState(initialMonth.end);
  const [selectedFundId, setSelectedFundId] = useState('ALL');
  const [currencyMode, setCurrencyMode] = useState<'GHS' | 'USD_SUMMARY'>('GHS');
  const [usdExchangeRate, setUsdExchangeRate] = useState('15.5000');
  const [usdRateBasis, setUsdRateBasis] = useState<'CLOSING_RATE' | 'PERIOD_AVERAGE'>('CLOSING_RATE');

  // Status & sign-off workflow (Section 4.3)
  const [reportStatus, setReportStatus] = useState<'DRAFT' | 'CERTIFIED' | 'APPROVED'>('DRAFT');
  const [preparedBy] = useState<ReportSignoff>({
    name: 'Akosua Osei',
    role: 'Finance Secretary',
    date: '02 Nov 2026',
    timestamp: '2026-11-02T10:00:00Z',
  });
  const [certifiedBy, setCertifiedBy] = useState<ReportSignoff | null>(null);
  const [approvedBy, setApprovedBy] = useState<ReportSignoff | null>(null);

  const [issuedReports, setIssuedReports] = useState<IssuedReportSnapshot[]>([
    {
      id: 'iss-rep-2026-q3',
      reportType: 'INCOME_EXPENDITURE',
      title: 'Statement of Income and Expenditure',
      periodText: '01 Jul 2026 to 30 Sep 2026',
      documentNumber: 'REP-INC-20260930',
      currency: 'GHS',
      preparedBy: {
        name: 'Akosua Osei',
        role: 'Finance Secretary',
        date: '05 Oct 2026',
        timestamp: '2026-10-05T09:00:00Z',
      },
      certifiedBy: {
        name: 'Kofi Mensah',
        role: 'Treasurer',
        date: '06 Oct 2026',
        timestamp: '2026-10-06T14:00:00Z',
      },
      approvedBy: {
        name: 'Rev. Emmanuel Addo',
        role: 'Senior Pastor / Elder',
        date: '08 Oct 2026',
        timestamp: '2026-10-08T16:30:00Z',
      },
      issuedAt: '08 Oct 2026',
      totalIncomeGhs: '42,300.00',
      totalExpenseGhs: '18,450.00',
      netSurplusGhs: '23,850.00',
    },
  ]);

  const asOfDate = periodEnd;

  const setDateRange = useCallback((start: string, end: string) => {
    setPeriodStart(start);
    setPeriodEnd(end);
    // Reset status to draft on new period
    setReportStatus('DRAFT');
    setCertifiedBy(null);
    setApprovedBy(null);
  }, []);

  const activeFundFilter = selectedFundId === 'ALL' ? undefined : selectedFundId;

  // Filter entries if a specific fund is selected (or ALL)
  const filteredEntries = useMemo(() => {
    if (selectedFundId === 'ALL') return entries;
    return entries.filter((e) => e.lines.some((l) => l.fundId === selectedFundId));
  }, [entries, selectedFundId]);

  // 1. Income & Expenditure
  const incomeExpenditure = useMemo(() => {
    return generateIncomeExpenditureStatement({
      churchName: tenantChurchName,
      branchName: tenantBranchName,
      periodStart,
      periodEnd,
      entries: filteredEntries,
      accounts,
      funds,
      fundId: activeFundFilter,
    });
  }, [tenantChurchName, tenantBranchName, periodStart, periodEnd, filteredEntries, accounts, funds, activeFundFilter]);

  // 2. Balance Sheet
  const balanceSheet = useMemo(() => {
    return generateBalanceSheet({
      churchName: tenantChurchName,
      branchName: tenantBranchName,
      asOfDate,
      entries: filteredEntries,
      accounts,
      funds,
      fundId: activeFundFilter,
    });
  }, [tenantChurchName, tenantBranchName, asOfDate, filteredEntries, accounts, funds, activeFundFilter]);

  // 3. Fund Balance Report
  const fundBalance = useMemo(() => {
    return generateFundBalanceReport({
      asOfDate,
      entries,
      accounts,
      funds,
    });
  }, [asOfDate, entries, accounts, funds]);

  // 4. Budget vs Actual Report
  const budgetVsActual = useMemo(() => {
    const defaultBudgets = [
      { accountCode: '4010', accountName: 'Tithes', category: 'INCOME' as const, annualBudgetPesewas: 15000000n },
      { accountCode: '4020', accountName: 'General Offerings', category: 'INCOME' as const, annualBudgetPesewas: 6000000n },
      { accountCode: '4030', accountName: 'Special Offerings', category: 'INCOME' as const, annualBudgetPesewas: 2500000n },
      { accountCode: '4040', accountName: 'Building Pledges', category: 'INCOME' as const, annualBudgetPesewas: 10000000n },
      { accountCode: '5010', accountName: 'Salaries and Allowances', category: 'EXPENSE' as const, annualBudgetPesewas: 7500000n },
      { accountCode: '5020', accountName: 'Utilities', category: 'EXPENSE' as const, annualBudgetPesewas: 1800000n },
      { accountCode: '5030', accountName: 'Maintenance & Repairs', category: 'EXPENSE' as const, annualBudgetPesewas: 1200000n },
      { accountCode: '5040', accountName: 'Outreach and Missions', category: 'EXPENSE' as const, annualBudgetPesewas: 2400000n },
      { accountCode: '5050', accountName: 'Welfare Support', category: 'EXPENSE' as const, annualBudgetPesewas: 1500000n },
    ];
    return generateBudgetVsActualReport({
      periodStart,
      periodEnd,
      budgets: defaultBudgets,
      entries,
      accounts,
    });
  }, [periodStart, periodEnd, entries, accounts]);

  // 5. Cash Flow Summary
  const cashFlow = useMemo(() => {
    return generateCashFlowSummary({
      periodStart,
      periodEnd,
      entries: filteredEntries,
      accounts,
      funds,
      fundId: activeFundFilter,
    });
  }, [periodStart, periodEnd, filteredEntries, accounts, funds, activeFundFilter]);

  // 6. Giving Summary
  const givingSummary = useMemo(() => {
    return generateGivingSummaryReport({
      periodStart,
      periodEnd,
      countingSheets,
      givingRecords,
      funds,
    });
  }, [periodStart, periodEnd, countingSheets, givingRecords, funds]);

  // 7. Pledge Status Report
  const pledgeStatus = useMemo(() => {
    return generatePledgeStatusReport({
      asOfDate,
      pledges,
      members,
      role: currentUser.role,
    });
  }, [asOfDate, pledges, members, currentUser.role]);

  // 8. Bank Reconciliation Report
  const bankReconciliation = useMemo(() => {
    const bankAcct = accounts.find((a) => a.code === '1030') || accounts[0]!;
    return generateBankReconciliationReport({
      bankAccount: bankAcct,
      asOfDate,
      entries,
      bankStatementBalancePesewas: 6850000n, // GHS 68,500.00
      outstandingCheques: [
        { reference: 'CHQ-5041', payee: 'Volta River Authority', amountPesewas: 380000n },
      ],
      depositsInTransit: [
        { reference: 'DEP-8802', source: 'Sunday Service MoMo Batch Transfer', amountPesewas: 145000n },
      ],
    });
  }, [accounts, asOfDate, entries]);

  // 9. Audit Log Report
  const auditLogReport = useMemo(() => {
    const mockAuditEntries: AuditLogEntry[] = [
      {
        id: 'aud-001',
        branchId: currentUser.branchId,
        entityType: 'COUNTING_SHEET',
        entityId: 'CS-CNT-D01-000042',
        action: 'CREATE',
        performedBy: 'usr-002',
        performedAt: '2026-10-12T14:30:00Z',
        deviceId: 'DEV-FS-01',
        reason: 'Service giving dual-counted and signed',
      },
      {
        id: 'aud-002',
        branchId: currentUser.branchId,
        entityType: 'PAYMENT_VOUCHER',
        entityId: 'PV-FS-D01-000041',
        action: 'APPROVAL',
        performedBy: 'usr-001',
        performedAt: '2026-10-14T09:15:00Z',
        deviceId: 'DEV-TR-01',
        reason: 'Authorized sound cable voucher with 5% WHT deduction',
      },
      {
        id: 'aud-003',
        branchId: currentUser.branchId,
        entityType: 'JOURNAL_ENTRY',
        entityId: 'JE-REV-000012',
        action: 'REVERSAL',
        performedBy: 'usr-001',
        performedAt: '2026-10-15T11:00:00Z',
        deviceId: 'DEV-TR-01',
        reason: 'Reversal of misallocated utilities line',
      },
      {
        id: 'aud-004',
        branchId: currentUser.branchId,
        entityType: 'DOCTOR',
        entityId: 'DOC-RUN-008',
        action: 'INTEGRITY_RUN',
        performedBy: 'usr-001',
        performedAt: '2026-10-31T20:00:00Z',
        deviceId: 'DEV-TR-01',
        reason: 'Pre-closing 10-step trial balance health check: 10/10 clean',
      },
    ];

    return generateAuditLogReport({
      periodStart,
      periodEnd,
      auditLogs: mockAuditEntries,
    });
  }, [periodStart, periodEnd, currentUser.branchId]);

  // 10. Denomination USD Summary Report
  const denominationUsdSummary = useMemo(() => {
    return generateDenominationUsdSummaryReport({
      churchName: tenantChurchName,
      branchName: tenantBranchName,
      asOfDate,
      periodStart,
      periodEnd,
      exchangeRate: usdExchangeRate,
      rateBasis: usdRateBasis,
      incomeExpenditure,
      balanceSheet,
    });
  }, [tenantChurchName, tenantBranchName, asOfDate, periodStart, periodEnd, usdExchangeRate, usdRateBasis, incomeExpenditure, balanceSheet]);

  // Audit logging helper
  const logReportAudit = useCallback(
    (action: string, details?: string) => {
      enqueueItem({
        entityType: 'FINANCIAL_REPORT',
        entityId: activeReport,
        action: 'POST_JOURNAL_ENTRY',
        deviceId: 'dev-01',
        payload: {
          action,
          performedBy: currentUser.id,
          details: details || `Report action: ${action}`,
          timestamp: new Date().toISOString(),
        },
      });
    },
    [activeReport, currentUser.id, enqueueItem]
  );

  // Signing workflow handlers (Section 4.3)
  const certifyReport = useCallback(() => {
    const signoff: ReportSignoff = {
      name: 'Kofi Mensah',
      role: 'Treasurer',
      date: '02 Nov 2026',
      timestamp: new Date().toISOString(),
    };
    setCertifiedBy(signoff);
    setReportStatus('CERTIFIED');
    logReportAudit('REPORT_CERTIFIED', `${activeReport} statement certified by Kofi Mensah (Treasurer)`);
  }, [activeReport, logReportAudit]);

  const approveReport = useCallback(() => {
    const signoff: ReportSignoff = {
      name: 'Rev. Emmanuel Addo',
      role: 'Senior Pastor / Elder',
      date: '02 Nov 2026',
      timestamp: new Date().toISOString(),
    };
    setApprovedBy(signoff);
    setReportStatus('APPROVED');
    logReportAudit('REPORT_APPROVED', `${activeReport} statement approved by Rev. Emmanuel Addo (Senior Pastor / Elder)`);

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formatD = (str: string) => {
      const parts = str.split('-').map(Number);
      if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
        return `${String(parts[2]).padStart(2, '0')} ${months[parts[1] - 1]} ${parts[0]}`;
      }
      return str;
    };

    const newSnapshot: IssuedReportSnapshot = {
      id: `iss-rep-${Date.now()}`,
      reportType: activeReport,
      title: activeReport === 'INCOME_EXPENDITURE' ? 'Statement of Income and Expenditure' : activeReport.replace(/_/g, ' '),
      periodText: `${formatD(periodStart)} to ${formatD(periodEnd)}`,
      documentNumber: `REP-${activeReport.slice(0, 3)}-${periodEnd.replace(/-/g, '')}`,
      currency: currencyMode === 'USD_SUMMARY' ? 'USD' : 'GHS',
      preparedBy,
      certifiedBy: certifiedBy || {
        name: 'Kofi Mensah',
        role: 'Treasurer',
        date: '02 Nov 2026',
        timestamp: new Date().toISOString(),
      },
      approvedBy: signoff,
      issuedAt: '02 Nov 2026',
      totalIncomeGhs: (Number(incomeExpenditure.totalIncomePesewas) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      totalExpenseGhs: (Number(incomeExpenditure.totalExpensePesewas) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      netSurplusGhs: (Number(incomeExpenditure.netSurplusDeficitPesewas) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    };
    setIssuedReports((prev) => [newSnapshot, ...prev]);
  }, [activeReport, periodStart, periodEnd, currencyMode, preparedBy, certifiedBy, incomeExpenditure, logReportAudit]);

  // Shared multi-format export descriptor so PDF, Excel, Word, and CSV share exact same figures
  const buildCurrentReportExport = useCallback((): {
    filename: string;
    reportTitle: string;
    periodText: string;
    currency: 'GHS' | 'USD';
    columns: {
      header: string;
      key: string;
      pdfWidth: number;
      excelWidth: number;
      align?: 'left' | 'center' | 'right';
      isCurrency?: boolean;
    }[];
    numericRows: Record<string, string | number>[];
    summaryRows: { label: string; valueNum: number; valueFormatted: string }[];
    disclosureFootnote?: string;
  } => {
    const isUsd = activeReport === 'USD_SUMMARY' || currencyMode === 'USD_SUMMARY';
    const curr: 'GHS' | 'USD' = isUsd && (activeReport === 'INCOME_EXPENDITURE' || activeReport === 'USD_SUMMARY') ? 'USD' : 'GHS';
    const fmtCurr = (minor: bigint, currencyUnit: 'GHS' | 'USD' = curr) => {
      const n = Number(minor) / 100;
      return currencyUnit === 'USD' ? `$${n.toFixed(2)}` : `GHS ${n.toFixed(2)}`;
    };

    if (activeReport === 'INCOME_EXPENDITURE' || activeReport === 'USD_SUMMARY') {
      const numericRows = isUsd
        ? [
            ...denominationUsdSummary.statementOfActivities.mainIncomeLines.map((l) => ({
              category: 'Income',
              name: l.name,
              amount: Number(l.amountUsdCents) / 100,
            })),
            ...denominationUsdSummary.statementOfActivities.mainExpenseLines.map((l) => ({
              category: 'Expenditure',
              name: l.name,
              amount: Number(l.amountUsdCents) / 100,
            })),
          ]
        : [
            ...incomeExpenditure.incomes.map((i) => ({
              category: 'Income',
              name: `${i.accountCode} - ${i.accountName}`,
              amount: Number(i.amountPesewas) / 100,
            })),
            ...incomeExpenditure.expenses.map((e) => ({
              category: 'Expenditure',
              name: `${e.accountCode} - ${e.accountName}`,
              amount: Number(e.amountPesewas) / 100,
            })),
          ];

      const netMinor = isUsd
        ? denominationUsdSummary.statementOfActivities.netSurplusDeficitUsdCents
        : incomeExpenditure.netSurplusDeficitPesewas;

      return {
        filename: `${isUsd ? 'usd-summary' : 'income-expenditure'}-${periodStart}-${periodEnd}`,
        reportTitle: isUsd
          ? 'Statement of Activities (USD Summary Translation)'
          : 'Statement of Income and Expenditure',
        periodText: `${periodStart} to ${periodEnd}`,
        currency: isUsd ? 'USD' : 'GHS',
        columns: [
          { header: 'Category', key: 'category', pdfWidth: 100, excelWidth: 16 },
          { header: 'Account / Description', key: 'name', pdfWidth: 260, excelWidth: 35 },
          {
            header: isUsd ? 'Amount (USD)' : 'Amount (GHS)',
            key: 'amount',
            pdfWidth: 140,
            excelWidth: 18,
            align: 'right',
            isCurrency: true,
          },
        ],
        numericRows,
        summaryRows: [
          {
            label: 'Net Operating Surplus / (Deficit):',
            valueNum: Number(netMinor) / 100,
            valueFormatted: fmtCurr(netMinor, isUsd ? 'USD' : 'GHS'),
          },
        ],
        disclosureFootnote: isUsd ? denominationUsdSummary.mandatoryDisclosureFootnote : undefined,
      };
    }

    if (activeReport === 'BALANCE_SHEET') {
      const numericRows: Record<string, string | number>[] = [
        ...balanceSheet.currentAssets.map((a) => ({
          group: 'Current Assets',
          name: `${a.accountCode} - ${a.accountName}`,
          amount: Number(a.amountPesewas) / 100,
        })),
        ...balanceSheet.nonCurrentAssets.map((a) => ({
          group: 'Non-Current Assets',
          name: `${a.accountCode} - ${a.accountName}`,
          amount: Number(a.amountPesewas) / 100,
        })),
        ...balanceSheet.currentLiabilities.map((l) => ({
          group: 'Current Liabilities',
          name: `${l.accountCode} - ${l.accountName}`,
          amount: Number(l.amountPesewas) / 100,
        })),
        ...balanceSheet.nonCurrentLiabilities.map((l) => ({
          group: 'Non-Current Liabilities',
          name: `${l.accountCode} - ${l.accountName}`,
          amount: Number(l.amountPesewas) / 100,
        })),
        ...balanceSheet.fundBalances.map((f) => ({
          group: `Fund Balances (${f.fundType})`,
          name: f.fundName,
          amount: Number(f.balancePesewas) / 100,
        })),
      ];

      return {
        filename: `balance-sheet-${asOfDate}`,
        reportTitle: 'Statement of Financial Position (Balance Sheet)',
        periodText: `As of ${asOfDate}`,
        currency: 'GHS',
        columns: [
          { header: 'Classification', key: 'group', pdfWidth: 130, excelWidth: 24 },
          { header: 'Account / Fund Name', key: 'name', pdfWidth: 230, excelWidth: 35 },
          { header: 'Amount (GHS)', key: 'amount', pdfWidth: 140, excelWidth: 18, align: 'right', isCurrency: true },
        ],
        numericRows,
        summaryRows: [
          {
            label: 'Total Assets:',
            valueNum: Number(balanceSheet.totalAssetsPesewas) / 100,
            valueFormatted: fmtCurr(balanceSheet.totalAssetsPesewas, 'GHS'),
          },
          {
            label: 'Total Liabilities & Fund Balances:',
            valueNum: Number(balanceSheet.totalLiabilitiesAndFundsPesewas) / 100,
            valueFormatted: fmtCurr(balanceSheet.totalLiabilitiesAndFundsPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'TRIAL_BALANCE') {
      return {
        filename: `trial-balance-${asOfDate}`,
        reportTitle: 'Trial Balance of Accounts',
        periodText: `As of ${asOfDate}`,
        currency: 'GHS',
        columns: [
          { header: 'Code', key: 'code', pdfWidth: 65, excelWidth: 12 },
          { header: 'Account Name', key: 'name', pdfWidth: 225, excelWidth: 35 },
          { header: 'Type', key: 'type', pdfWidth: 80, excelWidth: 16 },
          { header: 'Debit (GHS)', key: 'debit', pdfWidth: 75, excelWidth: 18, align: 'right', isCurrency: true },
          { header: 'Credit (GHS)', key: 'credit', pdfWidth: 75, excelWidth: 18, align: 'right', isCurrency: true },
        ],
        numericRows: trialBalance.accounts.map((a) => ({
          code: a.accountCode,
          name: a.accountName,
          type: a.accountType,
          debit: Number(a.debitGhs) / 100,
          credit: Number(a.creditGhs) / 100,
        })),
        summaryRows: [
          {
            label: 'Total Debits:',
            valueNum: Number(trialBalance.totalDebitsGhs) / 100,
            valueFormatted: fmtCurr(trialBalance.totalDebitsGhs, 'GHS'),
          },
          {
            label: 'Total Credits:',
            valueNum: Number(trialBalance.totalCreditsGhs) / 100,
            valueFormatted: fmtCurr(trialBalance.totalCreditsGhs, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'FUND_BALANCE') {
      return {
        filename: `fund-balance-${asOfDate}`,
        reportTitle: 'Fund Balance Report (Restricted vs Unrestricted)',
        periodText: `As of ${asOfDate}`,
        currency: 'GHS',
        columns: [
          { header: 'Code', key: 'code', pdfWidth: 55, excelWidth: 10 },
          { header: 'Fund Name', key: 'name', pdfWidth: 145, excelWidth: 26 },
          { header: 'Type', key: 'type', pdfWidth: 75, excelWidth: 14 },
          { header: 'Receipts', key: 'receipts', pdfWidth: 75, excelWidth: 16, align: 'right', isCurrency: true },
          { header: 'Disbursed', key: 'disbursed', pdfWidth: 75, excelWidth: 16, align: 'right', isCurrency: true },
          { header: 'Closing Bal', key: 'closing', pdfWidth: 85, excelWidth: 18, align: 'right', isCurrency: true },
        ],
        numericRows: fundBalance.funds.map((f) => ({
          code: f.fundCode,
          name: f.fundName,
          type: f.fundType,
          receipts: Number(f.receiptsPesewas) / 100,
          disbursed: Number(f.disbursementsPesewas) / 100,
          closing: Number(f.closingBalancePesewas) / 100,
        })),
        summaryRows: [
          {
            label: 'Total Unrestricted Funds:',
            valueNum: Number(fundBalance.totalUnrestrictedPesewas) / 100,
            valueFormatted: fmtCurr(fundBalance.totalUnrestrictedPesewas, 'GHS'),
          },
          {
            label: 'Total Restricted Funds:',
            valueNum: Number(fundBalance.totalRestrictedPesewas) / 100,
            valueFormatted: fmtCurr(fundBalance.totalRestrictedPesewas, 'GHS'),
          },
          {
            label: 'Grand Total Fund Balances:',
            valueNum: Number(fundBalance.grandTotalPesewas) / 100,
            valueFormatted: fmtCurr(fundBalance.grandTotalPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'CASH_FLOW') {
      return {
        filename: `cash-flow-${periodStart}-${periodEnd}`,
        reportTitle: 'Statement of Cash Flows (Direct Method)',
        periodText: `${periodStart} to ${periodEnd}`,
        currency: 'GHS',
        columns: [
          { header: 'Activity', key: 'activity', pdfWidth: 120, excelWidth: 20 },
          { header: 'Description', key: 'name', pdfWidth: 240, excelWidth: 36 },
          { header: 'Amount (GHS)', key: 'amount', pdfWidth: 140, excelWidth: 18, align: 'right', isCurrency: true },
        ],
        numericRows: [
          ...cashFlow.operatingInflows.map((l) => ({
            activity: 'Operating Inflow',
            name: `${l.accountCode} - ${l.accountName}`,
            amount: Number(l.amountPesewas) / 100,
          })),
          ...cashFlow.operatingOutflows.map((l) => ({
            activity: 'Operating Outflow',
            name: `${l.accountCode} - ${l.accountName}`,
            amount: -(Number(l.amountPesewas) / 100),
          })),
          ...cashFlow.investingOutflows.map((l) => ({
            activity: 'Investing Outflow',
            name: `${l.accountCode} - ${l.accountName}`,
            amount: -(Number(l.amountPesewas) / 100),
          })),
          ...cashFlow.financingInflows.map((l) => ({
            activity: 'Financing Inflow',
            name: `${l.accountCode} - ${l.accountName}`,
            amount: Number(l.amountPesewas) / 100,
          })),
        ],
        summaryRows: [
          {
            label: 'Opening Cash & Bank:',
            valueNum: Number(cashFlow.openingCashAndBankPesewas) / 100,
            valueFormatted: fmtCurr(cashFlow.openingCashAndBankPesewas, 'GHS'),
          },
          {
            label: 'Net Change in Cash:',
            valueNum: Number(cashFlow.netChangeInCashPesewas) / 100,
            valueFormatted: fmtCurr(cashFlow.netChangeInCashPesewas, 'GHS'),
          },
          {
            label: 'Closing Cash & Bank:',
            valueNum: Number(cashFlow.closingCashAndBankPesewas) / 100,
            valueFormatted: fmtCurr(cashFlow.closingCashAndBankPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'BUDGET_VS_ACTUAL') {
      return {
        filename: `budget-vs-actual-${periodStart}-${periodEnd}`,
        reportTitle: 'Budget vs Actual Variance Report',
        periodText: `${periodStart} to ${periodEnd}`,
        currency: 'GHS',
        columns: [
          { header: 'Code', key: 'code', pdfWidth: 55, excelWidth: 10 },
          { header: 'Account', key: 'name', pdfWidth: 175, excelWidth: 28 },
          { header: 'Type', key: 'category', pdfWidth: 65, excelWidth: 12 },
          { header: 'Budget', key: 'budget', pdfWidth: 70, excelWidth: 16, align: 'right', isCurrency: true },
          { header: 'Actual', key: 'actual', pdfWidth: 70, excelWidth: 16, align: 'right', isCurrency: true },
          { header: 'Variance', key: 'variance', pdfWidth: 75, excelWidth: 16, align: 'right', isCurrency: true },
        ],
        numericRows: budgetVsActual.items.map((item) => ({
          code: item.accountCode,
          name: item.accountName,
          category: item.category,
          budget: Number(item.budgetPesewas) / 100,
          actual: Number(item.actualPesewas) / 100,
          variance: Number(item.variancePesewas) / 100,
        })),
        summaryRows: [
          {
            label: 'Net Actual Surplus / (Deficit):',
            valueNum: Number(budgetVsActual.netActualSurplusPesewas) / 100,
            valueFormatted: fmtCurr(budgetVsActual.netActualSurplusPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'GIVING_SUMMARY') {
      return {
        filename: `giving-summary-${periodStart}-${periodEnd}`,
        reportTitle: 'Giving Summary by Category & Fund',
        periodText: `${periodStart} to ${periodEnd}`,
        currency: 'GHS',
        columns: [
          { header: 'Dimension', key: 'dimension', pdfWidth: 110, excelWidth: 18 },
          { header: 'Category / Fund', key: 'name', pdfWidth: 210, excelWidth: 32 },
          { header: 'Share %', key: 'percentage', pdfWidth: 70, excelWidth: 12, align: 'right' },
          { header: 'Amount (GHS)', key: 'amount', pdfWidth: 110, excelWidth: 18, align: 'right', isCurrency: true },
        ],
        numericRows: [
          ...givingSummary.byCategory.map((c) => ({
            dimension: 'Category',
            name: c.category,
            percentage: `${c.percentage.toFixed(1)}%`,
            amount: Number(c.totalPesewas) / 100,
          })),
          ...givingSummary.byFund.map((f) => ({
            dimension: 'Fund',
            name: f.fundName,
            percentage: `${f.percentage.toFixed(1)}%`,
            amount: Number(f.totalPesewas) / 100,
          })),
        ],
        summaryRows: [
          {
            label: 'Total Giving Received:',
            valueNum: Number(givingSummary.totalGivingPesewas) / 100,
            valueFormatted: fmtCurr(givingSummary.totalGivingPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'PLEDGE_STATUS') {
      return {
        filename: `pledge-status-${asOfDate}`,
        reportTitle: 'Member Pledge Status & Fulfillment Report',
        periodText: `As of ${asOfDate}`,
        currency: 'GHS',
        columns: [
          { header: 'Donor', key: 'donor', pdfWidth: 120, excelWidth: 24 },
          { header: 'Campaign', key: 'campaign', pdfWidth: 125, excelWidth: 24 },
          { header: 'Status', key: 'status', pdfWidth: 65, excelWidth: 12 },
          { header: 'Pledged', key: 'pledged', pdfWidth: 65, excelWidth: 16, align: 'right', isCurrency: true },
          { header: 'Fulfilled', key: 'fulfilled', pdfWidth: 65, excelWidth: 16, align: 'right', isCurrency: true },
          { header: 'Outstanding', key: 'outstanding', pdfWidth: 70, excelWidth: 16, align: 'right', isCurrency: true },
        ],
        numericRows: pledgeStatus.pledges.map((p) => ({
          donor: p.donorName,
          campaign: p.campaignName,
          status: p.status,
          pledged: Number(p.pledgedPesewas) / 100,
          fulfilled: Number(p.fulfilledPesewas) / 100,
          outstanding: Number(p.outstandingPesewas) / 100,
        })),
        summaryRows: [
          {
            label: 'Total Pledged:',
            valueNum: Number(pledgeStatus.totalPledgedPesewas) / 100,
            valueFormatted: fmtCurr(pledgeStatus.totalPledgedPesewas, 'GHS'),
          },
          {
            label: 'Total Fulfilled:',
            valueNum: Number(pledgeStatus.totalFulfilledPesewas) / 100,
            valueFormatted: fmtCurr(pledgeStatus.totalFulfilledPesewas, 'GHS'),
          },
          {
            label: 'Total Outstanding:',
            valueNum: Number(pledgeStatus.totalOutstandingPesewas) / 100,
            valueFormatted: fmtCurr(pledgeStatus.totalOutstandingPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'BANK_RECONCILIATION') {
      return {
        filename: `bank-reconciliation-${asOfDate}`,
        reportTitle: `Bank Reconciliation — ${bankReconciliation.bankAccountName}`,
        periodText: `As of ${asOfDate}`,
        currency: 'GHS',
        columns: [
          { header: 'Section', key: 'section', pdfWidth: 125, excelWidth: 22 },
          { header: 'Reference / Details', key: 'details', pdfWidth: 235, excelWidth: 36 },
          { header: 'Amount (GHS)', key: 'amount', pdfWidth: 140, excelWidth: 18, align: 'right', isCurrency: true },
        ],
        numericRows: [
          {
            section: 'Ledger Book Balance',
            details: bankReconciliation.bankAccountName,
            amount: Number(bankReconciliation.bookBalancePesewas) / 100,
          },
          ...bankReconciliation.outstandingCheques.map((c) => ({
            section: 'Less: Unpresented Cheque',
            details: `${c.reference} — ${c.payee}`,
            amount: -(Number(c.amountPesewas) / 100),
          })),
          ...bankReconciliation.depositsInTransit.map((d) => ({
            section: 'Add: Deposit in Transit',
            details: `${d.reference} — ${d.source}`,
            amount: Number(d.amountPesewas) / 100,
          })),
        ],
        summaryRows: [
          {
            label: 'Adjusted Book Balance:',
            valueNum: Number(bankReconciliation.adjustedBookBalancePesewas) / 100,
            valueFormatted: fmtCurr(bankReconciliation.adjustedBookBalancePesewas, 'GHS'),
          },
          {
            label: 'Bank Statement Balance:',
            valueNum: Number(bankReconciliation.bankStatementBalancePesewas) / 100,
            valueFormatted: fmtCurr(bankReconciliation.bankStatementBalancePesewas, 'GHS'),
          },
          {
            label: 'Unreconciled Difference:',
            valueNum: Number(bankReconciliation.discrepancyPesewas) / 100,
            valueFormatted: fmtCurr(bankReconciliation.discrepancyPesewas, 'GHS'),
          },
        ],
      };
    }

    if (activeReport === 'AUDIT_LOG') {
      return {
        filename: `audit-log-${periodStart}-${periodEnd}`,
        reportTitle: 'Append-Only Audit Trail Report',
        periodText: `${periodStart} to ${periodEnd}`,
        currency: 'GHS',
        columns: [
          { header: 'Timestamp', key: 'timestamp', pdfWidth: 115, excelWidth: 22 },
          { header: 'User', key: 'userName', pdfWidth: 95, excelWidth: 20 },
          { header: 'Action', key: 'action', pdfWidth: 85, excelWidth: 18 },
          { header: 'Entity', key: 'entityType', pdfWidth: 85, excelWidth: 18 },
          { header: 'Details', key: 'details', pdfWidth: 130, excelWidth: 36 },
        ],
        numericRows: auditLogReport.entries.map((entry) => ({
          timestamp: entry.timestamp,
          userName: `${entry.userName} (${entry.userRole})`,
          action: entry.action,
          entityType: entry.entityType,
          details: entry.details,
        })),
        summaryRows: [],
      };
    }

    return {
      filename: `${activeReport.toLowerCase()}-${periodEnd}`,
      reportTitle: activeReport.replace(/_/g, ' '),
      periodText: `${periodStart} to ${periodEnd}`,
      currency: 'GHS',
      columns: [
        { header: 'Code', key: 'code', pdfWidth: 80, excelWidth: 12 },
        { header: 'Description', key: 'name', pdfWidth: 280, excelWidth: 35 },
        { header: 'Amount (GHS)', key: 'amount', pdfWidth: 140, excelWidth: 18, align: 'right', isCurrency: true },
      ],
      numericRows: incomeExpenditure.incomes.map((i) => ({
        code: i.accountCode,
        name: i.accountName,
        amount: Number(i.amountPesewas) / 100,
      })),
      summaryRows: [],
    };
  }, [
    activeReport,
    currencyMode,
    periodStart,
    periodEnd,
    asOfDate,
    incomeExpenditure,
    balanceSheet,
    trialBalance,
    fundBalance,
    cashFlow,
    budgetVsActual,
    givingSummary,
    pledgeStatus,
    bankReconciliation,
    auditLogReport,
    denominationUsdSummary,
  ]);

  // Offline Export Handlers
  const exportCurrentPdf = useCallback(async () => {
    logReportAudit('EXPORT_PDF', `Exported ${activeReport} statement to PDF`);
    const spec = buildCurrentReportExport();
    const fmtPdfVal = (val: string | number, curr: 'GHS' | 'USD') => {
      if (typeof val !== 'number') return String(val ?? '');
      return curr === 'USD' ? `$${val.toFixed(2)}` : `GHS ${val.toFixed(2)}`;
    };
    const pdfData = spec.numericRows.map((row) => {
      const out: Record<string, string | number> = {};
      for (const col of spec.columns) {
        const raw = row[col.key];
        out[col.key] = col.isCurrency && typeof raw === 'number' ? fmtPdfVal(raw, spec.currency) : (raw ?? '');
      }
      return out;
    });

    await exportReportToPdf({
      filename: spec.filename,
      reportTitle: spec.reportTitle,
      churchName: tenantChurchName,
      branchName: tenantBranchName,
      taxRegNumber: tenantTaxRegNumber,
      periodText: spec.periodText,
      currency: spec.currency,
      columns: spec.columns.map((c) => ({
        header: c.header,
        key: c.key,
        width: c.pdfWidth,
        align: c.align,
      })),
      data: pdfData,
      summaryRows: spec.summaryRows.map((s) => ({ label: s.label, value: s.valueFormatted })),
      disclosureFootnote: spec.disclosureFootnote,
    });
  }, [activeReport, buildCurrentReportExport, logReportAudit, tenantChurchName, tenantBranchName, tenantTaxRegNumber]);

  const exportCurrentExcel = useCallback(async () => {
    logReportAudit('EXPORT_EXCEL', `Exported ${activeReport} statement to Excel`);
    const spec = buildCurrentReportExport();
    await exportReportToExcel({
      filename: spec.filename,
      reportTitle: spec.reportTitle,
      churchName: tenantChurchName,
      branchName: tenantBranchName,
      periodText: spec.periodText,
      currency: spec.currency,
      columns: spec.columns.map((c) => ({
        header: c.header,
        key: c.key,
        width: c.excelWidth,
        isCurrency: c.isCurrency,
      })),
      data: spec.numericRows,
      summaryRows: spec.summaryRows.map((s) => ({ label: s.label, value: s.valueNum })),
      disclosureFootnote: spec.disclosureFootnote,
    });
  }, [activeReport, buildCurrentReportExport, logReportAudit, tenantChurchName, tenantBranchName]);

  const exportCurrentCsv = useCallback(() => {
    logReportAudit('EXPORT_CSV', `Exported ${activeReport} statement to CSV`);
    const spec = buildCurrentReportExport();
    const headers = spec.columns.map((c) => c.header);
    const rows: (string | number)[][] = spec.numericRows.map((row) =>
      spec.columns.map((col) => {
        const val = row[col.key];
        if (col.isCurrency && typeof val === 'number') {
          return val.toFixed(2);
        }
        return val ?? '';
      })
    );

    for (const s of spec.summaryRows) {
      const summaryLine: (string | number)[] = spec.columns.map((_, idx) => {
        if (idx === 0) return 'SUMMARY';
        if (idx === spec.columns.length - 1) return s.valueNum.toFixed(2);
        if (idx === spec.columns.length - 2) return s.label;
        return '';
      });
      rows.push(summaryLine);
    }

    const csvContent = generateCsv(headers, rows);
    downloadCsv(`${spec.filename}.csv`, csvContent);
  }, [activeReport, buildCurrentReportExport, logReportAudit]);

  const exportCurrentWord = useCallback(() => {
    logReportAudit('EXPORT_WORD', `Exported ${activeReport} statement to Microsoft Word`);
    const isDemo = typeof window !== 'undefined' && localStorage.getItem('church_demo_mode') === 'true';
    const spec = buildCurrentReportExport();

    const summaryEntries = spec.summaryRows.map((s) => {
      const row: Record<string, any> = { isTotal: true };
      spec.columns.forEach((col, idx) => {
        if (idx === 0) row[col.key] = 'TOTAL';
        else if (idx === spec.columns.length - 1) row[col.key] = s.valueNum;
        else if (idx === 1) row[col.key] = s.label;
        else row[col.key] = '';
      });
      return row;
    });

    exportReportToWord({
      filename: spec.filename,
      title: spec.reportTitle,
      churchName: tenantChurchName,
      branchName: tenantBranchName,
      taxRegNumber: tenantTaxRegNumber,
      periodText: spec.periodText,
      currency: spec.currency,
      columns: spec.columns.map((c) => ({
        header: c.header,
        key: c.key,
        align: c.align,
        isCurrency: c.isCurrency,
      })),
      data: [...spec.numericRows, ...summaryEntries],
      notes: spec.disclosureFootnote,
      isDemo,
    });
  }, [activeReport, buildCurrentReportExport, logReportAudit, tenantChurchName, tenantBranchName, tenantTaxRegNumber]);

  const value = useMemo(
    () => ({
      activeReport,
      setActiveReport,
      periodStart,
      periodEnd,
      asOfDate,
      setDateRange,
      currencyMode,
      setCurrencyMode,
      usdExchangeRate,
      setUsdExchangeRate,
      usdRateBasis,
      setUsdRateBasis,
      selectedFundId,
      setSelectedFundId,
      incomeExpenditure,
      balanceSheet,
      fundBalance,
      budgetVsActual,
      cashFlow,
      givingSummary,
      pledgeStatus,
      trialBalance,
      bankReconciliation,
      auditLogReport,
      denominationUsdSummary,
      reportStatus,
      preparedBy,
      certifiedBy,
      approvedBy,
      issuedReports,
      certifyReport,
      approveReport,
      logReportAudit,
      exportCurrentPdf,
      exportCurrentExcel,
      exportCurrentWord,
      exportCurrentCsv,
    }),
    [
      activeReport,
      periodStart,
      periodEnd,
      asOfDate,
      setDateRange,
      currencyMode,
      usdExchangeRate,
      usdRateBasis,
      selectedFundId,
      incomeExpenditure,
      balanceSheet,
      fundBalance,
      budgetVsActual,
      cashFlow,
      givingSummary,
      pledgeStatus,
      trialBalance,
      bankReconciliation,
      auditLogReport,
      denominationUsdSummary,
      reportStatus,
      preparedBy,
      certifiedBy,
      approvedBy,
      issuedReports,
      certifyReport,
      approveReport,
      logReportAudit,
      exportCurrentPdf,
      exportCurrentExcel,
      exportCurrentWord,
      exportCurrentCsv,
    ]
  );

  return <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>;
};

export function useReports(): ReportsContextValue {
  const context = useContext(ReportsContext);
  if (!context) {
    throw new Error('useReports must be used within a ReportsProvider');
  }
  return context;
}
