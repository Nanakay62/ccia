import React, { useState, useMemo, useEffect } from 'react';
import { X } from 'lucide-react';
import { useOfferings } from '../../context/OfferingsContext.js';
import { useCashbook } from '../../context/CashbookContext.js';
import { useToast } from '../../context/ToastContext.js';
import { DateInput } from '../ui/DateInput.js';
import { useModalEscape } from '../../utils/useModalEscape.js';
import { parsePesewas } from '../../utils/formatters.js';
import { OFFERING_TYPE_LABELS, type CashAccount, type OfferingType } from '@church/domain';

interface DirectOfferingModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultOfferingType?: OfferingType;
}

type DirectMethod = 'MOMO' | 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';

const SERVICE_TYPES = [
  'Sunday 1st Service',
  'Sunday 2nd Service',
  'Midweek Service',
  'Special Service',
  'Direct / Non-Service',
];

function cleanAccountLabel(acct: CashAccount): string {
  const baseName = acct.name.replace(/\s*\([A-Z]{3}\)\s*$/i, '').trim();
  return `${baseName} (${acct.currency})`;
}

export const DirectOfferingModal: React.FC<DirectOfferingModalProps> = ({
  isOpen,
  onClose,
  defaultOfferingType = 'GENERAL_OFFERING',
}) => {
  const { recordDirectOffering } = useOfferings();
  const { cashAccounts } = useCashbook();
  const { showToast } = useToast();

  const [offeringType, setOfferingType] = useState<OfferingType>(defaultOfferingType);
  const [serviceType, setServiceType] = useState<string>('Direct / Non-Service');
  const [recordDate, setRecordDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [currency, setCurrency] = useState<'GHS' | 'USD'>('GHS');
  const [exchangeRate, setExchangeRate] = useState('15.5000');
  const [amountStr, setAmountStr] = useState('');
  const [method, setMethod] = useState<DirectMethod>('MOMO');
  const [cashAccountId, setCashAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useModalEscape(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    setOfferingType(defaultOfferingType);
    setServiceType('Direct / Non-Service');
    setAmountStr('');
    setReference('');
    setNarration('');
    setError(null);
  }, [isOpen, defaultOfferingType]);

  const safeAccounts = useMemo(() => cashAccounts || [], [cashAccounts]);

  const availableAccounts = useMemo(() => {
    if (method === 'MOMO') {
      return safeAccounts.filter((a) => a.kind === 'mobile');
    }
    if (method === 'BANK_TRANSFER') {
      return safeAccounts.filter((a) => a.kind === 'bank' && a.currency === currency);
    }
    if (method === 'CHEQUE') {
      return safeAccounts.filter(
        (a) => a.id === 'ca-cheques-ghs' || a.kind === 'bank' || a.kind === 'cash'
      );
    }
    return safeAccounts.filter(
      (a) => a.kind === 'cash' && a.id !== 'ca-cheques-ghs' && a.currency === currency
    );
  }, [safeAccounts, method, currency]);

  useEffect(() => {
    if (!isOpen) return;
    if (availableAccounts.length > 0 && !availableAccounts.some((a) => a.id === cashAccountId)) {
      setCashAccountId(availableAccounts[0]!.id);
    }
  }, [availableAccounts, cashAccountId, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const pesewas = parsePesewas(amountStr);
    if (pesewas <= 0n) {
      setError('Enter a valid offering amount greater than zero.');
      return;
    }

    const rateNum = parseFloat(exchangeRate);
    if (currency === 'USD' && (!Number.isFinite(rateNum) || rateNum <= 0)) {
      setError('Enter a valid positive exchange rate for USD.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = recordDirectOffering({
        offeringType,
        serviceType,
        recordDate,
        amount: pesewas,
        currency,
        exchangeRate: currency === 'USD' ? exchangeRate : undefined,
        method,
        cashAccountId: cashAccountId || safeAccounts[0]?.id || 'ca-momo-mtn',
        reference: reference.trim() || undefined,
        narration: narration.trim() || undefined,
      });

      showToast(
        `${OFFERING_TYPE_LABELS[offeringType]} saved and posted to General Ledger (${result.receiptRef}).`,
        'success'
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record offering.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-offering-title"
    >
      <div className="bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-[var(--radius)] shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[var(--surface-border)] flex items-center justify-between">
          <div>
            <h2
              id="record-offering-title"
              className="font-serif text-[18px] font-semibold text-[var(--text-primary)]"
            >
              Record Direct Offering
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
              For aggregate offerings received directly via MoMo, Bank Transfer, Cheque, or Cash outside a Counting Sheet.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] transition"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-[14px]">
          {error && (
            <div className="p-3 rounded-[var(--radius)] border border-rose-300 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 text-[13px] text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {/* Offering Type Selector */}
          <div>
            <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1.5">
              Offering Type *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {(['GENERAL_OFFERING', 'SEED_FAITH'] as OfferingType[]).map((type) => {
                const selected = offeringType === type;
                const accountCode = type === 'GENERAL_OFFERING' ? '4020' : '4025';
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setOfferingType(type)}
                    className={`p-3 rounded-[var(--radius)] border text-left transition ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--text-primary)]'
                        : 'border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                    }`}
                  >
                    <div className="font-semibold text-[13px]">{OFFERING_TYPE_LABELS[type]}</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      GL Account {accountCode}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <DateInput label="Date Received *" value={recordDate} onChange={setRecordDate} />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Service / Session *
              </label>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-[14px]"
              >
                {SERVICE_TYPES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'GHS' | 'USD')}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-[14px]"
              >
                <option value="GHS">GHS (GH₵)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>

            <div className={currency === 'USD' ? '' : 'sm:col-span-2'}>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Amount ({currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-right tabular-nums text-[14px]"
                required
              />
            </div>

            {currency === 'USD' && (
              <div>
                <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                  Rate (GHS/USD)
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-right tabular-nums text-[14px]"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Collection Method *
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as DirectMethod)}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-[14px]"
              >
                <option value="MOMO">Mobile Money (MoMo)</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Receiving Account *
              </label>
              <select
                value={cashAccountId}
                onChange={(e) => setCashAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-[14px]"
              >
                {(availableAccounts.length > 0 ? availableAccounts : safeAccounts).map((acct) => (
                  <option key={acct.id} value={acct.id}>
                    {cleanAccountLabel(acct)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Reference (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. MTN-TX-1042"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-[14px]"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[var(--text-secondary)] mb-1">
                Notes (optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Faith sermon seed offering"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="w-full px-3 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[var(--text-primary)] text-[14px]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--surface-border)] flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-[var(--radius)] border border-[var(--surface-border)] text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-[var(--radius)] bg-[var(--accent)] text-white text-[13px] font-semibold hover:opacity-90 disabled:opacity-50 transition"
            >
              {isSubmitting ? 'Posting…' : 'Save & Post to Ledger'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
