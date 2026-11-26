import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  calculateLicenseRenewalExpiry,
  formatAccraTimestamp,
  SUPER_ADMIN_PLATFORM_CONFIG,
  type ChurchTenant,
  type PlatformPricingSettings,
  type SubscriptionPaymentMethod,
} from '@church/domain';
import { useModalEscape } from '../../utils/useModalEscape.js';

export type LifecycleActionKind = 'EXPIRE' | 'SUSPEND' | 'REACTIVATE' | 'ARCHIVE' | 'RESTORE' | 'REMOVE';

interface RenewLicenseModalProps {
  church: ChurchTenant | null;
  settings: PlatformPricingSettings;
  onClose: () => void;
  onConfirm: (params: {
    churchId: string;
    idempotencyKey: string;
    periodMonths: number;
    amountPesewas: number;
    paymentMethod: SubscriptionPaymentMethod;
    paymentReference: string;
    paymentDate: string;
    notes: string;
  }) => void;
}

export const RenewLicenseModal: React.FC<RenewLicenseModalProps> = ({
  church,
  settings,
  onClose,
  onConfirm,
}) => {
  const defaultMonthlyPesewas =
    church?.subscriptionTier === 'multi_branch'
      ? settings.multiBranchMonthlyPesewas
      : settings.singleAssemblyMonthlyPesewas;

  const [periodMonths, setPeriodMonths] = useState<number>(12);
  const [amountGhs, setAmountGhs] = useState<string>(
    ((defaultMonthlyPesewas * 12) / 100).toFixed(2)
  );
  const [paymentMethod, setPaymentMethod] = useState<SubscriptionPaymentMethod>('momo');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(
    () => `renew-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  useModalEscape(Boolean(church), onClose);

  useEffect(() => {
    if (!church) return;
    const rate =
      church.subscriptionTier === 'multi_branch'
        ? settings.multiBranchMonthlyPesewas
        : settings.singleAssemblyMonthlyPesewas;
    setPeriodMonths(12);
    setAmountGhs(((rate * 12) / 100).toFixed(2));
    setPaymentMethod('momo');
    setPaymentReference('');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setError(null);
    setIsSubmitting(false);
    setIdempotencyKey(`renew-${church.id}-${Date.now()}`);
  }, [church, settings]);

  if (!church) return null;

  const previewExpiry = calculateLicenseRenewalExpiry(
    church.subscriptionExpiresAt,
    periodMonths
  );
  const isCurrentlyActive = new Date(church.subscriptionExpiresAt).getTime() > Date.now();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const parsedGhs = parseFloat(amountGhs);
    if (Number.isNaN(parsedGhs) || parsedGhs < 0) {
      setError('Enter a valid amount in GHS (0 or greater).');
      return;
    }
    if (paymentMethod !== 'waived' && !paymentReference.trim()) {
      setError('Enter a payment reference (or select Waived).');
      return;
    }

    setIsSubmitting(true);
    try {
      onConfirm({
        churchId: church.id,
        idempotencyKey,
        periodMonths,
        amountPesewas: Math.round(parsedGhs * 100),
        paymentMethod,
        paymentReference: paymentReference.trim() || 'WAIVED',
        paymentDate,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record renewal.');
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="renew-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
    >
      <div className="bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-[6px] max-w-lg w-full shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--surface-border)] flex items-center justify-between">
          <div>
            <h2 id="renew-modal-title" className="font-serif text-lg font-semibold text-[var(--text-primary)]">
              Renew license &amp; record payment
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">{church.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close renew license dialog"
            className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-[14px]">
          {error && (
            <div role="alert" className="p-2.5 rounded-[4px] border border-rose-300 bg-rose-50 text-rose-800 text-[13px]">
              {error}
            </div>
          )}

          <div className="p-3 rounded-[4px] bg-[var(--surface-subtle)] border border-[var(--surface-border)] text-[13px] space-y-1 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Current expiry (Accra):</span>
              <span className="font-medium">{formatAccraTimestamp(church.subscriptionExpiresAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">New expiry ({isCurrentlyActive ? 'extends current' : 'starts today'}):</span>
              <span className="font-semibold text-[#1e3a8a] dark:text-blue-300">
                {formatAccraTimestamp(previewExpiry)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="renew-period" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Period (months)
              </label>
              <select
                id="renew-period"
                value={periodMonths}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  setPeriodMonths(m);
                  setAmountGhs(((defaultMonthlyPesewas * m) / 100).toFixed(2));
                }}
                className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
              >
                <option value={12}>12 months (1 year)</option>
                <option value={6}>6 months</option>
                <option value={3}>3 months</option>
                <option value={1}>1 month</option>
                <option value={24}>24 months (2 years)</option>
              </select>
            </div>

            <div>
              <label htmlFor="renew-amount" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Amount paid (GHS)
              </label>
              <input
                id="renew-amount"
                type="number"
                step="0.01"
                min="0"
                required
                value={amountGhs}
                onChange={(e) => setAmountGhs(e.target.value)}
                className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="renew-method" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Payment method
              </label>
              <select
                id="renew-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as SubscriptionPaymentMethod)}
                className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
              >
                {Object.entries(SUPER_ADMIN_PLATFORM_CONFIG.paymentMethodLabels).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="renew-date" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Payment date
              </label>
              <input
                id="renew-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="renew-ref" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Payment reference
            </label>
            <input
              id="renew-ref"
              type="text"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              placeholder={paymentMethod === 'waived' ? 'Optional waiver note' : 'e.g., MTN-MOMO-884120 or GCB-TR-109'}
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
            />
          </div>

          <div>
            <label htmlFor="renew-notes" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Notes (optional)
            </label>
            <textarea
              id="renew-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt or treasurer confirmation note"
              className="w-full px-3 py-2 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
            />
          </div>

          <div className="pt-2 border-t border-[var(--surface-border)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[var(--surface-border)] text-[13px] font-medium hover:bg-[var(--surface-subtle)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {isSubmitting ? 'Recording payment...' : 'Record payment & renew'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface LifecycleConfirmModalProps {
  church: ChurchTenant | null;
  action: LifecycleActionKind | null;
  onClose: () => void;
  onConfirm: (params: {
    churchId: string;
    action: LifecycleActionKind;
    reason: string;
    slugConfirm: string;
    secondApprover?: string;
  }) => void;
}

export const LifecycleConfirmModal: React.FC<LifecycleConfirmModalProps> = ({
  church,
  action,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');
  const [slugConfirm, setSlugConfirm] = useState('');
  const [secondApprover, setSecondApprover] = useState('');
  const [error, setError] = useState<string | null>(null);

  useModalEscape(Boolean(church && action), onClose);

  useEffect(() => {
    setReason('');
    setSlugConfirm('');
    setSecondApprover('');
    setError(null);
  }, [church, action]);

  if (!church || !action) return null;

  const requiresSlug = action === 'EXPIRE' || action === 'ARCHIVE' || action === 'REMOVE';
  const copyMap: Record<LifecycleActionKind, { title: string; effect: string; btnLabel: string; isDanger: boolean }> = {
    EXPIRE: {
      title: 'Expire church license',
      effect: `${church.name} will become read-only immediately. All new counting sheets, receipts, and vouchers will be blocked, while historical reports remain exportable.`,
      btnLabel: 'Expire license',
      isDanger: true,
    },
    SUSPEND: {
      title: 'Suspend church access',
      effect: `${church.name} will be temporarily locked in read-only mode until reactivated by a Super Admin.`,
      btnLabel: 'Suspend church',
      isDanger: true,
    },
    REACTIVATE: {
      title: 'Reactivate church',
      effect: `${church.name} will regain normal write access according to its current license expiry date.`,
      btnLabel: 'Reactivate church',
      isDanger: false,
    },
    ARCHIVE: {
      title: 'Archive church workspace',
      effect: `${church.name} will be soft-archived and hidden from the default active roster. Financial records and audit trails are preserved and can be restored anytime.`,
      btnLabel: 'Archive church',
      isDanger: true,
    },
    RESTORE: {
      title: 'Restore archived church',
      effect: `${church.name} will be restored to the active church directory.`,
      btnLabel: 'Restore church',
      isDanger: false,
    },
    REMOVE: {
      title: 'Remove church permanently',
      effect: `${church.name} (/c/${church.slug}) and its local tenant configuration, officers, offering categories, and offline cache will be permanently removed from the platform. This action is logged to the Super Admin audit trail.`,
      btnLabel: 'Remove church',
      isDanger: true,
    },
  };

  const meta = copyMap[action];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!reason.trim()) {
      setError('A short audit reason is required.');
      return;
    }
    if (requiresSlug && slugConfirm.trim().toLowerCase() !== church.slug.toLowerCase()) {
      setError(`Type "${church.slug}" exactly to confirm.`);
      return;
    }
    try {
      onConfirm({
        churchId: church.id,
        action,
        reason: reason.trim(),
        slugConfirm: slugConfirm.trim(),
        secondApprover: secondApprover.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lifecycle-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
    >
      <div className="bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-[6px] max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--surface-border)] flex items-center justify-between">
          <div>
            <h2 id="lifecycle-modal-title" className="font-serif text-lg font-semibold">
              {meta.title}
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">{church.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-[14px]">
          <p className="text-[13px] text-[var(--text-primary)] leading-relaxed p-3 rounded-[4px] bg-[var(--surface-subtle)] border border-[var(--surface-border)]">
            {meta.effect}
          </p>

          {error && (
            <div role="alert" className="p-2.5 rounded-[4px] border border-rose-300 bg-rose-50 text-rose-800 text-[13px]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="lifecycle-reason" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Reason (logged to audit trail) *
            </label>
            <input
              id="lifecycle-reason"
              type="text"
              required
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Non-payment after 7-day grace window"
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
            />
          </div>

          {requiresSlug && (
            <>
              <div>
                <label htmlFor="lifecycle-slug" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                  Type church slug <strong>{church.slug}</strong> to confirm *
                </label>
                <input
                  id="lifecycle-slug"
                  type="text"
                  required
                  value={slugConfirm}
                  onChange={(e) => setSlugConfirm(e.target.value)}
                  placeholder={church.slug}
                  className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                />
              </div>

              <div>
                <label htmlFor="lifecycle-approver" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                  Second approver (optional dual-custody sign-off)
                </label>
                <input
                  id="lifecycle-approver"
                  type="text"
                  value={secondApprover}
                  onChange={(e) => setSecondApprover(e.target.value)}
                  placeholder="Co-owner or billing lead name"
                  className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                />
              </div>
            </>
          )}

          <div className="pt-2 border-t border-[var(--surface-border)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[var(--surface-border)] text-[13px] font-medium hover:bg-[var(--surface-subtle)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-[4px] text-white text-[13px] font-semibold ${
                meta.isDanger ? 'bg-[#b91c1c] hover:bg-red-800' : 'bg-[#1e3a8a] hover:opacity-90'
              }`}
            >
              {meta.btnLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface OpenWorkspaceReasonModalProps {
  church: ChurchTenant | null;
  onClose: () => void;
  onConfirm: (church: ChurchTenant, reason: string) => void;
}

export const OpenWorkspaceReasonModal: React.FC<OpenWorkspaceReasonModalProps> = ({
  church,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useModalEscape(Boolean(church), onClose);

  useEffect(() => {
    setReason('');
    setError(null);
  }, [church]);

  if (!church) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Enter a support reason before opening this church workspace.');
      return;
    }
    onConfirm(church, reason.trim());
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-app-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
    >
      <div className="bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-[6px] max-w-md w-full shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--surface-border)] flex items-center justify-between">
          <div>
            <h2 id="open-app-modal-title" className="font-serif text-lg font-semibold">
              Enter church workspace
            </h2>
            <p className="text-[12px] text-[var(--text-muted)]">{church.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace dialog"
            className="p-1.5 rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-[14px]">
          <p className="text-[13px] text-[var(--text-secondary)]">
            Super Admin workspace entry is logged to the cross-tenant audit trail and displays a visible session banner inside the church app.
          </p>

          {error && (
            <div role="alert" className="p-2.5 rounded-[4px] border border-rose-300 bg-rose-50 text-rose-800 text-[13px]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="open-ws-reason" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
              Support reason *
            </label>
            <input
              id="open-ws-reason"
              type="text"
              required
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Helping treasurer verify October trial balance"
              className="w-full px-3 py-2 text-[16px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
            />
          </div>

          <div className="pt-2 border-t border-[var(--surface-border)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[4px] border border-[var(--surface-border)] text-[13px] font-medium hover:bg-[var(--surface-subtle)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold hover:opacity-90"
            >
              Open workspace
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
