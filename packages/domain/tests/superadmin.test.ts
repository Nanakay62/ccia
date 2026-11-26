import { describe, it, expect } from 'vitest';
import {
  calculateLicenseRenewalExpiry,
  calculateSuperAdminSummaryMetrics,
  canSuperAdminPerform,
  deriveTenantLifecycleStatus,
  type ChurchTenant,
} from '../src/tenant/index.js';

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

describe('Super Admin License Math, Status Derivation & RBAC', () => {
  it('extends active licenses from their current expiry date', () => {
    const renewed = calculateLicenseRenewalExpiry(
      '2027-03-15T00:00:00.000Z',
      12,
      '2026-11-16T00:00:00.000Z'
    );
    expect(renewed).toBe('2028-03-15T00:00:00.000Z');
  });

  it('extends expired licenses from today (nowIso) rather than the past expiry date', () => {
    const renewed = calculateLicenseRenewalExpiry(
      '2026-01-01T00:00:00.000Z',
      12,
      '2026-11-16T00:00:00.000Z'
    );
    expect(renewed).toBe('2027-11-16T00:00:00.000Z');
  });

  it('derives ACTIVE, EXPIRING_SOON, READ_ONLY, SUSPENDED, and ARCHIVED accurately', () => {
    const now = '2026-11-16T00:00:00.000Z';

    expect(
      deriveTenantLifecycleStatus(makeChurch({ subscriptionExpiresAt: '2027-05-01T00:00:00.000Z' }), now).status
    ).toBe('ACTIVE');

    const expSoon = deriveTenantLifecycleStatus(
      makeChurch({ subscriptionExpiresAt: '2026-12-04T00:00:00.000Z' }),
      now
    );
    expect(expSoon.status).toBe('EXPIRING_SOON');
    expect(expSoon.daysRemaining).toBe(18);

    expect(
      deriveTenantLifecycleStatus(makeChurch({ subscriptionStatus: 'past_due' }), now).status
    ).toBe('READ_ONLY');

    expect(
      deriveTenantLifecycleStatus(makeChurch({ subscriptionStatus: 'suspended' }), now).status
    ).toBe('SUSPENDED');

    expect(
      deriveTenantLifecycleStatus(makeChurch({ isArchived: true, subscriptionStatus: 'archived' }), now).status
    ).toBe('ARCHIVED');
  });

  it('computes MRR in pesewas across active/expiring non-archived assemblies only', () => {
    const now = '2026-11-16T00:00:00.000Z';
    const churches: ChurchTenant[] = [
      makeChurch({ id: '1', subscriptionTier: 'single_assembly', subscriptionExpiresAt: '2027-05-01T00:00:00Z' }), // 25000
      makeChurch({ id: '2', subscriptionTier: 'multi_branch', subscriptionExpiresAt: '2026-11-28T00:00:00Z' }), // 18000 (expiring soon)
      makeChurch({ id: '3', subscriptionStatus: 'past_due', subscriptionExpiresAt: '2026-01-01T00:00:00Z' }), // 0
      makeChurch({ id: '4', subscriptionStatus: 'suspended' }), // 0
      makeChurch({ id: '5', isArchived: true, subscriptionStatus: 'archived' }), // excluded
    ];

    const summary = calculateSuperAdminSummaryMetrics(churches, undefined, now);
    expect(summary.totalChurches).toBe(4);
    expect(summary.activeCount).toBe(1);
    expect(summary.expiringSoonCount).toBe(1);
    expect(summary.readOnlyCount).toBe(1);
    expect(summary.suspendedCount).toBe(1);
    expect(summary.archivedCount).toBe(1);
    expect(summary.mrrPesewas).toBe(43000); // GHS 430.00
  });

  it('enforces owner, billing, and support super admin permissions', () => {
    expect(canSuperAdminPerform('owner', 'EXPIRE_SUSPEND_ARCHIVE')).toBe(true);
    expect(canSuperAdminPerform('billing', 'RENEW_BILLING')).toBe(true);
    expect(canSuperAdminPerform('billing', 'EXPIRE_SUSPEND_ARCHIVE')).toBe(false);
    expect(canSuperAdminPerform('support', 'RESET_USER_ACCESS')).toBe(true);
    expect(canSuperAdminPerform('support', 'RENEW_BILLING')).toBe(false);
  });
});
