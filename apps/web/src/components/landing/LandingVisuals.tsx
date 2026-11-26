import React from 'react';
import { WifiOff, Check } from 'lucide-react';

/**
 * Hero mobile preview of a Sunday Counting Sheet using glass treatment (.landing-glass-phone).
 * Displays uncut titles, tabular GHS figures, and cash denominations matching what the app supports
 * (GHS 200, 100, 50, 20, 10, 5, 2, 1, 0.50, 0.20, 0.10).
 */
export const PhoneCountingMockup: React.FC = () => {
  return (
    <div
      className="landing-glass-phone mx-auto w-full max-w-[340px] rounded-[24px] p-3.5 shadow-2xl"
      aria-label="Mobile preview of Sunday counting sheet working offline"
    >
      {/* Inner phone screen */}
      <div className="rounded-[18px] bg-[#FFFFFF] text-[#111827] border border-[#DCE3F4] overflow-hidden">
        {/* Status bar */}
        <div className="px-4 pt-3 pb-2.5 bg-[#F4F7FF] border-b border-[#DCE3F4] flex items-start justify-between gap-2">
          <div>
            <p className="font-ui text-[14px] font-semibold text-[#111827] leading-snug">
              Sunday 1st Service
            </p>
            <p className="text-[12px] text-[#4B5563] tabular-nums">
              Demo Assembly · 15 Nov 2026
            </p>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#DDF5EA] text-[#0B6B4A] font-ui text-[11px] font-semibold shrink-0">
            <WifiOff className="w-3 h-3" aria-hidden="true" />
            <span>Saved offline</span>
          </span>
        </div>

        {/* Offering streams */}
        <div className="px-4 py-3 space-y-2.5 text-[14px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-[#111827]">Tithes</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-[4px] bg-[#F4F7FF] text-[#2547D0] font-ui font-semibold">
                Cash
              </span>
            </div>
            <span className="font-semibold tabular-nums text-[#111827] shrink-0">
              GHS 4,450.00
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-[#111827]">General offering</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-[4px] bg-[#F4F7FF] text-[#2547D0] font-ui font-semibold">
                MoMo
              </span>
            </div>
            <span className="font-semibold tabular-nums text-[#111827] shrink-0">
              GHS 2,840.00
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-[#111827]">Building fund</span>
              <span className="text-[11px] px-1.5 py-0.5 rounded-[4px] bg-[#F4F7FF] text-[#2547D0] font-ui font-semibold">
                Cheque
              </span>
            </div>
            <span className="font-semibold tabular-nums text-[#111827] shrink-0">
              GHS 1,500.00
            </span>
          </div>
        </div>

        {/* Supported GHS cash denominations summary */}
        <div className="px-4 py-2.5 bg-[#F4F7FF] border-t border-[#DCE3F4] space-y-1.5 text-[12px]">
          <p className="font-ui font-semibold text-[#111827]">
            Cash count (GHS 200 to 0.10)
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[#4B5563] tabular-nums">
            <div className="flex justify-between">
              <span>GHS 200 × 14</span>
              <span className="font-medium text-[#111827]">2,800.00</span>
            </div>
            <div className="flex justify-between">
              <span>GHS 100 × 12</span>
              <span className="font-medium text-[#111827]">1,200.00</span>
            </div>
            <div className="flex justify-between">
              <span>GHS 50 × 8</span>
              <span className="font-medium text-[#111827]">400.00</span>
            </div>
            <div className="flex justify-between">
              <span>GHS 20 – 0.10</span>
              <span className="font-medium text-[#111827]">50.00</span>
            </div>
          </div>
        </div>

        {/* Service total & two-counter confirmation */}
        <div className="px-4 py-3 border-t border-[#DCE3F4] flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 text-[12px] font-ui font-semibold text-[#0B6B4A]">
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>2 counters signed</span>
          </div>
          <div className="text-right tabular-nums">
            <span className="block text-[11px] text-[#4B5563]">Service total</span>
            <span className="font-ui text-[16px] font-semibold text-[#101C4D]">
              GHS 8,790.00
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
