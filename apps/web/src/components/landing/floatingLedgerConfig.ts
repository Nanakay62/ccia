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
 * Editable configuration for the subtle hero floating background.
 * Tune item counts, duration, opacity, and content pools here.
 */
export const FLOATING_LEDGER_CONFIG = {
  desktopCount: 10, // 8–12 items on desktop
  mobileCount: 5, // 4–6 items on mobile
  mobileBreakpointPx: 768,
  durationRangeSec: [18, 38] as const,
  accountingOpacityRange: [0.05, 0.1] as const,
  scriptureOpacityRange: [0.06, 0.12] as const,
  scriptureProbability: 0.25, // ~1 scripture for every 3 accounting items
  rotationRangeDeg: [-6, 6] as const,
  blurRangePx: [0, 1.5] as const,

  accountingTerms: [
    // Amounts
    'GHS 1,250.00',
    'GHS 48,300.50',
    'GHS 320.00',
    'GHS 12,900.00',
    'GHS 7,450.75',
    // Terms
    'Tithes',
    'Offering',
    'Seed Faith',
    'First Fruits',
    'Building Fund',
    'Missions',
    'Cashbook',
    'Trial Balance ✓',
    'Debit',
    'Credit',
    'Dr',
    'Cr',
    'Receipts',
    'Voucher',
    'Reconciled',
    'Audit Trail',
    'HQ Remittance',
    // Formulas
    'Assets = Liabilities + Equity',
    'Dr = Cr',
    'Opening + Receipts − Payments = Closing',
    'WHT 7.5%',
    'Σ Offerings',
    '10% Remittance',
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
      text: '“Each of you should give what you have decided in your heart to give.”',
      reference: '2 Corinthians 9:7',
    },
    {
      text: '“Whoever can be trusted with very little can also be trusted with much.”',
      reference: 'Luke 16:10',
    },
    {
      text: '“Providing for honorable things, not only in the sight of the Lord, but also in the sight of men.”',
      reference: '2 Corinthians 8:21',
    },
    {
      text: '“For which of you, intending to build a tower, sitteth not down first, and counteth the cost?”',
      reference: 'Luke 14:28',
    },
  ] as const,
} as const;

/**
 * Editable TODO placeholders for production launch details.
 */
export const LANDING_PLACEHOLDERS = {
  // TODO: Replace with your production custom domain
  appDomain: 'ecclesiabooks.gh',
  // TODO: Replace with your official Ghana WhatsApp business number (e.g. 233240000000)
  whatsappHref: 'https://wa.me/233000000000?text=Hello%20EcclesiaBooks%20GH%2C%20we%20would%20like%20to%20discuss%20multi-branch%20church%20pricing.',
  whatsappDisplay: '+233 (0) 24 000 0000 (TODO)',
  // TODO: Replace with your support email
  supportEmail: 'hello@ecclesiabooks.gh',
  // TODO: Replace with hosted policy document routes
  privacyPolicyHref: '#privacy-placeholder',
  dataProtectionHref: '#data-protection-placeholder',
} as const;
