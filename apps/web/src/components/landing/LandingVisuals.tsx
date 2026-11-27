import React from 'react';

/**
 * Hero device showcase pairing a generic HTML/CSS laptop displaying the
 * Demo Assembly financial dashboard behind a generic Android phone displaying
 * the Sunday counting sheet in a real mobile viewport.
 * Below 768px (md), only the Android phone renders beneath the headline and CTA.
 */
export const HeroDeviceShowcase: React.FC = () => {
  return (
    <div className="relative mx-auto w-full max-w-[260px] md:max-w-[680px] lg:max-w-none md:pr-[11%] md:pb-[104px] lg:pb-[116px]">
      {/* Generic Laptop Frame (hidden below 768px) */}
      <div className="hidden md:block">
        <div className="mx-[3%] rounded-t-[14px] bg-[#161B26] p-[8px] pt-[14px] ring-1 ring-white/15 shadow-[0_28px_60px_-16px_rgba(0,0,0,0.65)]">
          <div className="mx-auto mb-[6px] h-1.5 w-1.5 rounded-full bg-[#334155]" aria-hidden="true" />
          <div className="overflow-hidden rounded-[5px] bg-[#FFFFFF] ring-1 ring-black/20">
            <img
              src="/images/landing/hero-dashboard-laptop.webp"
              alt="Demo Assembly church accounting dashboard showing monthly giving of GHS 37,650.00, expenditure of GHS 12,250.00, net surplus of GHS 25,400.00, and restricted and unrestricted fund balances"
              width={1600}
              height={878}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="block h-auto w-full"
            />
          </div>
        </div>
        <div
          className="relative h-[11px] w-full rounded-b-[10px] bg-gradient-to-b from-[#CBD5E1] to-[#94A3B8] shadow-lg"
          aria-hidden="true"
        >
          <div className="mx-auto h-[3px] w-14 rounded-b-[4px] bg-[#64748B]/70" />
        </div>
      </div>

      {/* Generic Android Phone Frame (standalone below 768px; overlaps lower-right of laptop on md+) */}
      <div className="relative z-10 mx-auto w-full max-w-[250px] md:absolute md:right-0 md:bottom-0 md:w-[24%] md:max-w-none lg:w-[23%]">
        <div className="rounded-[28px] bg-[#141821] p-[7px] pb-[10px] ring-1 ring-white/20 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.7)]">
          <div
            className="mx-auto mb-[5px] h-[6px] w-[6px] rounded-full bg-[#090C12] ring-1 ring-white/15"
            aria-hidden="true"
          />
          <div className="overflow-hidden rounded-[20px] bg-[#FFFFFF] ring-1 ring-black/25">
            <img
              src="/images/landing/hero-counting-phone.webp"
              alt="Demo Assembly Sunday counting sheet on an Android phone showing GHS 4,600.00 cash, GHS 1,500.00 cheques, GHS 2,850.00 Mobile Money, and GHS 8,950.00 allocated across church funds"
              width={640}
              height={1280}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="block h-auto w-full"
            />
          </div>
          <div className="mx-auto mt-[6px] h-[3px] w-14 rounded-full bg-white/30" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
};
