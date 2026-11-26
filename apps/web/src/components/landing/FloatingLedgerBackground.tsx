import React, { useEffect, useRef, useState } from 'react';
import {
  FLOATING_LEDGER_CONFIG,
  type FloatingPoolItem,
} from './floatingLedgerConfig.js';

interface SpawnedMarginItem {
  readonly slotId: number;
  readonly side: 'left' | 'right';
  readonly item: FloatingPoolItem;
  readonly offsetPct: number; // % from left or right edge (strictly inside outer margin)
  readonly startY: number; // %
  readonly driftX: number; // px
  readonly driftY: number; // px
  readonly rotation: number; // deg
  readonly peakOpacity: number;
  readonly durationSec: number;
  readonly delaySec: number;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickRandomItem(excludeTexts: Set<string>): FloatingPoolItem {
  const useScripture = Math.random() < FLOATING_LEDGER_CONFIG.scriptureProbability;
  if (useScripture) {
    const candidates = FLOATING_LEDGER_CONFIG.scriptures.filter(
      (s) => !excludeTexts.has(s.text)
    );
    const pool = candidates.length > 0 ? candidates : FLOATING_LEDGER_CONFIG.scriptures;
    const chosen = pool[Math.floor(Math.random() * pool.length)]!;
    return { kind: 'scripture', text: chosen.text, reference: chosen.reference };
  }

  const candidates = FLOATING_LEDGER_CONFIG.accountingTerms.filter(
    (t) => !excludeTexts.has(t)
  );
  const pool = candidates.length > 0 ? candidates : FLOATING_LEDGER_CONFIG.accountingTerms;
  const chosen = pool[Math.floor(Math.random() * pool.length)]!;
  return { kind: 'accounting', text: chosen };
}

function createSpawnedItem(
  slotId: number,
  excludeTexts: Set<string>,
  initialMount: boolean
): SpawnedMarginItem {
  const item = pickRandomItem(excludeTexts);
  const [minDur, maxDur] = FLOATING_LEDGER_CONFIG.durationRangeSec;
  const durationSec = randomBetween(minDur, maxDur);
  const [minOp, maxOp] =
    item.kind === 'scripture'
      ? FLOATING_LEDGER_CONFIG.scriptureOpacityRange
      : FLOATING_LEDGER_CONFIG.accountingOpacityRange;

  const side: 'left' | 'right' = slotId % 2 === 0 ? 'left' : 'right';

  return {
    slotId,
    side,
    item,
    offsetPct: randomBetween(1, 3.5),
    startY: 16 + ((slotId * 23) % 68),
    driftX: side === 'left' ? randomBetween(-8, 8) : randomBetween(-8, 8),
    driftY: -randomBetween(44, 84),
    rotation: randomBetween(
      FLOATING_LEDGER_CONFIG.rotationRangeDeg[0],
      FLOATING_LEDGER_CONFIG.rotationRangeDeg[1]
    ),
    peakOpacity: randomBetween(minOp, maxOp),
    durationSec,
    delaySec: initialMount ? -randomBetween(0, durationSec * 0.6) : randomBetween(0, 2),
  };
}

interface FloatingLedgerBackgroundProps {
  heroRef: React.RefObject<HTMLElement | null>;
}

/**
 * Renders subtle accounting terms, numbers, and short Bible verses strictly
 * inside empty outer margins on wide viewports (>= 1280px).
 * Disabled on small screens and when prefers-reduced-motion is enabled.
 */
export const FloatingLedgerBackground: React.FC<FloatingLedgerBackgroundProps> = ({ heroRef }) => {
  const [items, setItems] = useState<SpawnedMarginItem[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const isTabHiddenRef = useRef(false);
  const isHeroOffscreenRef = useRef(false);

  const syncPausedState = () => {
    setIsPaused(isTabHiddenRef.current || isHeroOffscreenRef.current);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const motionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    const updateEnabled = () => {
      const reduced = Boolean(motionQuery?.matches);
      const wideEnough = window.innerWidth >= FLOATING_LEDGER_CONFIG.minViewportPx;
      setEnabled(!reduced && wideEnough);
    };

    updateEnabled();
    window.addEventListener('resize', updateEnabled);
    motionQuery?.addEventListener?.('change', updateEnabled);

    return () => {
      window.removeEventListener('resize', updateEnabled);
      motionQuery?.removeEventListener?.('change', updateEnabled);
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      return;
    }

    const used = new Set<string>();
    const initial: SpawnedMarginItem[] = [];
    for (let i = 0; i < FLOATING_LEDGER_CONFIG.desktopCount; i++) {
      const spawned = createSpawnedItem(i, used, true);
      used.add(spawned.item.text);
      initial.push(spawned);
    }
    setItems(initial);
  }, [enabled]);

  useEffect(() => {
    if (typeof document === 'undefined' || !enabled) return;

    const handleVisibility = () => {
      isTabHiddenRef.current = document.hidden;
      syncPausedState();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [enabled]);

  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined' || !enabled) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isHeroOffscreenRef.current = !entry.isIntersecting;
        syncPausedState();
      },
      { threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [heroRef, enabled]);

  if (!enabled || items.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="floating-ledger-margins pointer-events-none select-none absolute inset-0 overflow-hidden z-0 hidden xl:block"
    >
      {items.map((slot) => {
        const style: React.CSSProperties & Record<string, string | number> = {
          top: `${slot.startY}%`,
          ...(slot.side === 'left'
            ? { left: `${slot.offsetPct}%` }
            : { right: `${slot.offsetPct}%` }),
          '--fl-dx': `${slot.driftX.toFixed(1)}px`,
          '--fl-dy': `${slot.driftY.toFixed(1)}px`,
          '--fl-rot': `${slot.rotation.toFixed(2)}deg`,
          '--fl-opacity': slot.peakOpacity.toFixed(3),
          '--fl-dur': `${slot.durationSec.toFixed(1)}s`,
          '--fl-delay': `${slot.delaySec.toFixed(2)}s`,
          animationPlayState: isPaused ? 'paused' : 'running',
        };

        return (
          <div
            key={slot.slotId}
            className="floating-ledger-item max-w-[136px] text-[#C9D4F5]"
            style={style}
          >
            {slot.item.kind === 'scripture' ? (
              <div className="leading-snug">
                <p className="italic text-[12px]">{slot.item.text}</p>
                <p className="text-[11px] mt-0.5 not-italic opacity-80">
                  — {slot.item.reference}
                </p>
              </div>
            ) : (
              <span className="font-ui text-[13px] font-semibold tabular-nums tracking-tight whitespace-nowrap">
                {slot.item.text}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
};
