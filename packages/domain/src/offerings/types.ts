export type OfferingType = 'GENERAL_OFFERING' | 'SEED_FAITH' | string;

export type OfferingMethod =
  | 'COUNTED_CASH'
  | 'CASH'
  | 'MOMO'
  | 'BANK_TRANSFER'
  | 'CHEQUE';

export type OfferingSource = 'COUNTING_SHEET' | 'DIRECT_ENTRY';

export interface OfferingRecord {
  readonly id: string;
  readonly branchId: string;
  readonly churchId?: string;
  readonly countingSheetId: string | null;
  readonly sheetNumber?: string;
  readonly offeringType: OfferingType;
  readonly offeringCategoryId?: string;
  readonly offeringCategoryName?: string;
  readonly isRestricted?: boolean;
  readonly serviceType: string;
  readonly recordDate: string; // YYYY-MM-DD
  readonly fundId: string;
  readonly accountId: string; // Dynamic or 'acct-4020' | 'acct-4025'
  readonly amount: bigint; // Minor units (pesewas / cents); negative for reversals
  readonly currency: string; // 'GHS' | 'USD'
  readonly exchangeRate?: string;
  readonly method: OfferingMethod;
  readonly source: OfferingSource;
  readonly reference?: string;
  readonly journalEntryId?: string;
  readonly cashAccountId?: string;
  readonly notes?: string;
  readonly recordedBy: string;
  readonly isReversal?: boolean;
  readonly reversalOfId?: string;
  readonly createdAt: string;
}

export interface OfferingSummaryStats {
  readonly totalAllPesewas: bigint;
  readonly generalOfferingPesewas: bigint;
  readonly seedFaithPesewas: bigint;
  readonly unrestrictedPesewas: bigint;
  readonly restrictedPesewas: bigint;
  readonly totalEntriesCount: number;
  readonly generalOfferingCount: number;
  readonly seedFaithCount: number;
  readonly byCategory: readonly {
    readonly categoryId: string;
    readonly categoryName: string;
    readonly isRestricted: boolean;
    readonly totalPesewas: bigint;
    readonly count: number;
  }[];
  readonly byService: readonly {
    readonly serviceType: string;
    readonly generalOfferingPesewas: bigint;
    readonly seedFaithPesewas: bigint;
    readonly totalPesewas: bigint;
    readonly count: number;
    readonly dates: readonly string[];
  }[];
  readonly bySource: {
    readonly countingSheetPesewas: bigint;
    readonly directEntryPesewas: bigint;
  };
  readonly byMethod: readonly {
    readonly method: OfferingMethod;
    readonly totalPesewas: bigint;
    readonly count: number;
  }[];
}
