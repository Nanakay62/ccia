export interface ScriptureItem {
  readonly kind: 'scripture';
  readonly text: string;
  readonly reference: string;
}

export interface AccountingItem {
  readonly kind: 'accounting';
  readonly text: string;
}

export type FloatingPoolItem = ScriptureItem | AccountingItem;

/**
 * Configuration for subtle floating accounting terms, numbers, and Bible verses
 * rendered strictly inside empty outer margins on wide screens only.
 */
export const FLOATING_LEDGER_CONFIG = {
  desktopCount: 6,
  minViewportPx: 1280,
  durationRangeSec: [22, 38] as const,
  accountingOpacityRange: [0.08, 0.14] as const,
  scriptureOpacityRange: [0.09, 0.15] as const,
  scriptureProbability: 0.3,
  rotationRangeDeg: [-3, 3] as const,

  accountingTerms: [
    'GHS 1,250.00',
    'GHS 48,300.50',
    'GHS 7,450.75',
    'Tithes',
    'General offering',
    'Building fund',
    'Missions',
    'Cashbook',
    'Trial balance',
    'Debit = Credit',
    'Receipts',
    'Payment voucher',
    'Reconciled',
    'Audit trail',
    'Assets = Liabilities + Equity',
  ] as const,

  scriptures: [
    {
      text: '“Let all things be done decently and in order.”',
      reference: '1 Corinthians 14:40',
    },
    {
      text: '“Bring the whole tithe into the storehouse.”',
      reference: 'Malachi 3:10',
    },
    {
      text: '“Moreover it is required in stewards, that a man be found faithful.”',
      reference: '1 Corinthians 4:2',
    },
    {
      text: '“Honour the Lord with thy substance.”',
      reference: 'Proverbs 3:9',
    },
    {
      text: '“Whoever can be trusted with very little can also be trusted with much.”',
      reference: 'Luke 16:10',
    },
  ] as const,
} as const;
