import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  deriveTenantLifecycleStatus,
  formatAccraTimestamp,
  SUPER_ADMIN_PLATFORM_CONFIG,
  type ChurchTenant,
} from '@church/domain';
import { useTenant } from '../../context/TenantContext.js';
import { exportReportToCSV, exportReportToExcel } from '../../utils/exports/index.js';

export const PaymentsTabSection: React.FC<{
  onOpenRenew: (church: ChurchTenant) => void;
}> = ({ onOpenRenew }) => {
  const { payments, churches } = useTenant();

  const totalCollectedPesewas = useMemo(
    () => payments.reduce((sum, p) => sum + p.amountPesewas, 0),
    [payments]
  );

  const byMonth = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      const month = p.paymentDate.slice(0, 7);
      map.set(month, (map.get(month) || 0) + p.amountPesewas);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [payments]);

  const outstandingChurches = useMemo(
    () =>
      churches.filter((c) => {
        const { status } = deriveTenantLifecycleStatus(c);
        return status === 'READ_ONLY' || status === 'EXPIRING_SOON';
      }),
    [churches]
  );

  const handleExport = (kind: 'csv' | 'excel') => {
    const rows = payments.map((p) => ({
      Date: p.paymentDate,
      Church: p.churchName || p.churchId,
      PeriodMonths: p.periodMonths,
      Method: SUPER_ADMIN_PLATFORM_CONFIG.paymentMethodLabels[p.paymentMethod],
      Reference: p.paymentReference,
      AmountGHS: (p.amountPesewas / 100).toFixed(2),
      NewExpiry: formatAccraTimestamp(p.newExpiresAt),
      RecordedBy: p.recordedByName,
    }));
    if (kind === 'csv') {
      exportReportToCSV(rows, 'ecclesiabooks_license_payments');
    } else {
      exportReportToExcel(rows, 'ecclesiabooks_license_payments', {
        title: 'ECCLESIABOOKS GH — LICENSE PAYMENTS LEDGER',
        currency: 'GHS',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Totals Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
          <div className="text-[12px] text-[var(--text-muted)]">Total Recorded License Revenue</div>
          <div className="text-xl font-semibold tabular-nums mt-1">
            GHS {(totalCollectedPesewas / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
        </div>
        <div className="p-4 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
          <div className="text-[12px] text-[var(--text-muted)]">Payments Logged</div>
          <div className="text-xl font-semibold tabular-nums mt-1">{payments.length}</div>
        </div>
        <div className="p-4 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
          <div className="text-[12px] text-[var(--text-muted)]">Expiring / Past-Due Licenses</div>
          <div className="text-xl font-semibold tabular-nums mt-1 text-[#b45309]">
            {outstandingChurches.length}
          </div>
        </div>
      </div>

      {/* Outstanding & Expiring */}
      {outstandingChurches.length > 0 && (
        <div className="rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] p-4 space-y-2.5">
          <h2 className="font-serif text-base font-semibold">Outstanding &amp; Expiring Licenses</h2>
          <div className="divide-y divide-[var(--surface-border)] text-[14px]">
            {outstandingChurches.map((c) => {
              const { status, daysRemaining } = deriveTenantLifecycleStatus(c);
              return (
                <div key={c.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                      {status === 'READ_ONLY'
                        ? 'Read-only (expired)'
                        : `Expiring in ${daysRemaining} days`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRenew(c)}
                    className="px-3 py-1 rounded-[4px] bg-[#1e3a8a] text-white text-[12px] font-semibold"
                  >
                    Record payment &amp; renew
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Monthly Totals + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-[13px] tabular-nums">
          {byMonth.map(([month, sum]) => (
            <span key={month} className="px-2.5 py-1 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
              {month}: <strong>GHS {(sum / 100).toFixed(2)}</strong>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
        </div>
      </div>

      {/* All Payments Table */}
      <div className="rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-x-auto">
        <table className="w-full text-left text-[14px]">
          <thead>
            <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <th className="py-2.5 px-4">Date</th>
              <th className="py-2.5 px-4">Church</th>
              <th className="py-2.5 px-4">Period</th>
              <th className="py-2.5 px-4">Method</th>
              <th className="py-2.5 px-4">Reference</th>
              <th className="py-2.5 px-4 text-right">Amount (GHS)</th>
              <th className="py-2.5 px-4">Recorded By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--surface-border)]">
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="py-2.5 px-4 tabular-nums">{p.paymentDate}</td>
                <td className="py-2.5 px-4 font-medium">{p.churchName || p.churchId}</td>
                <td className="py-2.5 px-4 tabular-nums">{p.periodMonths} mo</td>
                <td className="py-2.5 px-4">
                  {SUPER_ADMIN_PLATFORM_CONFIG.paymentMethodLabels[p.paymentMethod]}
                </td>
                <td className="py-2.5 px-4">{p.paymentReference}</td>
                <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                  GHS {(p.amountPesewas / 100).toFixed(2)}
                </td>
                <td className="py-2.5 px-4 text-[13px]">{p.recordedByName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const PlatformOperationsSection: React.FC = () => {
  const {
    churches,
    platformSettings,
    updatePlatformSettings,
    announcements,
    publishAnnouncement,
    dismissAnnouncement,
    remindersLog,
    sendRenewalReminder,
    canPerformSuperAdminAction,
  } = useTenant();

  const [singleGhs, setSingleGhs] = useState(
    (platformSettings.singleAssemblyMonthlyPesewas / 100).toFixed(2)
  );
  const [branchGhs, setBranchGhs] = useState(
    (platformSettings.multiBranchMonthlyPesewas / 100).toFixed(2)
  );
  const [trialDays, setTrialDays] = useState(String(platformSettings.trialDays));
  const [graceDays, setGraceDays] = useState(String(platformSettings.gracePeriodDays));
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annTarget, setAnnTarget] = useState<string>('ALL');

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updatePlatformSettings({
      singleAssemblyMonthlyPesewas: Math.round((parseFloat(singleGhs) || 250) * 100),
      multiBranchMonthlyPesewas: Math.round((parseFloat(branchGhs) || 180) * 100),
      trialDays: Math.max(1, parseInt(trialDays, 10) || 14),
      gracePeriodDays: Math.max(0, parseInt(graceDays, 10) || 7),
    });
    setSavedMsg('Pricing and grace settings saved.');
  };

  const handlePublishAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMessage.trim()) return;
    publishAnnouncement({
      title: annTitle,
      message: annMessage,
      targetChurchId: annTarget === 'ALL' ? null : annTarget,
    });
    setAnnTitle('');
    setAnnMessage('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-[14px]">
      {/* Pricing & Grace Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="p-5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-4"
      >
        <h2 className="font-serif text-base font-semibold border-b border-[var(--surface-border-subtle)] pb-2">
          Plan Pricing, Trial &amp; Grace Period
        </h2>
        {savedMsg && (
          <div className="p-2.5 rounded-[4px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px]">
            {savedMsg}
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="cfg-single" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Single Assembly (GHS / month)
            </label>
            <input
              id="cfg-single"
              type="number"
              step="0.01"
              value={singleGhs}
              onChange={(e) => setSingleGhs(e.target.value)}
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="cfg-branch" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Multi-Branch (GHS / branch / month)
            </label>
            <input
              id="cfg-branch"
              type="number"
              step="0.01"
              value={branchGhs}
              onChange={(e) => setBranchGhs(e.target.value)}
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="cfg-trial" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Trial length (days)
            </label>
            <input
              id="cfg-trial"
              type="number"
              value={trialDays}
              onChange={(e) => setTrialDays(e.target.value)}
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="cfg-grace" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Grace period before read-only (days)
            </label>
            <input
              id="cfg-grace"
              type="number"
              value={graceDays}
              onChange={(e) => setGraceDays(e.target.value)}
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={!canPerformSuperAdminAction('RENEW_BILLING')}
          className="px-4 py-2 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold disabled:opacity-50"
        >
          Save pricing configuration
        </button>
      </form>

      {/* Platform Announcements */}
      <div className="p-5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-4">
        <h2 className="font-serif text-base font-semibold border-b border-[var(--surface-border-subtle)] pb-2">
          Church Announcements
        </h2>
        <form onSubmit={handlePublishAnnouncement} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ann-title" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Announcement title
              </label>
              <input
                id="ann-title"
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="e.g., Year-End Close Checklist Ready"
                className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
              />
            </div>
            <div>
              <label htmlFor="ann-target" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Target audience
              </label>
              <select
                id="ann-target"
                value={annTarget}
                onChange={(e) => setAnnTarget(e.target.value)}
                className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
              >
                <option value="ALL">All churches</option>
                {churches.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.shortName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <input
            type="text"
            value={annMessage}
            onChange={(e) => setAnnMessage(e.target.value)}
            placeholder="Message shown at the top of targeted church workspaces"
            className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
          />
          <button
            type="submit"
            disabled={!canPerformSuperAdminAction('SETTINGS_ANNOUNCEMENTS') || !annTitle.trim() || !annMessage.trim()}
            className="px-4 py-1.5 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold disabled:opacity-50"
          >
            Publish announcement
          </button>
        </form>

        {announcements.filter((a) => a.isActive).length > 0 && (
          <div className="divide-y divide-[var(--surface-border)] text-[13px]">
            {announcements
              .filter((a) => a.isActive)
              .map((a) => (
                <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <strong>{a.title}:</strong> {a.message}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissAnnouncement(a.id)}
                    className="text-[12px] text-[var(--text-muted)] hover:underline shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Renewal Reminders Schedule & Manual Trigger */}
      <div className="lg:col-span-2 p-5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-border-subtle)] pb-2">
          <div>
            <h2 className="font-serif text-base font-semibold">
              Renewal Reminders (30, 14, 7 days before expiry)
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">
              TODO: Connect SMS/WhatsApp provider adapter in TenantContext.tsx for automated delivery.
            </p>
          </div>
        </div>
        <div className="divide-y divide-[var(--surface-border)] text-[13px]">
          {churches
            .filter((c) => !c.isArchived)
            .map((c) => {
              const { daysRemaining } = deriveTenantLifecycleStatus(c);
              return (
                <div key={c.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 text-[var(--text-muted)] tabular-nums">
                      ({daysRemaining}d remaining)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void sendRenewalReminder(c.id, Math.max(0, daysRemaining))}
                    className="px-3 py-1 rounded-[4px] border border-[var(--surface-border)] hover:bg-[var(--surface-subtle)] text-[12px] font-medium"
                  >
                    Send reminder
                  </button>
                </div>
              );
            })}
        </div>
        {remindersLog.length > 0 && (
          <div className="pt-2 border-t border-[var(--surface-border-subtle)] text-[12px] text-[var(--text-muted)]">
            Latest reminder: {remindersLog[0]!.churchName} ({formatAccraTimestamp(remindersLog[0]!.sentAt)})
          </div>
        )}
      </div>
    </div>
  );
};
