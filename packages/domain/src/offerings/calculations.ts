import type {
  OfferingMethod,
  OfferingRecord,
  OfferingSummaryStats,
  OfferingType,
} from './types.js';

export const OFFERING_TYPE_LABELS: Record<string, string> = {
  GENERAL_OFFERING: 'General Offering',
  SEED_FAITH: 'Seed Faith',
};

export const OFFERING_ACCOUNT_IDS: Record<string, string> = {
  GENERAL_OFFERING: 'acct-4020',
  SEED_FAITH: 'acct-4025',
};

export function getAccountIdForOfferingType(offeringType: OfferingType): string {
  return OFFERING_ACCOUNT_IDS[offeringType] || 'acct-4020';
}

export function getOfferingTypeLabel(offeringType: OfferingType, customName?: string): string {
  if (customName) return customName;
  return OFFERING_TYPE_LABELS[offeringType] || offeringType;
}

/**
 * Computes aggregate offering metrics across a filtered set of offering records.
 * Supports both legacy offering types and dynamic tenant offering_category_id records.
 * Reversal records carry negative amounts so net balances remain accurate.
 */
export function calculateOfferingSummary(
  records: readonly OfferingRecord[]
): OfferingSummaryStats {
  let totalAllPesewas = 0n;
  let generalOfferingPesewas = 0n;
  let seedFaithPesewas = 0n;
  let unrestrictedPesewas = 0n;
  let restrictedPesewas = 0n;
  let totalEntriesCount = 0;
  let generalOfferingCount = 0;
  let seedFaithCount = 0;
  let countingSheetPesewas = 0n;
  let directEntryPesewas = 0n;

  const categoryMap = new Map<
    string,
    { categoryName: string; isRestricted: boolean; totalPesewas: bigint; count: number }
  >();
  const serviceMap = new Map<
    string,
    {
      generalOfferingPesewas: bigint;
      seedFaithPesewas: bigint;
      totalPesewas: bigint;
      count: number;
      datesSet: Set<string>;
    }
  >();
  const methodMap = new Map<OfferingMethod, { totalPesewas: bigint; count: number }>();

  for (const r of records) {
    totalAllPesewas += r.amount;
    if (!r.isReversal) totalEntriesCount += 1;

    if (r.isRestricted) {
      restrictedPesewas += r.amount;
    } else {
      unrestrictedPesewas += r.amount;
    }

    if (r.offeringType === 'GENERAL_OFFERING') {
      generalOfferingPesewas += r.amount;
      if (!r.isReversal) generalOfferingCount += 1;
    } else if (r.offeringType === 'SEED_FAITH') {
      seedFaithPesewas += r.amount;
      if (!r.isReversal) seedFaithCount += 1;
    }

    const catId = r.offeringCategoryId || r.offeringType;
    const catName =
      r.offeringCategoryName || OFFERING_TYPE_LABELS[r.offeringType] || r.offeringType;
    const existingCat = categoryMap.get(catId) || {
      categoryName: catName,
      isRestricted: Boolean(r.isRestricted),
      totalPesewas: 0n,
      count: 0,
    };
    existingCat.totalPesewas += r.amount;
    if (!r.isReversal) existingCat.count += 1;
    categoryMap.set(catId, existingCat);

    if (r.source === 'COUNTING_SHEET') {
      countingSheetPesewas += r.amount;
    } else {
      directEntryPesewas += r.amount;
    }

    const existingService = serviceMap.get(r.serviceType) || {
      generalOfferingPesewas: 0n,
      seedFaithPesewas: 0n,
      totalPesewas: 0n,
      count: 0,
      datesSet: new Set<string>(),
    };
    existingService.totalPesewas += r.amount;
    if (r.offeringType === 'GENERAL_OFFERING') {
      existingService.generalOfferingPesewas += r.amount;
    } else if (r.offeringType === 'SEED_FAITH') {
      existingService.seedFaithPesewas += r.amount;
    }
    if (!r.isReversal) {
      existingService.count += 1;
      if (r.recordDate) existingService.datesSet.add(r.recordDate);
    } else if (existingService.datesSet.size === 0 && r.recordDate) {
      existingService.datesSet.add(r.recordDate);
    }
    serviceMap.set(r.serviceType, existingService);

    const existingMethod = methodMap.get(r.method) || { totalPesewas: 0n, count: 0 };
    existingMethod.totalPesewas += r.amount;
    if (!r.isReversal) existingMethod.count += 1;
    methodMap.set(r.method, existingMethod);
  }

  const byCategory = Array.from(categoryMap.entries())
    .map(([categoryId, data]) => ({
      categoryId,
      categoryName: data.categoryName,
      isRestricted: data.isRestricted,
      totalPesewas: data.totalPesewas,
      count: data.count,
    }))
    .sort((a, b) => Number(b.totalPesewas - a.totalPesewas));

  const byService = Array.from(serviceMap.entries())
    .map(([serviceType, data]) => ({
      serviceType,
      generalOfferingPesewas: data.generalOfferingPesewas,
      seedFaithPesewas: data.seedFaithPesewas,
      totalPesewas: data.totalPesewas,
      count: data.count,
      dates: Array.from(data.datesSet).sort(),
    }))
    .sort((a, b) => Number(b.totalPesewas - a.totalPesewas));

  const byMethod = Array.from(methodMap.entries())
    .map(([method, data]) => ({
      method,
      totalPesewas: data.totalPesewas,
      count: data.count,
    }))
    .sort((a, b) => Number(b.totalPesewas - a.totalPesewas));

  return {
    totalAllPesewas,
    generalOfferingPesewas,
    seedFaithPesewas,
    unrestrictedPesewas,
    restrictedPesewas,
    totalEntriesCount,
    generalOfferingCount,
    seedFaithCount,
    byCategory,
    byService,
    bySource: {
      countingSheetPesewas,
      directEntryPesewas,
    },
    byMethod,
  };
}

/**
 * Creates a non-destructive audit reversal entry for an erroneous direct offering record.
 */
export function createOfferingReversal(
  original: OfferingRecord,
  reason: string,
  reversedBy: string,
  journalEntryId?: string
): OfferingRecord {
  if (!reason.trim()) {
    throw new Error('A reason is required to reverse an offering record.');
  }
  if (original.isReversal) {
    throw new Error('Cannot reverse an offering reversal entry.');
  }
  if (original.amount <= 0n) {
    throw new Error('Only positive offering entries can be reversed.');
  }

  return {
    id: `off-rev-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    branchId: original.branchId,
    countingSheetId: original.countingSheetId,
    sheetNumber: original.sheetNumber,
    offeringType: original.offeringType,
    offeringCategoryId: original.offeringCategoryId,
    offeringCategoryName: original.offeringCategoryName,
    isRestricted: original.isRestricted,
    churchId: original.churchId,
    serviceType: original.serviceType,
    recordDate: new Date().toISOString().slice(0, 10),
    fundId: original.fundId,
    accountId: original.accountId,
    amount: -original.amount,
    currency: original.currency,
    exchangeRate: original.exchangeRate,
    method: original.method,
    source: original.source,
    reference: original.reference ? `REV-${original.reference}` : undefined,
    journalEntryId,
    cashAccountId: original.cashAccountId,
    notes: `Reversal of ${original.id}: ${reason.trim()}`,
    recordedBy: reversedBy,
    isReversal: true,
    reversalOfId: original.id,
    createdAt: new Date().toISOString(),
  };
}
