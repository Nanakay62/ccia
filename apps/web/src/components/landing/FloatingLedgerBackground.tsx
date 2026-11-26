import React, { useEffect, useRef, useState } from 'react';
import {
  FLOATING_LEDGER_CONFIG,
  type FloatingPoolItem,
} from './floatingLedgerConfig.js';

interface SpawnedItem {
  readonly slotId: number;
  readonly item: FloatingPoolItem;
  readonly startX: number; // %
  readonly startY: number; // %
  readonly driftX: number; // px
  readonly driftY: number; // px (negative = upward)
  readonly rotation: number; // deg
  readonly peakOpacity: number;
  readonly durationSec: number;
  readonly delaySec: number;
  readonly blurPx: number;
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
): SpawnedItem {
  const item = pickRandomItem(excludeTexts);
  const [minDur, maxDur] = FLOATING_LEDGER_CONFIG.durationRangeSec;
  const durationSec = randomBetween(minDur, maxDur);
  const [minOp, maxOp] =
    item.kind === 'scripture'
      ? FLOATING_LEDGER_CONFIG.scriptureOpacityRange
      : FLOATING_LEDGER_CONFIG.accountingOpacityRange;

  // Bias drift upward & slightly diagonal with subtle horizontal variation
  const driftY = -randomBetween(60, 130);
  const driftX = randomBetween(-48, 48);

  return {
    slotId,
    item,
    startX: randomBetween(4, 88),
    startY: randomBetween(12, 92),
    driftX,
    driftY,
    rotation: randomBetween(
      FLOATING_LEDGER_CONFIG.rotationRangeDeg[0],
      FLOATING_LEDGER_CONFIG.rotationRangeDeg[1]
    ),
    peakOpacity: randomBetween(minOp, maxOp),
    durationSec,
    // Negative delay on initial mount distributes items smoothly mid-lifecycle
    delaySec: initialMount ? -randomBetween(0, durationSec * 0.6) : randomBetween(0, 2.5),
    blurPx: Math.random() < 0.35 ? randomBetween(0.4, FLOATING_LEDGER_CONFIG.blurRangePx[1]) : 0,
  };
}

interface FloatingLedgerBackgroundProps {
  heroRef: React.RefObject<HTMLElement | null>;
}

/**
 * Renders subtle, low-opacity floating accounting entries and short scriptures
 * behind the hero section only. Pure CSS keyframes + CSS custom properties.
 */
export const FloatingLedgerBackground: React.FC<FloatingLedgerBackgroundProps> = ({ heroRef }) => {
  const [items, setItems] = useState<SpawnedItem[]>([]);
  const [reducedMotion, setReducedMotion] = useState(false);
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

    const updateMotionPreference = () => {
      const prefersReduced = Boolean(motionQuery?.matches);
      setReducedMotion(prefersReduced);
      if (prefersReduced) {
        setItems([]);
        return;
      }

      const isMobile = window.innerWidth < FLOATING_LEDGER_CONFIG.mobileBreakpointPx;
      const targetCount = isMobile
        ? FLOATING_LEDGER_CONFIG.mobileCount
        : FLOATING_LEDGER_CONFIG.desktopCount;

      const used = new Set<string>();
      const spawned: SpawnedItem[] = [];
      for (let i = 0; i < targetCount; i++) {
        const entry = createSpawnedItem(i, used, true);
        used.add(entry.item.text);
        spawned.push(entry);
      }
      setItems(spawned);
    };

    updateMotionPreference();
    motionQuery?.addEventListener?.('change', updateMotionPreference);
    window.addEventListener('resize', updateMotionPreference, { passive: true });

    return () => {
      motionQuery?.removeEventListener?.('change', updateMotionPreference);
      window.removeEventListener('resize', updateMotionPreference);
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      isTabHiddenRef.current = document.hidden;
      syncPausedState();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  useEffect(() => {
    const target = heroRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isHeroOffscreenRef.current = !entry.isIntersecting;
        syncPausedState();
      },
      { threshold: 0.05 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [heroRef]);

  const handleCycleRespawn = (slotId: number) => {
    setItems((prev) => {
      const activeTexts = new Set(prev.map((p) => p.item.text));
      return prev.map((entry) =>
        entry.slotId === slotId ? createSpawnedItem(slotId, activeTexts, false) : entry
      );
    });
  };

  if (reducedMotion || items.length === 0) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="floating-ledger-mask pointer-events-none absolute inset-0 overflow-hidden z-0 select-none"
    >
      {items.map((entry) => {
        const style = {
          left: `${entry.startX}%`,
          top: `${entry.startY}%`,
          '--fl-dx': `${entry.driftX.toFixed(1)}px`,
          '--fl-dy': `${entry.driftY.toFixed(1)}px`,
          '--fl-rot': `${entry.rotation.toFixed(2)}deg`,
          '--fl-opacity': entry.peakOpacity.toFixed(3),
          '--fl-dur': `${entry.durationSec.toFixed(2)}s`,
          '--fl-delay': `${entry.delaySec.toFixed(2)}s`,
          filter: entry.blurPx > 0 ? `blur(${entry.blurPx.toFixed(2)}px)` : undefined,
          animationPlayState: isPaused ? 'paused' : 'running',
        } as React.CSSProperties;

        if (entry.item.kind === 'scripture') {
          return (
            <div
              key={`${entry.slotId}-${entry.item.text.slice(0, 12)}`}
              style={style}
              onAnimationIteration={() => handleCycleRespawn(entry.slotId)}
              className="floating-ledger-item max-w-[230px] font-serif italic text-[13px] sm:text-[15px] leading-snug text-[#1e3a8a] dark:text-slate-300"
            >
              <span>{entry.item.text}</span>
              <span className="block text-[10px] not-italic font-sans tracking-wide opacity-80 mt-0.5">
                {entry.item.reference}
              </span>
            </div>
          );
        }

        return (
          <div
            key={`${entry.slotId}-${entry.item.text}`}
            style={style}
            onAnimationIteration={() => handleCycleRespawn(entry.slotId)}
            className="floating-ledger-item font-sans tabular-nums text-[12px] sm:text-[13px] font-medium tracking-tight text-[#334155] dark:text-slate-300 whitespace-nowrap"
          >
            {entry.item.text}
          </div>
        );
      })}
    </div>
  );
};
