import React, { useEffect, useState } from 'react';
import { WifiOff, Check } from 'lucide-react';

/**
 * Pure HTML/CSS mobile mockup of a Sunday Counting Sheet
 * showing dynamic offering rows, GHS tabular amounts, channel split,
 * and an offline sync badge.
 */
export const PhoneCountingMockup: React.FC = () => {
  return (
    <div
      className="mx-auto w-full max-w-[280px] rounded-[24px] border-4 border-[#1c1917]/85 dark:border-slate-700 bg-[var(--surface-panel)] p-3 shadow-md"
      aria-label="Mobile preview of Sunday Counting Sheet working offline"
    >
      {/* Phone speaker notch */}
      <div className="mx-auto mb-2.5 h-1.5 w-12 rounded-full bg-[var(--surface-border)]" />

      {/* App header inside phone */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--surface-border)]">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
            Sunday 1st Service
          </p>
          <p className="text-[10px] text-[var(--text-muted)] tabular-nums">
            15 Nov 2026 · Counter Team A
          </p>
        </div>
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
          <WifiOff className="w-2.5 h-2.5" />
          <span>Offline: will sync</span>
        </span>
      </div>

      {/* Offering rows */}
      <div className="py-2.5 space-y-2 text-[11px]">
        <div className="flex items-center justify-between">
          <div>
            <span className="font-medium text-[var(--text-primary)]">Tithes</span>
            <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#1e3a8a] dark:text-blue-300">
              Cash
            </span>
          </div>
          <span className="font-semibold tabular-nums text-[var(--text-primary)]">
            GHS 4,250.00
          </span>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <span className="font-medium text-[var(--text-primary)]">General Offering</span>
            <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300">
              MoMo
            </span>
          </div>
          <span className="font-semibold tabular-nums text-[var(--text-primary)]">
            GHS 2,840.00
          </span>
        </div>

        <div className="flex items-center justify-between">
          <div>
            <span className="font-medium text-[var(--text-primary)]">Seed Faith</span>
            <span className="ml-1.5 text-[9px] px-1 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-[#1e3a8a] dark:text-blue-300">
              Cash
            </span>
          </div>
          <span className="font-semibold tabular-nums text-[var(--text-primary)]">
            GHS 1,120.00
          </span>
        </div>
      </div>

      {/* Totals strip */}
      <div className="pt-2 border-t border-[var(--surface-border)] space-y-1 text-[10px]">
        <div className="flex justify-between text-[var(--text-secondary)] tabular-nums">
          <span>Physical Cash (200–1 GHS):</span>
          <span>GHS 5,370.00</span>
        </div>
        <div className="flex justify-between text-[var(--text-secondary)] tabular-nums">
          <span>MTN MoMo &amp; Telecel:</span>
          <span>GHS 2,840.00</span>
        </div>
        <div className="flex justify-between pt-1 font-bold text-[11px] text-[#1e3a8a] dark:text-blue-300 tabular-nums">
          <span>Service Total</span>
          <span>GHS 8,210.00</span>
        </div>
      </div>
    </div>
  );
};

/**
 * Miniature rendered HTML/CSS preview thumbnails for the Sample Reports section.
 */
export const ReportThumbnail: React.FC<{ kind: 'counting' | 'voucher' | 'cashbook' }> = ({
  kind,
}) => {
  return (
    <div
      aria-hidden="true"
      className="w-full rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] p-3 text-[10px] leading-tight space-y-2 shadow-sm"
    >
      {/* Miniature letterhead */}
      <div className="flex items-center justify-between border-b border-[var(--surface-border-subtle)] pb-1.5">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#1e3a8a]" />
          <span className="font-serif font-bold text-[10px] text-[var(--text-primary)]">
            Grace Legon Assembly
          </span>
        </div>
        <span className="text-[9px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
          {kind === 'counting' ? 'CS-042' : kind === 'voucher' ? 'PV-041' : 'NOV 2026'}
        </span>
      </div>

      {kind === 'counting' && (
        <div className="space-y-1 tabular-nums text-[var(--text-secondary)]">
          <div className="flex justify-between">
            <span>200 × 12 notes</span>
            <span className="font-semibold text-[var(--text-primary)]">GHS 2,400.00</span>
          </div>
          <div className="flex justify-between">
            <span>100 × 18 notes</span>
            <span className="font-semibold text-[var(--text-primary)]">GHS 1,800.00</span>
          </div>
          <div className="flex justify-between">
            <span>MTN MoMo (6 txns)</span>
            <span className="font-semibold text-[var(--text-primary)]">GHS 1,450.00</span>
          </div>
          <div className="pt-1 border-t border-[var(--surface-border-subtle)] flex justify-between font-bold text-[#1e3a8a] dark:text-blue-300">
            <span>2-Counter Signed</span>
            <span>GHS 5,650.00</span>
          </div>
        </div>
      )}

      {kind === 'voucher' && (
        <div className="space-y-1 tabular-nums text-[var(--text-secondary)]">
          <div className="flex justify-between">
            <span>Payee: ECG Prepaid</span>
            <span className="px-1 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[9px]">
              APPROVED
            </span>
          </div>
          <div className="flex justify-between">
            <span>Gross / WHT (0%)</span>
            <span className="font-semibold text-[var(--text-primary)]">GHS 1,200.00</span>
          </div>
          <div className="pt-1 border-t border-[var(--surface-border-subtle)] flex justify-between text-[9px] text-[var(--text-muted)]">
            <span>Prepared: Fin. Sec</span>
            <span>Approved: Treasurer</span>
          </div>
        </div>
      )}

      {kind === 'cashbook' && (
        <div className="space-y-1 tabular-nums text-[var(--text-secondary)]">
          <div className="flex justify-between">
            <span>Unrestricted General</span>
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              GHS 46,500.00
            </span>
          </div>
          <div className="flex justify-between">
            <span>Restricted Building/Missions</span>
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              GHS 7,600.00
            </span>
          </div>
          <div className="pt-1 border-t border-[var(--surface-border-subtle)] flex justify-between font-bold text-[var(--text-primary)]">
            <span>Net Cash, Bank &amp; MoMo</span>
            <span>GHS 54,100.00</span>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Subtle animated Trial Balance pill with stroke-draw checkmark.
 */
export const TrialBalanceDrawPill: React.FC = () => {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums">
      <span>Trial Balance</span>
      <Check className="w-3.5 h-3.5 stroke-[2.5] animate-stroke-draw" />
    </span>
  );
};

/**
 * Lightweight count-up hook that runs once under 1.1s and skips under reduced motion.
 */
export function useOnceCountUp(target: number, durationMs = 900): number {
  const [value, setValue] = useState(target);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    setValue(0);

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return value;
}
