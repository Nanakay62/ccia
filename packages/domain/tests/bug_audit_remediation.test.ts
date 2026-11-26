import { describe, it, expect } from 'vitest';
import {
  createJournalEntry,
  generateIncomeExpenditureStatement,
  generateBalanceSheet,
  generateCashFlowSummary,
  validateVoucherFundBalance,
  calculateLicenseRenewalExpiry,
  deriveTenantLifecycleStatus,
  evaluateSubscriptionAccess,
  type Account,
  type Fund,
  type ChurchTenant,
} from '../src/index.js';

function makeChurch(overrides: Partial<ChurchTenant> = {}): ChurchTenant {
  return {
    id: 'c-1',
    name: 'Test Church',
    shortName: 'Test',
    slug: 'test-church',
    parentChurchId: null,
    subscriptionStatus: 'active',
    subscriptionTier: 'single_assembly',
    subscriptionExpiresAt: '2027-06-01T00:00:00.000Z',
    primaryColor: '#1E3A8A',
    currency: 'GHS',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Bug Audit Remediation Domain Tests (BUG-06, BUG-07, BUG-13, BUG-14, BUG-18)', () => {
  const BRANCH_ID = 'br-test-1';
  const accounts: Account[] = [
    { id: 'acct-1010', branchId: BRANCH_ID, code: '1010', name: 'Cash on Hand', type: 'Asset', currency: 'GHS', isBankOrCash: true, isActive: true },
    { id: 'acct-4010', branchId: BRANCH_ID, code: '4010', name: 'General Tithes', type: 'Income', currency: 'GHS', isBankOrCash: false, isActive: true },
    { id: 'acct-4020', branchId: BRANCH_ID, code: '4020', name: 'Building Offerings', type: 'Income', currency: 'GHS', isBankOrCash: false, isActive: true },
    { id: 'acct-5010', branchId: BRANCH_ID, code: '5010', name: 'Operating Expense', type: 'Expense', currency: 'GHS', isBankOrCash: false, isActive: true },
  ];
  const funds: Fund[] = [
    { id: 'fund-gen', branchId: BRANCH_ID, code: 'GEN', name: 'General Fund', type: 'Unrestricted', allowOverdraft: true, isActive: true },
    { id: 'fund-bld', branchId: BRANCH_ID, code: 'BLD', name: 'Building Fund', type: 'Restricted', allowOverdraft: false, isActive: true },
  ];

  it('BUG-06: filters multi-fund journal entry lines accurately by fundId across statements', () => {
    const multiFundEntry = createJournalEntry({
      id: 'je-multi-1',
      branchId: BRANCH_ID,
      documentNumber: 'JE-MULTI-001',
      entryDate: '2026-10-15',
      narration: 'Combined Sunday Cash Collection',
      createdBy: 'Treasurer',
      deviceId: 'DEV-01',
      lines: [
        { id: 'l1', accountId: 'acct-1010', fundId: 'fund-gen', originalCurrency: 'GHS', originalAmount: 100000n, exchangeRate: '1.0000', isDebit: true },
        { id: 'l2', accountId: 'acct-4010', fundId: 'fund-gen', originalCurrency: 'GHS', originalAmount: 100000n, exchangeRate: '1.0000', isDebit: false },
        { id: 'l3', accountId: 'acct-1010', fundId: 'fund-bld', originalCurrency: 'GHS', originalAmount: 250000n, exchangeRate: '1.0000', isDebit: true },
        { id: 'l4', accountId: 'acct-4020', fundId: 'fund-bld', originalCurrency: 'GHS', originalAmount: 250000n, exchangeRate: '1.0000', isDebit: false },
      ],
    });

    const genIe = generateIncomeExpenditureStatement({
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      entries: [multiFundEntry],
      accounts,
      funds,
      fundId: 'fund-gen',
    });
    expect(genIe.totalIncomePesewas).toBe(100000n);
    expect(genIe.fundBreakdown).toHaveLength(1);
    expect(genIe.fundBreakdown[0]!.fundId).toBe('fund-gen');

    const bldBs = generateBalanceSheet({
      asOfDate: '2026-10-31',
      entries: [multiFundEntry],
      accounts,
      funds,
      fundId: 'fund-bld',
    });
    expect(bldBs.totalAssetsPesewas).toBe(250000n);
    expect(bldBs.restrictedFundBalancesPesewas).toBe(250000n);

    const bldCf = generateCashFlowSummary({
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
      entries: [multiFundEntry],
      accounts,
      funds,
      fundId: 'fund-bld',
    });
    expect(bldCf.totalOperatingInflowsPesewas).toBe(250000n);
  });

  it('BUG-07: blocks payment voucher overdrawing a restricted fund unless Treasurer override is granted', () => {
    const blocked = validateVoucherFundBalance({
      fund: { id: 'fund-bld', name: 'Building Fund', type: 'Restricted', allowOverdraft: false },
      currentFundBalancePesewas: 50000n,
      grossAmountPesewas: 120000n,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.error).toMatch(/insufficient balance/i);

    const overridden = validateVoucherFundBalance({
      fund: { id: 'fund-bld', name: 'Building Fund', type: 'Restricted', allowOverdraft: false },
      currentFundBalancePesewas: 50000n,
      grossAmountPesewas: 120000n,
      treasurerOverride: { isOverridden: true, reason: 'Emergency roof repair', authorizedBy: 'Treasurer' },
    });
    expect(overridden.allowed).toBe(true);
  });

  it('BUG-13: keeps grace-period churches writable and derives EXPIRING_SOON consistently', () => {
    const now = '2026-11-10T00:00:00.000Z';
    const church = makeChurch({
      subscriptionExpiresAt: '2026-11-08T00:00:00.000Z',
      gracePeriodDays: 7,
    });

    const access = evaluateSubscriptionAccess(church, now);
    const derived = deriveTenantLifecycleStatus(church, now, 30);
    expect(access.canWrite).toBe(true);
    expect(access.isExpired).toBe(false);
    expect(derived.status).toBe('EXPIRING_SOON');

    // Past the 7-day grace window -> both block writes & derive READ_ONLY
    const afterGrace = '2026-11-16T00:00:00.000Z';
    expect(evaluateSubscriptionAccess(church, afterGrace).canWrite).toBe(false);
    expect(deriveTenantLifecycleStatus(church, afterGrace, 30).status).toBe('READ_ONLY');
  });

  it('BUG-14: cascades expired/suspended/archived HQ parent license status to child branch assemblies', () => {
    const now = '2026-11-16T00:00:00.000Z';
    const expiredHq = makeChurch({
      id: 'hq-1',
      name: 'Calvary HQ',
      subscriptionStatus: 'past_due',
      subscriptionExpiresAt: '2026-01-01T00:00:00.000Z',
    });
    const activeBranch = makeChurch({
      id: 'br-1',
      name: 'Calvary Tema Branch',
      parentChurchId: 'hq-1',
      subscriptionStatus: 'active',
      subscriptionExpiresAt: '2099-01-01T00:00:00.000Z',
    });

    const access = evaluateSubscriptionAccess(activeBranch, now, expiredHq);
    expect(access.canWrite).toBe(false);
    expect(access.isExpired).toBe(true);
    expect(access.bannerMessage).toMatch(/Headquarters/i);

    const derived = deriveTenantLifecycleStatus(activeBranch, now, 30, expiredHq);
    expect(derived.status).toBe('READ_ONLY');
  });

  it('BUG-18: clamps month-end and leap-day renewal expiries without rolling into the next month', () => {
    const jan31Plus1 = calculateLicenseRenewalExpiry(
      '2026-01-31T12:00:00.000Z',
      1,
      '2026-01-01T00:00:00.000Z'
    );
    expect(jan31Plus1).toBe('2026-02-28T12:00:00.000Z');

    const leapDayPlus12 = calculateLicenseRenewalExpiry(
      '2028-02-29T08:30:00.000Z',
      12,
      '2028-01-01T00:00:00.000Z'
    );
    expect(leapDayPlus12).toBe('2029-02-28T08:30:00.000Z');
  });
});
