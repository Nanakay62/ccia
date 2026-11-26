import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import {
  calculateOfferingSummary,
  createOfferingReversal,
  getAccountIdForOfferingType,
  OFFERING_TYPE_LABELS,
  type OfferingMethod,
  type OfferingRecord,
  type OfferingSummaryStats,
  type OfferingType,
} from '@church/domain';
import { useAuth } from './AuthContext.js';
import { useTenant } from './TenantContext.js';
import { useDemo } from './DemoContext.js';
import { useSync } from './SyncContext.js';
import { useLedger } from './LedgerContext.js';
import { useCashbook } from './CashbookContext.js';
import { useGiving } from './GivingContext.js';
import { loadFromStore, saveToStore } from '../utils/database.js';
import { logAuditEvent } from '../utils/auditLogger.js';

export interface DirectOfferingInput {
  offeringType: OfferingType;
  offeringCategoryId?: string;
  offeringCategoryName?: string;
  isRestricted?: boolean;
  serviceType: string;
  recordDate: string;
  amount: bigint;
  currency: 'GHS' | 'USD';
  exchangeRate?: string;
  method: 'CASH' | 'MOMO' | 'BANK_TRANSFER' | 'CHEQUE';
  cashAccountId: string;
  reference?: string;
  narration?: string;
}

export interface OfferingsContextType {
  records: OfferingRecord[];
  directRecords: OfferingRecord[];
  summary: OfferingSummaryStats;
  ledgerTotals: {
    generalOfferingGhs: bigint;
    seedFaithGhs: bigint;
  };
  recordDirectOffering: (input: DirectOfferingInput) => {
    record: OfferingRecord;
    receiptRef: string;
  };
  reverseDirectOffering: (recordId: string, reason: string) => OfferingRecord;
  logOfferingExport: (format: 'csv' | 'excel', count: number) => void;
}

const OfferingsContext = createContext<OfferingsContextType | undefined>(undefined);

export const OfferingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const { activeChurch, offeringCategories, assertWritable } = useTenant();
  const { isDemoMode, demoResetKey, markDemoChanged } = useDemo();
  const { enqueueItem } = useSync();
  const { accounts, funds, entries, reverseEntry } = useLedger();
  const { cashAccounts, recordReceipt } = useCashbook();
  const { countingSheets } = useGiving();

  const [directRecords, setDirectRecords] = useState<OfferingRecord[]>(() =>
    loadFromStore<OfferingRecord[]>('offering_records', isDemoMode, [], activeChurch.id)
  );

  useEffect(() => {
    setDirectRecords(loadFromStore<OfferingRecord[]>('offering_records', isDemoMode, [], activeChurch.id));
  }, [isDemoMode, demoResetKey, activeChurch.id]);

  const persistDirectRecords = useCallback(
    (next: OfferingRecord[]) => {
      setDirectRecords(next);
      saveToStore('offering_records', isDemoMode, next, activeChurch.id);
      if (isDemoMode) markDemoChanged();
    },
    [isDemoMode, markDemoChanged, activeChurch.id]
  );

  const safeEnqueue = useCallback(
    (entityType: string, entityId: string, action: string, payload: unknown) => {
      if (isDemoMode) return;
      enqueueItem({
        entityId,
        entityType: entityType as any,
        action: action as any,
        payload,
        deviceId: currentUser?.deviceId || 'DEV-WEB',
      });
    },
    [isDemoMode, enqueueItem, currentUser?.deviceId]
  );

  // Derive service offerings from signed/posted Counting Sheets dynamically across offering_categories
  const sheetRecords: OfferingRecord[] = useMemo(() => {
    const derived: OfferingRecord[] = [];
    for (const sheet of countingSheets) {
      for (const alloc of sheet.fundAllocations) {
        if (alloc.amountPesewas <= 0n) continue;
        // Skip Tithe allocations unless explicitly mapped as an offering stream if preferred; keep Tithe in Tithes subledger
        if (String(alloc.category).toLowerCase() === 'tithe' || String(alloc.category).toLowerCase() === 'tithes') {
          continue;
        }
        const matchedCat = offeringCategories.find(
          (c) =>
            (alloc.offeringCategoryId && c.id === alloc.offeringCategoryId) ||
            c.name.toLowerCase() === String(alloc.category).toLowerCase()
        );
        const offeringType: OfferingType =
          String(alloc.category).toLowerCase().includes('seed faith')
            ? 'SEED_FAITH'
            : String(alloc.category).toLowerCase().includes('general')
            ? 'GENERAL_OFFERING'
            : matchedCat?.id || String(alloc.category);

        derived.push({
          id: `off-cs-${sheet.id}-${matchedCat?.id || offeringType}`,
          branchId: sheet.branchId || activeChurch.id,
          churchId: sheet.churchId || activeChurch.id,
          countingSheetId: sheet.id,
          sheetNumber: sheet.sheetNumber,
          offeringType,
          offeringCategoryId: alloc.offeringCategoryId || matchedCat?.id,
          offeringCategoryName: matchedCat?.name || String(alloc.category),
          isRestricted: alloc.isRestricted ?? matchedCat?.isRestricted ?? false,
          serviceType: sheet.serviceType,
          recordDate: sheet.serviceDate,
          fundId: alloc.fundId,
          accountId: alloc.accountId || matchedCat?.linkedAccountId || getAccountIdForOfferingType(offeringType),
          amount: alloc.amountPesewas,
          currency: alloc.currency || 'GHS',
          method: (alloc.paymentMethod
            ? alloc.paymentMethod.toUpperCase()
            : 'COUNTED_CASH') as OfferingMethod,
          source: 'COUNTING_SHEET',
          reference: sheet.sheetNumber,
          journalEntryId: sheet.journalEntryId,
          notes: `Counted in service sheet ${sheet.sheetNumber}`,
          recordedBy: sheet.secondCounterName
            ? `${sheet.firstCounterName} & ${sheet.secondCounterName}`
            : sheet.firstCounterName,
          createdAt: sheet.secondSignedAt || sheet.firstSignedAt || `${sheet.serviceDate}T13:00:00Z`,
        });
      }
    }
    return derived;
  }, [countingSheets, offeringCategories, activeChurch.id]);

  const records = useMemo(() => {
    return [...directRecords, ...sheetRecords].sort((a, b) => {
      if (a.recordDate !== b.recordDate) {
        return b.recordDate.localeCompare(a.recordDate);
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [directRecords, sheetRecords]);

  const summary = useMemo(() => calculateOfferingSummary(records), [records]);

  const ledgerTotals = useMemo(() => {
    let generalOfferingGhs = 0n;
    let seedFaithGhs = 0n;
    for (const entry of entries) {
      for (const line of entry.lines) {
        if (line.accountId === 'acct-4020') {
          generalOfferingGhs += line.creditAmountGhs - line.debitAmountGhs;
        } else if (line.accountId === 'acct-4025') {
          seedFaithGhs += line.creditAmountGhs - line.debitAmountGhs;
        }
      }
    }
    return { generalOfferingGhs, seedFaithGhs };
  }, [entries]);

  const recordDirectOffering = useCallback(
    (input: DirectOfferingInput) => {
      assertWritable('Record direct offering');
      const matchedCat = offeringCategories.find(
        (c) =>
          (input.offeringCategoryId && c.id === input.offeringCategoryId) ||
          (input.offeringCategoryName && c.name.toLowerCase() === input.offeringCategoryName.toLowerCase()) ||
          c.id === input.offeringType
      );
      const targetCashAccount =
        cashAccounts.find((a) => a.id === input.cashAccountId) || cashAccounts[0]!;
      const targetFund =
        funds.find((f) => f.id === (matchedCat?.linkedFundId || 'fund-gen')) || funds[0]!;
      const targetAccountId =
        matchedCat?.linkedAccountId || getAccountIdForOfferingType(input.offeringType);
      const targetIncomeAcct =
        accounts.find((a) => a.id === targetAccountId) || accounts[0]!;
      const typeLabel =
        input.offeringCategoryName ||
        matchedCat?.name ||
        OFFERING_TYPE_LABELS[input.offeringType] ||
        input.offeringType;
      const refNum =
        input.reference?.trim() ||
        `OFF-${input.method.slice(0, 3)}-${Date.now().toString().slice(-4)}`;
      const cleanNarration =
        input.narration?.trim() ||
        `${typeLabel} (${input.serviceType}) via ${input.method.replace('_', ' ')}`;

      const { cashbookEntry } = recordReceipt({
        cashAccount: targetCashAccount,
        receivedFrom: `Congregation — ${typeLabel}`,
        fund: targetFund,
        incomeAccount: targetIncomeAcct,
        amount: input.amount,
        method: input.method as any,
        refNumber: refNum,
        narration: cleanNarration,
        entryDate: input.recordDate,
        exchangeRate: input.exchangeRate,
      });

      const newRecord: OfferingRecord = {
        id: `off-dir-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        branchId: currentUser?.branchId || activeChurch.id,
        churchId: activeChurch.id,
        countingSheetId: null,
        offeringType: input.offeringType,
        offeringCategoryId: input.offeringCategoryId || matchedCat?.id,
        offeringCategoryName: typeLabel,
        isRestricted: input.isRestricted ?? matchedCat?.isRestricted ?? false,
        serviceType: input.serviceType,
        recordDate: input.recordDate,
        fundId: targetFund.id,
        accountId: targetAccountId,
        amount: input.amount,
        currency: input.currency,
        exchangeRate: input.exchangeRate,
        method: input.method,
        source: 'DIRECT_ENTRY',
        reference: cashbookEntry.refNumber || refNum,
        journalEntryId: cashbookEntry.journalEntryId,
        cashAccountId: targetCashAccount.id,
        notes: cleanNarration,
        recordedBy: currentUser?.fullName || 'Finance Secretary',
        createdAt: new Date().toISOString(),
      };

      const next = [newRecord, ...directRecords];
      persistDirectRecords(next);
      safeEnqueue('offerings', newRecord.id, 'INSERT', {
        ...newRecord,
        amount: newRecord.amount.toString(),
      });

      logAuditEvent({
        action: 'RECORD_DIRECT_OFFERING',
        record: `${typeLabel} (${input.method})`,
        entityType: 'offerings',
        entityId: newRecord.id,
        userName: currentUser?.fullName || 'Treasurer',
        userRole: currentUser?.role,
        details: `Recorded ${typeLabel} of ${input.amount} minor units (${input.currency}) and posted cashbook receipt ${cashbookEntry.refNumber || cashbookEntry.id}.`,
      });

      return { record: newRecord, receiptRef: cashbookEntry.refNumber || cashbookEntry.id };
    },
    [
      cashAccounts,
      funds,
      accounts,
      recordReceipt,
      currentUser,
      directRecords,
      persistDirectRecords,
      safeEnqueue,
    ]
  );

  const reverseDirectOffering = useCallback(
    (recordId: string, reason: string) => {
      assertWritable('Reverse direct offering');
      const original = directRecords.find((r) => r.id === recordId);
      if (!original) {
        throw new Error(
          'Service offerings from Counting Sheets cannot be reversed here; reverse the originating journal entry in the General Ledger instead.'
        );
      }

      const alreadyReversed = directRecords.some((r) => r.reversalOfId === original.id);
      if (alreadyReversed) {
        throw new Error('This offering entry has already been reversed.');
      }

      let reversalJournalId: string | undefined;
      if (original.journalEntryId && entries.some((e) => e.id === original.journalEntryId)) {
        const reversalEntry = reverseEntry(original.journalEntryId, reason);
        reversalJournalId = reversalEntry.id;
      }

      const reversalRecord = createOfferingReversal(
        original,
        reason,
        currentUser?.fullName || 'Treasurer',
        reversalJournalId
      );

      const next = [reversalRecord, ...directRecords];
      persistDirectRecords(next);
      safeEnqueue('offerings', reversalRecord.id, 'INSERT', {
        ...reversalRecord,
        amount: reversalRecord.amount.toString(),
      });

      logAuditEvent({
        action: 'REVERSE_OFFERING_RECORD',
        record: `${OFFERING_TYPE_LABELS[original.offeringType]} (${original.id})`,
        entityType: 'offerings',
        entityId: reversalRecord.id,
        userName: currentUser?.fullName || 'Treasurer',
        userRole: currentUser?.role,
        details: `Reversed direct offering ${original.id}: ${reason}`,
      });

      return reversalRecord;
    },
    [assertWritable, directRecords, entries, reverseEntry, currentUser, persistDirectRecords, safeEnqueue]
  );

  const logOfferingExport = useCallback(
    (format: 'csv' | 'excel', count: number) => {
      logAuditEvent({
        action: 'EXPORT_OFFERINGS_SUMMARY',
        record: `${count} rows (${format.toUpperCase()})`,
        entityType: 'offerings',
        entityId: 'export',
        userName: currentUser?.fullName || 'User',
        userRole: currentUser?.role,
        details: `Exported ${count} offering summary rows as ${format.toUpperCase()}.`,
      });
    },
    [currentUser]
  );

  const value = useMemo<OfferingsContextType>(
    () => ({
      records,
      directRecords,
      summary,
      ledgerTotals,
      recordDirectOffering,
      reverseDirectOffering,
      logOfferingExport,
    }),
    [
      records,
      directRecords,
      summary,
      ledgerTotals,
      recordDirectOffering,
      reverseDirectOffering,
      logOfferingExport,
    ]
  );

  return <OfferingsContext.Provider value={value}>{children}</OfferingsContext.Provider>;
};

export const useOfferings = (): OfferingsContextType => {
  const ctx = useContext(OfferingsContext);
  if (!ctx) {
    return {
      records: [],
      directRecords: [],
      summary: calculateOfferingSummary([]),
      ledgerTotals: { generalOfferingGhs: 0n, seedFaithGhs: 0n },
      recordDirectOffering: () => ({ record: {} as OfferingRecord, receiptRef: '' }),
      reverseDirectOffering: () => ({} as OfferingRecord),
      logOfferingExport: () => {},
    };
  }
  return ctx;
};
