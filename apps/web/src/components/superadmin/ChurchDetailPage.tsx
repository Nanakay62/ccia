import React, { useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  deriveTenantLifecycleStatus,
  formatAccraTimestamp,
  SUPER_ADMIN_PLATFORM_CONFIG,
  type ChurchTenant,
} from '@church/domain';
import { useTenant } from '../../context/TenantContext.js';
import { AuditLogsSection } from './AuditLogsSection.js';
import type { LifecycleActionKind } from './SuperAdminModals.js';

interface ChurchDetailPageProps {
  church: ChurchTenant;
  onBack: () => void;
  onOpenRenew: (church: ChurchTenant) => void;
  onOpenLifecycle: (church: ChurchTenant, action: LifecycleActionKind) => void;
  onOpenWorkspace: (church: ChurchTenant) => void;
  onOpenBrandedLogin: (slug: string) => void;
}

type DetailTab = 'overview' | 'users' | 'offerings' | 'payments' | 'activity' | 'notes';

export const ChurchDetailPage: React.FC<ChurchDetailPageProps> = ({
  church,
  onBack,
  onOpenRenew,
  onOpenLifecycle,
  onOpenWorkspace,
  onOpenBrandedLogin,
}) => {
  const {
    churches,
    allCategories,
    payments,
    auditLogs,
    supportNotes,
    churchOfficers,
    platformSettings,
    canPerformSuperAdminAction,
    toggleChurchOfficerAccess,
    resetChurchOfficerMfa,
    addChurchSupportNote,
  } = useTenant();

  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [noteInput, setNoteInput] = useState('');
  const [officerReason, setOfficerReason] = useState('');

  const { status, daysRemaining } = deriveTenantLifecycleStatus(church);
  const categories = allCategories
    .filter((c) => c.churchId === church.id)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const churchPayments = payments.filter((p) => p.churchId === church.id);
  const churchLogs = auditLogs.filter((l) => l.churchId === church.id);
  const churchNotes = supportNotes.filter((n) => n.churchId === church.id);
  const officers = churchOfficers[church.id] || [];
  const parentChurch = church.parentChurchId
    ? churches.find((c) => c.id === church.parentChurchId)
    : null;
  const branchChurches = churches.filter((c) => c.parentChurchId === church.id);

  const monthlyPriceGhs = (
    (church.subscriptionTier === 'multi_branch'
      ? platformSettings.multiBranchMonthlyPesewas
      : platformSettings.singleAssemblyMonthlyPesewas) / 100
  ).toFixed(2);

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'users', label: `Users & Roles (${officers.length})` },
    { id: 'offerings', label: `Offering Streams (${categories.length})` },
    { id: 'payments', label: `Payments (${churchPayments.length})` },
    { id: 'activity', label: `Activity (${churchLogs.length})` },
    { id: 'notes', label: `Notes (${churchNotes.length})` },
  ];

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    addChurchSupportNote(church.id, noteInput);
    setNoteInput('');
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div className="border-b border-[var(--surface-border)] pb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to churches directory"
            className="mt-0.5 p-2 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] hover:bg-[var(--surface-subtle)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: church.primaryColor }}
              />
              <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
                {church.name}
              </h1>
              <span
                className={`px-2 py-0.5 rounded-[4px] border text-[12px] font-semibold ${
                  status === 'ACTIVE'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : status === 'EXPIRING_SOON'
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-rose-300 bg-rose-50 text-rose-800'
                }`}
              >
                {SUPER_ADMIN_PLATFORM_CONFIG.statusLabels[status]}
                {status === 'ACTIVE' || status === 'EXPIRING_SOON'
                  ? ` (${daysRemaining}d left)`
                  : ''}
              </span>
            </div>
            <p className="text-[13px] text-[var(--text-secondary)] mt-1 tabular-nums">
              /c/{church.slug} · {church.subscriptionTier === 'multi_branch' ? 'Multi-Branch' : 'Single Assembly'} (GHS {monthlyPriceGhs}/mo) · Expires {formatAccraTimestamp(church.subscriptionExpiresAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canPerformSuperAdminAction('RENEW_BILLING') && (
            <button
              type="button"
              onClick={() => onOpenRenew(church)}
              className="px-3 py-1.5 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold hover:opacity-90"
            >
              Renew license
            </button>
          )}
          {canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
            <>
              {church.subscriptionStatus === 'suspended' ? (
                <button
                  type="button"
                  onClick={() => onOpenLifecycle(church, 'REACTIVATE')}
                  className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium"
                >
                  Reactivate
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenLifecycle(church, 'SUSPEND')}
                  className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium"
                >
                  Suspend
                </button>
              )}
              {status !== 'READ_ONLY' && !church.isArchived && (
                <button
                  type="button"
                  onClick={() => onOpenLifecycle(church, 'EXPIRE')}
                  className="px-3 py-1.5 rounded-[4px] border border-rose-300 text-[#b91c1c] bg-[var(--surface-panel)] text-[13px] font-medium hover:bg-rose-50"
                >
                  Expire
                </button>
              )}
              {church.isArchived ? (
                <button
                  type="button"
                  onClick={() => onOpenLifecycle(church, 'RESTORE')}
                  className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium"
                >
                  Restore
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenLifecycle(church, 'ARCHIVE')}
                  className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium"
                >
                  Archive
                </button>
              )}
              {church.id !== '00000000-0000-0000-0000-000000000001' && (
                <button
                  type="button"
                  onClick={() => onOpenLifecycle(church, 'REMOVE')}
                  className="px-3 py-1.5 rounded-[4px] border border-rose-300 text-[#b91c1c] bg-[var(--surface-panel)] text-[13px] font-medium hover:bg-rose-50"
                >
                  Remove
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => onOpenWorkspace(church)}
            className="px-3 py-1.5 rounded-[4px] border border-[#1e3a8a] text-[#1e3a8a] bg-[var(--surface-panel)] text-[13px] font-semibold hover:bg-blue-50"
          >
            Open App
          </button>
          <button
            type="button"
            onClick={() => onOpenBrandedLogin(church.slug)}
            aria-label={`Open branded portal /c/${church.slug}`}
            className="p-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] hover:bg-[var(--surface-subtle)]"
          >
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Underline Tab Bar */}
      <div className="border-b border-[var(--surface-border)] flex flex-wrap gap-6" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`pb-2.5 text-[14px] font-medium border-b-2 transition-colors ${
              activeTab === t.id
                ? 'border-[#1e3a8a] text-[#1e3a8a] dark:text-blue-300 font-semibold'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[14px]">
          <div className="p-5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-3">
            <h2 className="font-serif text-base font-semibold border-b border-[var(--surface-border-subtle)] pb-2">
              Contact &amp; Assembly Identity
            </h2>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Primary contact</dt>
                <dd className="font-medium text-right">{church.primaryContactName || '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Email</dt>
                <dd className="text-right">{church.primaryContactEmail || church.email || '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Phone</dt>
                <dd className="tabular-nums text-right">{church.primaryContactPhone || church.phone || '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Report letterhead</dt>
                <dd className="text-right max-w-xs">{church.reportHeaderText || '—'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Brand color</dt>
                <dd className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-[2px] border border-[var(--surface-border)]" style={{ backgroundColor: church.primaryColor }} />
                  <span className="tabular-nums">{church.primaryColor}</span>
                </dd>
              </div>
            </dl>
          </div>

          <div className="p-5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-3">
            <h2 className="font-serif text-base font-semibold border-b border-[var(--surface-border-subtle)] pb-2">
              License, Hierarchy &amp; Sync
            </h2>
            <dl className="space-y-2 text-[13px]">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Hierarchy role</dt>
                <dd className="font-medium">
                  {parentChurch
                    ? `Branch of ${parentChurch.name}`
                    : branchChurches.length > 0
                    ? `Headquarters (${branchChurches.length} branches)`
                    : 'Standalone Assembly'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Plan &amp; rate</dt>
                <dd className="tabular-nums">
                  {church.subscriptionTier === 'multi_branch' ? 'Multi-Branch' : 'Single Assembly'} · GHS {monthlyPriceGhs}/mo
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Grace period</dt>
                <dd className="tabular-nums">{church.gracePeriodDays ?? platformSettings.gracePeriodDays} days</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Last activity</dt>
                <dd className="tabular-nums">{formatAccraTimestamp(church.lastActivityAt)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--text-muted)]">Registered</dt>
                <dd className="tabular-nums">{formatAccraTimestamp(church.createdAt)}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Tab 2: Users & Roles */}
      {activeTab === 'users' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-[var(--text-secondary)]">
              Church officers assigned to {church.shortName}. All access resets and disables write to the audit trail.
            </p>
            <input
              type="text"
              value={officerReason}
              onChange={(e) => setOfficerReason(e.target.value)}
              placeholder="Optional reason for access change"
              className="px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] w-64"
            />
          </div>
          <div className="rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-2.5 px-4">Officer</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">2FA Status</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Last Login (Accra)</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-border)]">
                {officers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-medium">{u.fullName}</div>
                      <div className="text-[12px] text-[var(--text-muted)]">{u.email}</div>
                    </td>
                    <td className="py-2.5 px-4">{u.role}</td>
                    <td className="py-2.5 px-4 text-[13px]">
                      {u.mfaEnrolled ? 'Enrolled' : 'Not enrolled'}
                    </td>
                    <td className="py-2.5 px-4 text-[13px] font-medium">
                      {u.isActive ? 'Active' : 'Disabled'}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums text-[13px]">
                      {formatAccraTimestamp(u.lastLoginAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-2">
                      {canPerformSuperAdminAction('RESET_USER_ACCESS') && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              resetChurchOfficerMfa(
                                church.id,
                                u.id,
                                officerReason || 'Support access reset'
                              )
                            }
                            className="px-2.5 py-1 rounded-[4px] border border-[var(--surface-border)] text-[12px] hover:bg-[var(--surface-subtle)]"
                          >
                            Reset access
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleChurchOfficerAccess(
                                church.id,
                                u.id,
                                officerReason || (u.isActive ? 'Officer disabled' : 'Officer enabled')
                              )
                            }
                            className="px-2.5 py-1 rounded-[4px] border border-[var(--surface-border)] text-[12px] hover:bg-[var(--surface-subtle)]"
                          >
                            {u.isActive ? 'Disable' : 'Enable'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Offering Streams */}
      {activeTab === 'offerings' && (
        <div className="rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-x-auto">
          <table className="w-full text-left text-[14px]">
            <thead>
              <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-2.5 px-4">Order</th>
                <th className="py-2.5 px-4">Category Name</th>
                <th className="py-2.5 px-4">Fund Type</th>
                <th className="py-2.5 px-4">HQ Remittance</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--surface-border)]">
              {categories.map((cat) => (
                <tr key={cat.id}>
                  <td className="py-2.5 px-4 tabular-nums">{cat.sortOrder}</td>
                  <td className="py-2.5 px-4 font-medium">{cat.name}</td>
                  <td className="py-2.5 px-4">{cat.isRestricted ? 'Restricted' : 'Unrestricted'}</td>
                  <td className="py-2.5 px-4 tabular-nums">{cat.hqRemittancePercent}%</td>
                  <td className="py-2.5 px-4">{cat.isActive ? 'Active' : 'Archived'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 4: Payments */}
      {activeTab === 'payments' && (
        <div className="rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-x-auto">
          {churchPayments.length === 0 ? (
            <div className="p-6 text-center text-[14px] text-[var(--text-muted)]">
              No license payments recorded for this church yet.
            </div>
          ) : (
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <th className="py-2.5 px-4">Payment Date</th>
                  <th className="py-2.5 px-4">Period</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4 text-right">Amount (GHS)</th>
                  <th className="py-2.5 px-4">New Expiry</th>
                  <th className="py-2.5 px-4">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-border)]">
                {churchPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 px-4 tabular-nums">{p.paymentDate}</td>
                    <td className="py-2.5 px-4 tabular-nums">{p.periodMonths} months</td>
                    <td className="py-2.5 px-4">
                      {SUPER_ADMIN_PLATFORM_CONFIG.paymentMethodLabels[p.paymentMethod]}
                    </td>
                    <td className="py-2.5 px-4">{p.paymentReference}</td>
                    <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                      GHS {(p.amountPesewas / 100).toFixed(2)}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums">{formatAccraTimestamp(p.newExpiresAt)}</td>
                    <td className="py-2.5 px-4 text-[13px]">{p.recordedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Tab 5: Activity */}
      {activeTab === 'activity' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
            <div className="p-3.5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
              <div className="text-[var(--text-muted)]">Last Sync / Activity</div>
              <div className="font-semibold tabular-nums mt-0.5">
                {formatAccraTimestamp(church.lastActivityAt)}
              </div>
            </div>
            <div className="p-3.5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
              <div className="text-[var(--text-muted)]">Enrolled Officers</div>
              <div className="font-semibold tabular-nums mt-0.5">{officers.length}</div>
            </div>
            <div className="p-3.5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
              <div className="text-[var(--text-muted)]">Logged Events</div>
              <div className="font-semibold tabular-nums mt-0.5">{churchLogs.length}</div>
            </div>
          </div>
          <AuditLogsSection logs={churchLogs} churches={churches} fixedChurchId={church.id} />
        </div>
      )}

      {/* Tab 6: Notes */}
      {activeTab === 'notes' && (
        <div className="space-y-4 max-w-2xl">
          <form onSubmit={handleAddNote} className="space-y-2">
            <label htmlFor="support-note-input" className="block text-[13px] font-semibold">
              Add internal support note
            </label>
            <textarea
              id="support-note-input"
              rows={3}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Record call outcomes, renewal promises, or troubleshooting context..."
              className="w-full px-3 py-2 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)]"
            />
            <button
              type="submit"
              disabled={!noteInput.trim()}
              className="px-4 py-1.5 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold disabled:opacity-50"
            >
              Save note
            </button>
          </form>

          <div className="space-y-2.5">
            {churchNotes.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">No internal notes recorded yet.</p>
            ) : (
              churchNotes.map((n) => (
                <div
                  key={n.id}
                  className="p-3.5 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-1"
                >
                  <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                    <span className="font-semibold text-[var(--text-primary)]">{n.authorName}</span>
                    <span className="tabular-nums">{formatAccraTimestamp(n.createdAt)}</span>
                  </div>
                  <p className="text-[14px] text-[var(--text-primary)]">{n.noteBody}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
