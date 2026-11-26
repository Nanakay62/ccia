import { describe, it, expect } from 'vitest';
import {
  calculateOfferingSummary,
  createOfferingReversal,
  generateJournalEntryFromCountingSheet,
  getAccountIdForOfferingType,
  hasPermission,
  type CountingSheet,
  type OfferingRecord,
} from '../index.js';

describe('Offerings (General Offering & Seed Faith)', () => {
  it('maps offering types to GL accounts 4020 and 4025', () => {
    expect(getAccountIdForOfferingType('GENERAL_OFFERING')).toBe('acct-4020');
    expect(getAccountIdForOfferingType('SEED_FAITH')).toBe('acct-4025');
  });

  it('posts CountingSheet General Offering (4020) and Seed Faith (4025) as balanced GL lines', () => {
    const sheet: CountingSheet = {
      id: 'cs-test-off',
      branchId: 'br-1',
      sheetNumber: 'CS-CNT-0099',
      serviceDate: '2026-10-25',
      serviceType: 'Sunday 1st Service',
      cashDenominationsGhs: [{ denomination: 100, count: 50 }],
      cashDenominationsUsd: [],
      cheques: [],
      momoTransactions: [],
      fundAllocations: [
        {
          fundId: 'fund-gen',
          fundName: 'General Fund',
          category: 'General Offering',
          amountPesewas: 320000n,
          currency: 'GHS',
        },
        {
          fundId: 'fund-gen',
          fundName: 'General Fund',
          category: 'Seed Faith',
          amountPesewas: 180000n,
          currency: 'GHS',
        },
      ],
      firstCounterId: 'u-c1',
      firstCounterName: 'Counter One',
      firstSignedAt: '2026-10-25T12:00:00Z',
      secondCounterId: 'u-c2',
      secondCounterName: 'Counter Two',
      secondSignedAt: '2026-10-25T12:05:00Z',
      status: 'POSTED',
      totalCashGhsPesewas: 500000n,
      totalCashUsdCents: 0n,
      totalChequesGhsPesewas: 0n,
      totalMomoGhsPesewas: 0n,
      grandTotalGhsPesewas: 500000n,
      grandTotalUsdCents: 0n,
    };

    const entry = generateJournalEntryFromCountingSheet({
      sheet,
      branchId: 'br-1',
      documentNumber: 'JE-CS-0099',
      createdBy: 'Counter One',
      deviceId: 'DEV-1',
    });

    expect(entry.totalDebitGhs).toBe(500000n);
    expect(entry.totalCreditGhs).toBe(500000n);

    const genLine = entry.lines.find((l) => l.accountId === 'acct-4020');
    const seedLine = entry.lines.find((l) => l.accountId === 'acct-4025');
    expect(genLine?.creditAmountGhs).toBe(320000n);
    expect(seedLine?.creditAmountGhs).toBe(180000n);
  });

  it('aggregates offering summary across services, channels, and reversals', () => {
    const baseRecords: OfferingRecord[] = [
      {
        id: 'off-1',
        branchId: 'br-1',
        countingSheetId: 'cs-1',
        sheetNumber: 'CS-01',
        offeringType: 'GENERAL_OFFERING',
        serviceType: 'Sunday 1st Service',
        recordDate: '2026-10-25',
        fundId: 'fund-gen',
        accountId: 'acct-4020',
        amount: 400000n,
        currency: 'GHS',
        method: 'COUNTED_CASH',
        source: 'COUNTING_SHEET',
        recordedBy: 'Counters',
        createdAt: '2026-10-25T13:00:00Z',
      },
      {
        id: 'off-2',
        branchId: 'br-1',
        countingSheetId: 'cs-1',
        sheetNumber: 'CS-01',
        offeringType: 'SEED_FAITH',
        serviceType: 'Sunday 1st Service',
        recordDate: '2026-10-25',
        fundId: 'fund-gen',
        accountId: 'acct-4025',
        amount: 200000n,
        currency: 'GHS',
        method: 'COUNTED_CASH',
        source: 'COUNTING_SHEET',
        recordedBy: 'Counters',
        createdAt: '2026-10-25T13:00:00Z',
      },
      {
        id: 'off-3',
        branchId: 'br-1',
        countingSheetId: null,
        offeringType: 'SEED_FAITH',
        serviceType: 'Midweek Service',
        recordDate: '2026-10-28',
        fundId: 'fund-gen',
        accountId: 'acct-4025',
        amount: 50000n,
        currency: 'GHS',
        method: 'MOMO',
        source: 'DIRECT_ENTRY',
        recordedBy: 'Finance Secretary',
        createdAt: '2026-10-28T20:00:00Z',
      },
    ];

    const rev = createOfferingReversal(baseRecords[2]!, 'Entered twice', 'Treasurer');
    const summary = calculateOfferingSummary([...baseRecords, rev]);

    expect(summary.generalOfferingPesewas).toBe(400000n);
    expect(summary.seedFaithPesewas).toBe(200000n);
    expect(summary.totalAllPesewas).toBe(600000n);
    expect(summary.bySource.countingSheetPesewas).toBe(600000n);
    expect(summary.bySource.directEntryPesewas).toBe(0n);
  });

  it('enforces offerings role permissions including Counter aggregate access', () => {
    expect(hasPermission('Counter', 'offerings:view_summary')).toBe(true);
    expect(hasPermission('Counter', 'offerings:record')).toBe(false);
    expect(hasPermission('Counter', 'offerings:reverse')).toBe(false);

    expect(hasPermission('Finance Secretary', 'offerings:view_summary')).toBe(false);
    expect(hasPermission('Finance Secretary', 'offerings:record')).toBe(false);
    expect(hasPermission('Finance Secretary', 'offerings:reverse')).toBe(false);

    expect(hasPermission('Treasurer', 'offerings:view_summary')).toBe(true);
    expect(hasPermission('Treasurer', 'offerings:record')).toBe(true);
    expect(hasPermission('Treasurer', 'offerings:reverse')).toBe(true);

    expect(hasPermission('Pastor / Elder', 'offerings:view_summary')).toBe(true);
    expect(hasPermission('Auditor', 'offerings:view_summary')).toBe(true);

    expect(hasPermission('Department Head', 'offerings:view_summary')).toBe(false);
    expect(hasPermission('Admin', 'offerings:view_summary')).toBe(false);
  });
});
