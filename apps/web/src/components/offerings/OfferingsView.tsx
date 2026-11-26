import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Download,
  RotateCcw,
  Calculator,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  calculateOfferingSummary,
  hasPermission,
  OFFERING_TYPE_LABELS,
  type OfferingRecord,
  type OfferingType,
} from '@church/domain';
import { useOfferings } from '../../context/OfferingsContext.js';
import { useAuth } from '../../context/AuthContext.js';
import { useTenant } from '../../context/TenantContext.js';
import { useToast } from '../../context/ToastContext.js';
import { useRouter } from '../../context/RouterContext.js';
import { PageHeader } from '../ui/PageHeader.js';
import { UnderlineTabs, type TabItem } from '../ui/UnderlineTabs.js';
import { MoneyCell } from '../ui/MoneyCell.js';
import { DateInput } from '../ui/DateInput.js';
import { StatusDot } from '../ui/StatusDot.js';
import { EmptyState } from '../ui/EmptyState.js';
import { ConfirmationDialog } from '../ui/ConfirmationDialog.js';
import { formatDate } from '../../utils/formatters.js';
import { exportReportToCSV, exportReportToExcel } from '../../utils/exports/index.js';
import { DirectOfferingModal } from './DirectOfferingModal.js';

type OfferingsTab = 'summary' | 'all' | 'general' | 'seed-faith' | 'categories';

const METHOD_LABELS: Record<string, string> = {
  COUNTED_CASH: 'Counting Sheet',
  CASH: 'Direct Cash',
  MOMO: 'Mobile Money',
  BANK_TRANSFER: 'Bank Transfer',
  CHEQUE: 'Cheque',
};

export const OfferingsView: React.FC = () => {
  const {
    records,
    ledgerTotals,
    reverseDirectOffering,
    logOfferingExport,
  } = useOfferings();
  const { currentUser } = useAuth();
  const {
    activeChurch,
    offeringCategories,
    addOfferingCategory,
    toggleOfferingCategoryActive,
    reorderOfferingCategory,
    subscriptionAccess,
  } = useTenant();
  const { showToast } = useToast();
  const { navigateToTab } = useRouter();

  const [newCatName, setNewCatName] = useState('');
  const [newCatRestricted, setNewCatRestricted] = useState(false);
  const [newCatRemitPct, setNewCatRemitPct] = useState('0');

  const role = currentUser.role;
  const canRecord = hasPermission(role, 'offerings:record');
  const canReverse = hasPermission(role, 'offerings:reverse');
  const canExport = hasPermission(role, 'reports:export');
  const canCreateCountingSheet = hasPermission(role, 'income:create_counting_sheet');

  const [activeTab, setActiveTab] = useState<OfferingsTab>('summary');
  const [searchTerm, setSearchTerm] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [isDirectModalOpen, setIsDirectModalOpen] = useState(false);
  const [modalDefaultType, setModalDefaultType] = useState<OfferingType>('GENERAL_OFFERING');
  const [reversalTarget, setReversalTarget] = useState<OfferingRecord | null>(null);

  const reversedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const r of records) {
      if (r.isReversal && r.reversalOfId) ids.add(r.reversalOfId);
    }
    return ids;
  }, [records]);

  const dateFilteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (fromDate && r.recordDate < fromDate) return false;
      if (toDate && r.recordDate > toDate) return false;
      return true;
    });
  }, [records, fromDate, toDate]);

  const summary = useMemo(
    () => calculateOfferingSummary(dateFilteredRecords),
    [dateFilteredRecords]
  );

  const visibleTableRecords = useMemo(() => {
    return dateFilteredRecords.filter((r) => {
      if (activeTab === 'general' && r.offeringType !== 'GENERAL_OFFERING') return false;
      if (activeTab === 'seed-faith' && r.offeringType !== 'SEED_FAITH') return false;
      if (methodFilter !== 'ALL' && r.method !== methodFilter) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hay = `${r.serviceType} ${r.sheetNumber || ''} ${r.reference || ''} ${r.notes || ''} ${OFFERING_TYPE_LABELS[r.offeringType]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dateFilteredRecords, activeTab, methodFilter, searchTerm]);

  const tabs: TabItem<OfferingsTab>[] = [
    { id: 'summary', label: 'Summary' },
    { id: 'all', label: 'All Offerings', count: dateFilteredRecords.length },
    {
      id: 'general',
      label: 'General Offering',
      count: dateFilteredRecords.filter((r) => r.offeringType === 'GENERAL_OFFERING').length,
    },
    {
      id: 'seed-faith',
      label: 'Seed Faith',
      count: dateFilteredRecords.filter((r) => r.offeringType === 'SEED_FAITH').length,
    },
    {
      id: 'categories',
      label: 'Offering Categories',
      count: offeringCategories.filter((c) => c.isActive).length,
    },
  ];

  const openDirectModal = (type: OfferingType) => {
    setModalDefaultType(type);
    setIsDirectModalOpen(true);
  };

  const handleExportCSV = () => {
    logOfferingExport('csv', visibleTableRecords.length);
    const data = visibleTableRecords.map((r) => ({
      Date: formatDate(r.recordDate),
      Type: OFFERING_TYPE_LABELS[r.offeringType],
      GLAccount: r.accountId === 'acct-4025' ? '4025 Seed Faith Offerings' : '4020 General Offerings',
      Service: r.serviceType,
      Channel: METHOD_LABELS[r.method] || r.method,
      Source: r.source === 'COUNTING_SHEET' ? `Sheet ${r.sheetNumber || ''}` : 'Direct Entry',
      Amount: (Number(r.amount) / 100).toFixed(2),
      Currency: r.currency,
      Reference: r.reference || '—',
      RecordedBy: r.recordedBy,
    }));
    exportReportToCSV(data, 'church_offerings_summary');
    showToast(`Exported ${visibleTableRecords.length} offering rows to CSV.`, 'success');
  };

  const handleExportExcel = () => {
    logOfferingExport('excel', visibleTableRecords.length);
    const data = visibleTableRecords.map((r) => ({
      Date: formatDate(r.recordDate),
      Type: OFFERING_TYPE_LABELS[r.offeringType],
      GLAccount: r.accountId === 'acct-4025' ? '4025' : '4020',
      Service: r.serviceType,
      Channel: METHOD_LABELS[r.method] || r.method,
      Source: r.source === 'COUNTING_SHEET' ? `Sheet ${r.sheetNumber || ''}` : 'Direct Entry',
      AmountGHS: Number(r.amount) / 100,
      Reference: r.reference || '—',
      RecordedBy: r.recordedBy,
    }));
    exportReportToExcel(data, 'church_offerings_summary', {
      title: 'CHURCH OFFERINGS SUMMARY (GENERAL & SEED FAITH)',
      currency: 'GHS',
    });
    showToast(`Exported ${visibleTableRecords.length} offering rows to Excel.`, 'success');
  };

  const handleConfirmReversal = (reason?: string) => {
    if (!reversalTarget) return;
    if (!reason?.trim()) {
      showToast('Please enter a reason for reversing this offering.', 'error');
      return;
    }
    try {
      reverseDirectOffering(reversalTarget.id, reason);
      showToast('Offering entry reversed in both Offerings and General Ledger.', 'success');
      setReversalTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reverse entry.', 'error');
    }
  };

  const generalSharePct =
    summary.totalAllPesewas > 0n
      ? Math.round((Number(summary.generalOfferingPesewas) / Number(summary.totalAllPesewas)) * 100)
      : 0;
  const seedFaithSharePct =
    summary.totalAllPesewas > 0n ? 100 - generalSharePct : 0;

  return (
    <div className="space-y-6 animate-fadeIn pb-20">
      <PageHeader
        title="Offerings"
        subtitle="Aggregate congregation offerings across General Offering (4020) and Seed Faith (4025)"
        statusLine={
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>
              Service collections sync automatically from signed Counting Sheets without double-posting.
            </span>
          </span>
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {canCreateCountingSheet && (
              <button
                type="button"
                onClick={() => navigateToTab('counting')}
                className="px-3 py-1.5 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] flex items-center gap-1.5 transition"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Counting Sheet</span>
              </button>
            )}
            {canRecord && (
              <button
                type="button"
                onClick={() =>
                  openDirectModal(activeTab === 'seed-faith' ? 'SEED_FAITH' : 'GENERAL_OFFERING')
                }
                className="px-3.5 py-1.5 rounded-[var(--radius)] bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 flex items-center gap-1.5 transition"
              >
                <Plus className="w-4 h-4" />
                <span>Record Direct Offering</span>
              </button>
            )}
          </div>
        }
      />

      {role === 'Counter' && (
        <div className="px-4 py-2.5 rounded-[var(--radius)] bg-[var(--surface-subtle)] border border-[var(--surface-border)] flex items-center gap-2.5 text-[13px] text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <span>
            Showing aggregate offering summaries for General Offering and Seed Faith. Submit new Sunday or midweek service counts under <strong>Counting Sheets</strong>.
          </span>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-[var(--radius)] bg-[var(--surface-panel)] border border-[var(--surface-border)]">
          <div className="text-[12px] font-medium text-[var(--text-secondary)]">
            Total Offerings
          </div>
          <div className="mt-1">
            <MoneyCell
              amountPesewas={summary.totalAllPesewas}
              currency="GH₵"
              size="xl"
              align="left"
              className="font-semibold"
            />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-1 tabular-nums">
            {summary.totalEntriesCount} {summary.totalEntriesCount === 1 ? 'entry' : 'entries'} across services &amp; direct receipts
          </div>
        </div>

        <div className="p-4 rounded-[var(--radius)] bg-[var(--surface-panel)] border border-[var(--surface-border)]">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
            <span>General Offering (4020)</span>
            <span className="tabular-nums text-[var(--text-muted)]">{generalSharePct}%</span>
          </div>
          <div className="mt-1">
            <MoneyCell
              amountPesewas={summary.generalOfferingPesewas}
              currency="GH₵"
              size="xl"
              align="left"
              className="font-semibold"
            />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-1 tabular-nums">
            {summary.generalOfferingCount} collections · GL 4020:{' '}
            <MoneyCell amountPesewas={ledgerTotals.generalOfferingGhs} currency="GH₵" size="sm" align="left" />
          </div>
        </div>

        <div className="p-4 rounded-[var(--radius)] bg-[var(--surface-panel)] border border-[var(--surface-border)]">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
            <span>Seed Faith (4025)</span>
            <span className="tabular-nums text-[var(--text-muted)]">{seedFaithSharePct}%</span>
          </div>
          <div className="mt-1">
            <MoneyCell
              amountPesewas={summary.seedFaithPesewas}
              currency="GH₵"
              size="xl"
              align="left"
              className="font-semibold"
            />
          </div>
          <div className="text-[12px] text-[var(--text-muted)] mt-1 tabular-nums">
            {summary.seedFaithCount} collections · GL 4025:{' '}
            <MoneyCell amountPesewas={ledgerTotals.seedFaithGhs} currency="GH₵" size="sm" align="left" />
          </div>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <UnderlineTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Offerings views"
      />

      {activeTab === 'categories' && (
        <div className="space-y-4 bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-[var(--radius)] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Dynamic Offering Categories — {activeChurch.shortName}
              </h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Configure custom offering streams rendered on the Sunday Counting Sheet. Soft-archived streams remain intact in historical cashbook and audit reports.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCatName.trim()) return;
              try {
                addOfferingCategory({
                  name: newCatName.trim(),
                  isRestricted: newCatRestricted,
                  hqRemittancePercent: parseFloat(newCatRemitPct) || 0,
                });
                setNewCatName('');
                setNewCatRestricted(false);
                setNewCatRemitPct('0');
                showToast('Offering category added.', 'success');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Unable to add category.', 'error');
              }
            }}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-[var(--radius)] bg-[var(--surface-subtle)] border border-[var(--surface-border)] items-end"
          >
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Category Name
              </label>
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="e.g., First Fruit, Thanksgiving, Welfare"
                disabled={!subscriptionAccess.canWrite}
                className="w-full px-2.5 py-1.5 text-[13px] rounded border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)]"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                HQ Remittance %
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={newCatRemitPct}
                onChange={(e) => setNewCatRemitPct(e.target.value)}
                disabled={!subscriptionAccess.canWrite}
                className="w-full px-2.5 py-1.5 text-[13px] rounded border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)]"
              />
            </div>
            <div className="sm:col-span-2 flex items-center gap-2 pb-1.5">
              <input
                id="cat-restricted-chk"
                type="checkbox"
                checked={newCatRestricted}
                onChange={(e) => setNewCatRestricted(e.target.checked)}
                disabled={!subscriptionAccess.canWrite}
              />
              <label htmlFor="cat-restricted-chk" className="text-[12px] text-[var(--text-primary)]">
                Restricted Fund
              </label>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={!subscriptionAccess.canWrite || !newCatName.trim()}
                className="w-full px-3 py-1.5 rounded bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 disabled:opacity-50"
              >
                Add Stream
              </button>
            </div>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--surface-border)] text-[11px] uppercase text-[var(--text-muted)]">
                <tr>
                  <th className="py-2 px-3">Order</th>
                  <th className="py-2 px-3">Offering Name</th>
                  <th className="py-2 px-3">Fund Type</th>
                  <th className="py-2 px-3">HQ Quota</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-border)]">
                {offeringCategories.map((cat, idx) => (
                  <tr key={cat.id} className={!cat.isActive ? 'opacity-60' : ''}>
                    <td className="py-2 px-3 tabular-nums">{idx + 1}</td>
                    <td className="py-2 px-3 font-medium text-[var(--text-primary)]">{cat.name}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          cat.isRestricted
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {cat.isRestricted ? 'Restricted' : 'Unrestricted'}
                      </span>
                    </td>
                    <td className="py-2 px-3 tabular-nums">{cat.hqRemittancePercent}%</td>
                    <td className="py-2 px-3">
                      {cat.isActive ? (
                        <span className="text-emerald-600 font-medium">Active</span>
                      ) : (
                        <span className="text-[var(--text-muted)]">Archived</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => reorderOfferingCategory(cat.id, 'up')}
                        disabled={idx === 0 || !subscriptionAccess.canWrite}
                        className="px-2 py-0.5 text-[11px] rounded border border-[var(--surface-border)] disabled:opacity-40"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => reorderOfferingCategory(cat.id, 'down')}
                        disabled={idx === offeringCategories.length - 1 || !subscriptionAccess.canWrite}
                        className="px-2 py-0.5 text-[11px] rounded border border-[var(--surface-border)] disabled:opacity-40"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleOfferingCategoryActive(cat.id)}
                        disabled={!subscriptionAccess.canWrite}
                        className="px-2.5 py-0.5 text-[11px] rounded border border-[var(--surface-border)] hover:bg-[var(--surface-subtle)]"
                      >
                        {cat.isActive ? 'Archive' : 'Restore'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Date Filter Bar */}
      {activeTab !== 'categories' && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3 bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-[var(--radius)] p-3.5">
        <div className="flex flex-wrap items-end gap-3">
          {activeTab !== 'summary' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Search
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Service, sheet #, ref..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-[13px] rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] w-52"
                />
              </div>
            </div>
          )}

          {activeTab !== 'summary' && (
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Channel
              </label>
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="px-2.5 py-1.5 text-[13px] rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)]"
              >
                <option value="ALL">All Channels</option>
                <option value="COUNTED_CASH">Counting Sheet</option>
                <option value="MOMO">Mobile Money</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Direct Cash</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>
          )}

          <DateInput label="From" value={fromDate} onChange={setFromDate} />
          <DateInput label="To" value={toDate} onChange={setToDate} />

          {(fromDate || toDate || searchTerm || methodFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setSearchTerm('');
                setMethodFilter('ALL');
              }}
              className="px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {activeTab !== 'summary' && canExport && visibleTableRecords.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-2.5 py-1.5 text-[12px] font-medium rounded-[var(--radius)] border border-[var(--surface-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-2.5 py-1.5 text-[12px] font-medium rounded-[var(--radius)] border border-[var(--surface-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: AGGREGATE SUMMARY */}
      {activeTab === 'summary' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Breakdown by Service Type */}
          <div className="rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--surface-border)] flex items-center justify-between">
              <h3 className="font-serif text-[16px] font-semibold text-[var(--text-primary)]">
                Breakdown by Service
              </h3>
              <span className="text-[12px] text-[var(--text-muted)]">
                General Offering &amp; Seed Faith
              </span>
            </div>

            {summary.byService.length === 0 ? (
              <div className="p-6">
                <EmptyState message="No offering collections recorded in this date range." />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[14px]">
                  <thead>
                    <tr className="border-b border-[var(--surface-border)] text-left text-[12px] text-[var(--text-secondary)] bg-[var(--surface-subtle)]">
                      <th className="py-2.5 px-4 font-medium">Service</th>
                      <th className="py-2.5 px-4 text-right font-medium">General (4020)</th>
                      <th className="py-2.5 px-4 text-right font-medium">Seed Faith (4025)</th>
                      <th className="py-2.5 px-4 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--surface-border-subtle)]">
                    {summary.byService.map((row) => (
                      <tr key={row.serviceType}>
                        <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
                          <div>{row.serviceType}</div>
                          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {row.count} {row.count === 1 ? 'collection' : 'collections'}
                            {row.dates.length === 1 && ` · ${formatDate(row.dates[0]!)}`}
                            {row.dates.length > 1 &&
                              ` · ${formatDate(row.dates[0]!)} – ${formatDate(
                                row.dates[row.dates.length - 1]!
                              )}`}
                          </div>
                          {row.dates.length > 1 && (
                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug tabular-nums">
                              Dates: {row.dates.map(formatDate).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          <MoneyCell amountPesewas={row.generalOfferingPesewas} currency="GH₵" showCurrency={false} />
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">
                          <MoneyCell amountPesewas={row.seedFaithPesewas} currency="GH₵" showCurrency={false} />
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                          <MoneyCell amountPesewas={row.totalPesewas} currency="GH₵" showCurrency={false} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Breakdown by Source & Channel */}
          <div className="space-y-4">
            <div className="rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--surface-border)]">
                <h3 className="font-serif text-[16px] font-semibold text-[var(--text-primary)]">
                  Breakdown by Channel
                </h3>
              </div>

              {summary.byMethod.length === 0 ? (
                <div className="p-6 text-[13px] text-[var(--text-muted)] text-center">
                  No offering channels recorded yet.
                </div>
              ) : (
                <table className="w-full text-[14px]">
                  <thead>
                    <tr className="border-b border-[var(--surface-border)] text-left text-[12px] text-[var(--text-secondary)] bg-[var(--surface-subtle)]">
                      <th className="py-2.5 px-4 font-medium">Channel</th>
                      <th className="py-2.5 px-4 text-right font-medium">Entries</th>
                      <th className="py-2.5 px-4 text-right font-medium">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--surface-border-subtle)]">
                    {summary.byMethod.map((row) => (
                      <tr key={row.method}>
                        <td className="py-2.5 px-4 text-[var(--text-primary)] font-medium">
                          {METHOD_LABELS[row.method] || row.method}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-[var(--text-secondary)]">
                          {row.count}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                          <MoneyCell amountPesewas={row.totalPesewas} currency="GH₵" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] p-4 space-y-2.5">
              <h4 className="text-[13px] font-semibold text-[var(--text-primary)]">
                Entry Source Reconciliation
              </h4>
              <div className="flex justify-between text-[13px]">
                <span className="text-[var(--text-secondary)]">From Service Counting Sheets</span>
                <MoneyCell amountPesewas={summary.bySource.countingSheetPesewas} currency="GH₵" />
              </div>
              <div className="flex justify-between text-[13px]">
                <span className="text-[var(--text-secondary)]">Direct Offerings (Cashbook / Midweek)</span>
                <MoneyCell amountPesewas={summary.bySource.directEntryPesewas} currency="GH₵" />
              </div>
              <div className="pt-2 border-t border-[var(--surface-border-subtle)] flex justify-between text-[14px] font-semibold">
                <span className="text-[var(--text-primary)]">Net Offerings Recorded</span>
                <MoneyCell amountPesewas={summary.totalAllPesewas} currency="GH₵" />
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2, 3, 4: OFFERINGS REGISTER */
        <div className="rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-hidden">
          {visibleTableRecords.length === 0 ? (
            <div className="p-8">
              <EmptyState
                message="No offering entries match the current filters."
                actionLabel={canRecord ? 'Record Direct Offering' : undefined}
                onAction={
                  canRecord
                    ? () =>
                        openDirectModal(
                          activeTab === 'seed-faith' ? 'SEED_FAITH' : 'GENERAL_OFFERING'
                        )
                    : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[14px]">
                <thead>
                  <tr className="border-b border-[var(--surface-border)] text-[12px] text-[var(--text-secondary)] bg-[var(--surface-subtle)]">
                    <th className="py-2.5 px-4 font-medium">Date</th>
                    <th className="py-2.5 px-4 font-medium">Offering Type</th>
                    <th className="py-2.5 px-4 font-medium">Service</th>
                    <th className="py-2.5 px-4 font-medium">Source / Ref</th>
                    <th className="py-2.5 px-4 font-medium">Channel</th>
                    <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                    <th className="py-2.5 px-4 font-medium text-center">Status</th>
                    {canReverse && <th className="py-2.5 px-4 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--surface-border-subtle)]">
                  {visibleTableRecords.map((r) => {
                    const isAlreadyReversed = reversedIds.has(r.id);
                    const isSeedFaith = r.offeringType === 'SEED_FAITH';
                    return (
                      <tr
                        key={r.id}
                        className={`hover:bg-[var(--surface-subtle)]/60 transition ${
                          r.isReversal ? 'opacity-75 bg-rose-50/30 dark:bg-rose-950/10' : ''
                        }`}
                      >
                        <td className="py-3 px-4 whitespace-nowrap text-[var(--text-primary)] tabular-nums">
                          {formatDate(r.recordDate)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[12px] font-medium ${
                              isSeedFaith
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                                : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200'
                            }`}
                          >
                            {r.offeringCategoryName || OFFERING_TYPE_LABELS[r.offeringType] || r.offeringType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[var(--text-primary)]">{r.serviceType}</td>
                        <td className="py-3 px-4 text-[13px] text-[var(--text-secondary)]">
                          {r.source === 'COUNTING_SHEET' ? (
                            <span className="font-mono text-[12px]">
                              Sheet {r.sheetNumber || r.countingSheetId}
                            </span>
                          ) : (
                            <span className="font-mono text-[12px]">{r.reference || 'Direct'}</span>
                          )}
                          {r.notes && (
                            <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[220px]">
                              {r.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[13px] text-[var(--text-secondary)]">
                          {METHOD_LABELS[r.method] || r.method}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-semibold">
                          <MoneyCell
                            amountPesewas={r.amount}
                            currency={r.currency === 'USD' ? 'USD' : 'GH₵'}
                          />
                        </td>
                        <td className="py-3 px-4 text-center">
                          {r.isReversal ? (
                            <StatusDot status="rejected" label="REVERSAL" />
                          ) : isAlreadyReversed ? (
                            <StatusDot status="inactive" label="REVERSED" />
                          ) : (
                            <StatusDot status="posted" label="POSTED" />
                          )}
                        </td>
                        {canReverse && (
                          <td className="py-3 px-4 text-right">
                            {r.source === 'DIRECT_ENTRY' && !r.isReversal && !isAlreadyReversed ? (
                              <button
                                type="button"
                                onClick={() => setReversalTarget(r)}
                                className="text-[12px] text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reverse</span>
                              </button>
                            ) : (
                              <span className="text-[12px] text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
        </>
      )}

      <DirectOfferingModal
        isOpen={isDirectModalOpen}
        onClose={() => setIsDirectModalOpen(false)}
        defaultOfferingType={modalDefaultType}
      />

      <ConfirmationDialog
        isOpen={Boolean(reversalTarget)}
        title="Reverse Direct Offering"
        description="This creates a non-destructive audit reversal in both Offerings and the General Ledger."
        confirmLabel="Confirm Reversal"
        isDestructive
        requireReason
        reasonLabel="Mandatory Reversal Reason"
        reasonPlaceholder="e.g. Duplicate MoMo notification entry"
        onConfirm={handleConfirmReversal}
        onClose={() => setReversalTarget(null)}
      />
    </div>
  );
};
