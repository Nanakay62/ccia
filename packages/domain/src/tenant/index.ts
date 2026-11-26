export type SubscriptionStatus = 'active' | 'past_due' | 'suspended' | 'archived';

export type SubscriptionTier = 'single_assembly' | 'multi_branch';

export type SuperAdminRole = 'owner' | 'billing' | 'support';

export type DerivedTenantStatus =
  | 'ACTIVE'
  | 'EXPIRING_SOON'
  | 'READ_ONLY'
  | 'SUSPENDED'
  | 'ARCHIVED';

export type SubscriptionPaymentMethod =
  | 'momo'
  | 'bank_transfer'
  | 'cheque'
  | 'cash'
  | 'waived';

export const SUPER_ADMIN_PLATFORM_CONFIG = {
  singleAssemblyMonthlyPesewas: 25000, // GHS 250.00 / month (GHS 3,000.00 / year)
  multiBranchMonthlyPesewas: 18000, // GHS 180.00 / branch / month
  defaultTrialDays: 14,
  defaultGracePeriodDays: 7,
  expiringSoonDaysThreshold: 30,
  defaultReminderOffsetsDays: [30, 14, 7] as const,
  statusLabels: {
    ACTIVE: 'Active',
    EXPIRING_SOON: 'Expiring soon',
    READ_ONLY: 'Read-only',
    SUSPENDED: 'Suspended',
    ARCHIVED: 'Archived',
  } as Record<DerivedTenantStatus, string>,
  paymentMethodLabels: {
    momo: 'Mobile Money (MoMo)',
    bank_transfer: 'Bank Transfer',
    cheque: 'Cheque',
    cash: 'Cash',
    waived: 'Waived',
  } as Record<SubscriptionPaymentMethod, string>,
} as const;

export type TenantMembershipRole =
  | 'church_admin'
  | 'treasurer'
  | 'finance_secretary'
  | 'counter'
  | 'pastor_elder'
  | 'auditor'
  | 'department_head';

export type OnboardingPresetType = 'STANDARD' | 'CHARISMATIC' | 'CUSTOM';

export interface ChurchTenant {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly slug: string;
  readonly parentChurchId: string | null;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly subscriptionTier: SubscriptionTier;
  readonly subscriptionExpiresAt: string; // ISO string
  readonly logoUrl?: string | null;
  readonly primaryColor: string; // Hex e.g. #1E3A8A
  readonly reportHeaderText?: string;
  readonly address?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly taxRegNumber?: string;
  readonly currency: 'GHS';
  readonly isArchived?: boolean;
  readonly archivedAt?: string | null;
  readonly archivedReason?: string | null;
  readonly suspendedAt?: string | null;
  readonly suspendedReason?: string | null;
  readonly gracePeriodDays?: number;
  readonly lastActivityAt?: string | null;
  readonly primaryContactName?: string | null;
  readonly primaryContactEmail?: string | null;
  readonly primaryContactPhone?: string | null;
  readonly officersCount?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PublicChurchBranding {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly slug: string;
  readonly logoUrl?: string | null;
  readonly primaryColor: string;
  readonly reportHeaderText?: string;
}

export interface ChurchMembership {
  readonly id: string;
  readonly userId: string;
  readonly churchId: string;
  readonly role: TenantMembershipRole;
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface OfferingCategory {
  readonly id: string;
  readonly churchId: string;
  readonly name: string;
  readonly isRestricted: boolean;
  readonly hqRemittancePercent: number; // 0 to 100
  readonly linkedFundId?: string;
  readonly linkedAccountId?: string;
  readonly isActive: boolean;
  readonly sortOrder: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SuperAdminAuditLog {
  readonly id: string;
  readonly actorUserId: string;
  readonly actorName?: string;
  readonly churchId: string | null;
  readonly churchName?: string;
  readonly action: string;
  readonly entityType?: string;
  readonly entityId?: string;
  readonly reason?: string;
  readonly beforeState?: Record<string, unknown>;
  readonly afterState?: Record<string, unknown>;
  readonly ipAddress?: string;
  readonly userAgent?: string;
  readonly secondApprover?: string;
  readonly metadata: Record<string, unknown>;
  readonly createdAt: string;
}

export interface SubscriptionPaymentRecord {
  readonly id: string;
  readonly churchId: string;
  readonly churchName?: string;
  readonly idempotencyKey: string;
  readonly amountPesewas: number;
  readonly currency: 'GHS';
  readonly periodMonths: number;
  readonly paymentMethod: SubscriptionPaymentMethod;
  readonly paymentReference: string;
  readonly paymentDate: string; // YYYY-MM-DD
  readonly previousExpiresAt: string;
  readonly newExpiresAt: string;
  readonly notes?: string;
  readonly recordedBy: string;
  readonly recordedByName: string;
  readonly createdAt: string;
}

export interface ChurchSupportNote {
  readonly id: string;
  readonly churchId: string;
  readonly authorUserId: string;
  readonly authorName: string;
  readonly noteBody: string;
  readonly createdAt: string;
}

export interface PlatformPricingSettings {
  readonly singleAssemblyMonthlyPesewas: number;
  readonly multiBranchMonthlyPesewas: number;
  readonly trialDays: number;
  readonly gracePeriodDays: number;
  readonly reminderOffsetsDays: readonly number[];
  readonly updatedAt: string;
}

export interface PlatformAnnouncement {
  readonly id: string;
  readonly title: string;
  readonly message: string;
  readonly targetChurchId: string | null; // null = all churches
  readonly isActive: boolean;
  readonly createdByName: string;
  readonly createdAt: string;
}

export interface RenewalReminderRecord {
  readonly id: string;
  readonly churchId: string;
  readonly churchName: string;
  readonly offsetDays: number;
  readonly channel: 'manual' | 'whatsapp' | 'sms' | 'email';
  readonly recipient: string;
  readonly messagePreview: string;
  readonly sentByName: string;
  readonly sentAt: string;
}

export interface RenewalReminderAdapter {
  sendReminder(params: {
    churchId: string;
    recipient: string;
    message: string;
    offsetDays: number;
  }): Promise<{ delivered: boolean; providerId?: string }>;
}

export interface SubscriptionAccessEvaluation {
  readonly canRead: true;
  readonly canWrite: boolean;
  readonly isExpired: boolean;
  readonly status: SubscriptionStatus;
  readonly daysRemaining: number;
  readonly bannerMessage?: string;
}

/**
 * Evaluates whether a church tenant is allowed to perform write operations
 * (POST, PUT, DELETE) based on subscription status and expiry timestamp.
 * Expired or suspended churches retain read-only access to view and export history.
 */
export function evaluateSubscriptionAccess(
  church: Pick<ChurchTenant, 'subscriptionStatus' | 'subscriptionExpiresAt' | 'name' | 'isArchived' | 'gracePeriodDays'>,
  nowIso: string = new Date().toISOString(),
  parentChurch?: Pick<ChurchTenant, 'subscriptionStatus' | 'subscriptionExpiresAt' | 'name' | 'isArchived' | 'gracePeriodDays'> | null
): SubscriptionAccessEvaluation {
  const nowMs = new Date(nowIso).getTime();
  const expiresMs = new Date(church.subscriptionExpiresAt).getTime();
  const diffMs = expiresMs - nowMs;
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const graceMs = (church.gracePeriodDays ?? 0) * 24 * 60 * 60 * 1000;
  const isExpiredByDate = Number.isFinite(expiresMs) ? expiresMs + graceMs <= nowMs : false;
  const isBlockedStatus = church.subscriptionStatus !== 'active' || Boolean(church.isArchived);

  if (parentChurch) {
    const parentAccess = evaluateSubscriptionAccess(parentChurch, nowIso);
    if (!parentAccess.canWrite) {
      return {
        canRead: true,
        canWrite: false,
        isExpired: true,
        status: church.subscriptionStatus,
        daysRemaining: Math.min(0, daysRemaining),
        bannerMessage: `Headquarters (${parentChurch.name}) license is inactive or expired. ${church.name} is in Read-Only Mode — historical reports and exports remain available.`,
      };
    }
  }

  const isExpired = isExpiredByDate || isBlockedStatus;

  if (isExpired) {
    const reason = church.isArchived || church.subscriptionStatus === 'archived'
      ? 'Church workspace is archived.'
      : church.subscriptionStatus === 'suspended'
      ? 'Subscription is suspended.'
      : church.subscriptionStatus === 'past_due'
      ? 'Subscription is past due.'
      : 'Annual subscription license has expired.';
    return {
      canRead: true,
      canWrite: false,
      isExpired: true,
      status: church.subscriptionStatus,
      daysRemaining: Math.min(0, daysRemaining),
      bannerMessage: `${reason} ${church.name} is in Read-Only Mode — historical reports and exports remain available.`,
    };
  }

  return {
    canRead: true,
    canWrite: true,
    isExpired: false,
    status: church.subscriptionStatus,
    daysRemaining: Math.max(0, daysRemaining),
  };
}

/**
 * Derives the operator-facing lifecycle status for a church assembly.
 * Aligns grace period and HQ cascade rules with evaluateSubscriptionAccess.
 */
export function deriveTenantLifecycleStatus(
  church: Pick<ChurchTenant, 'subscriptionStatus' | 'subscriptionExpiresAt' | 'isArchived' | 'gracePeriodDays'>,
  nowIso: string = new Date().toISOString(),
  expiringThresholdDays: number = SUPER_ADMIN_PLATFORM_CONFIG.expiringSoonDaysThreshold,
  parentChurch?: Pick<ChurchTenant, 'subscriptionStatus' | 'subscriptionExpiresAt' | 'isArchived' | 'gracePeriodDays'> | null
): { status: DerivedTenantStatus; daysRemaining: number } {
  const nowMs = new Date(nowIso).getTime();
  const expiresMs = new Date(church.subscriptionExpiresAt).getTime();
  const daysRemaining = Math.ceil((expiresMs - nowMs) / (1000 * 60 * 60 * 24));
  const graceMs = (church.gracePeriodDays ?? 0) * 24 * 60 * 60 * 1000;
  const isExpiredWithGrace = !Number.isFinite(expiresMs) || expiresMs + graceMs <= nowMs;

  if (church.isArchived || church.subscriptionStatus === 'archived') {
    return { status: 'ARCHIVED', daysRemaining };
  }
  if (church.subscriptionStatus === 'suspended') {
    return { status: 'SUSPENDED', daysRemaining };
  }
  if (parentChurch) {
    const parentLifecycle = deriveTenantLifecycleStatus(parentChurch, nowIso, expiringThresholdDays);
    if (
      parentLifecycle.status === 'ARCHIVED' ||
      parentLifecycle.status === 'SUSPENDED' ||
      parentLifecycle.status === 'READ_ONLY'
    ) {
      return { status: 'READ_ONLY', daysRemaining: Math.min(0, daysRemaining) };
    }
  }
  if (church.subscriptionStatus === 'past_due' || isExpiredWithGrace) {
    return { status: 'READ_ONLY', daysRemaining: Math.min(0, daysRemaining) };
  }
  if (expiresMs <= nowMs) {
    // Inside grace window while subscriptionStatus === 'active': still writable, flagged EXPIRING_SOON
    const graceDaysLeft = Math.max(0, Math.ceil((expiresMs + graceMs - nowMs) / (1000 * 60 * 60 * 24)));
    return { status: 'EXPIRING_SOON', daysRemaining: graceDaysLeft };
  }
  if (daysRemaining <= expiringThresholdDays) {
    return { status: 'EXPIRING_SOON', daysRemaining };
  }
  return { status: 'ACTIVE', daysRemaining };
}

/**
 * Computes new license expiration timestamp on renewal:
 * - If the current license is still active (> now), extends from currentExpiresAt.
 * - If already expired (<= now), extends from now.
 * Clamps day-of-month to prevent short-month / leap-year overflow (e.g. Jan 31 + 1m -> Feb 28).
 */
export function calculateLicenseRenewalExpiry(
  currentExpiresAtIso: string,
  periodMonths: number,
  nowIso: string = new Date().toISOString()
): string {
  const safeMonths = Math.max(1, Math.round(periodMonths));
  const nowDate = new Date(nowIso);
  const currDate = new Date(currentExpiresAtIso);
  const baseDate =
    Number.isFinite(currDate.getTime()) && currDate.getTime() > nowDate.getTime()
      ? new Date(currDate.getTime())
      : new Date(nowDate.getTime());

  const origDay = baseDate.getUTCDate();
  baseDate.setUTCDate(1);
  baseDate.setUTCMonth(baseDate.getUTCMonth() + safeMonths);
  const maxDayInTargetMonth = new Date(
    Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth() + 1, 0)
  ).getUTCDate();
  baseDate.setUTCDate(Math.min(origDay, maxDayInTargetMonth));
  return baseDate.toISOString();
}

/**
 * Computes real-time Super Admin summary metrics and Monthly Recurring Revenue (pesewas)
 * from active / expiring-soon non-archived church licenses.
 */
export function calculateSuperAdminSummaryMetrics(
  churches: readonly ChurchTenant[],
  settings: Pick<PlatformPricingSettings, 'singleAssemblyMonthlyPesewas' | 'multiBranchMonthlyPesewas'> = SUPER_ADMIN_PLATFORM_CONFIG,
  nowIso: string = new Date().toISOString()
) {
  let activeCount = 0;
  let expiringSoonCount = 0;
  let readOnlyCount = 0;
  let suspendedCount = 0;
  let archivedCount = 0;
  let mrrPesewas = 0;

  for (const church of churches) {
    const parentChurch = church.parentChurchId
      ? churches.find((p) => p.id === church.parentChurchId) ?? null
      : null;
    const { status } = deriveTenantLifecycleStatus(
      church,
      nowIso,
      SUPER_ADMIN_PLATFORM_CONFIG.expiringSoonDaysThreshold,
      parentChurch
    );
    if (status === 'ARCHIVED') {
      archivedCount += 1;
      continue;
    }
    if (status === 'SUSPENDED') {
      suspendedCount += 1;
      continue;
    }
    if (status === 'READ_ONLY') {
      readOnlyCount += 1;
      continue;
    }
    if (status === 'EXPIRING_SOON') {
      expiringSoonCount += 1;
    } else {
      activeCount += 1;
    }

    mrrPesewas +=
      church.subscriptionTier === 'multi_branch'
        ? settings.multiBranchMonthlyPesewas
        : settings.singleAssemblyMonthlyPesewas;
  }

  return {
    totalChurches: churches.length - archivedCount,
    activeCount,
    expiringSoonCount,
    readOnlyCount,
    suspendedCount,
    archivedCount,
    mrrPesewas,
  };
}

export type SuperAdminAction =
  | 'VIEW'
  | 'PROVISION'
  | 'RENEW_BILLING'
  | 'EXPIRE_SUSPEND_ARCHIVE'
  | 'RESET_USER_ACCESS'
  | 'ADD_NOTE'
  | 'SETTINGS_ANNOUNCEMENTS';

export function canSuperAdminPerform(role: SuperAdminRole, action: SuperAdminAction): boolean {
  if (role === 'owner') return true;
  if (role === 'billing') {
    return action === 'VIEW' || action === 'RENEW_BILLING';
  }
  if (role === 'support') {
    return action === 'VIEW' || action === 'RESET_USER_ACCESS' || action === 'ADD_NOTE';
  }
  return false;
}

/**
 * Formats a UTC ISO timestamp in Africa/Accra timezone for display.
 */
export function formatAccraTimestamp(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Accra',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/**
 * Generates starter offering categories during church onboarding based on the
 * selected denominational preset template.
 */
export function generateOfferingPresetCategories(
  churchId: string,
  preset: OnboardingPresetType,
  nowIso: string = new Date().toISOString()
): OfferingCategory[] {
  const makeCat = (
    suffix: string,
    name: string,
    sortOrder: number,
    options?: {
      isRestricted?: boolean;
      hqRemittancePercent?: number;
      linkedFundId?: string;
      linkedAccountId?: string;
    }
  ): OfferingCategory => ({
    id: `cat-${churchId.slice(0, 8)}-${suffix}`,
    churchId,
    name,
    isRestricted: options?.isRestricted ?? false,
    hqRemittancePercent: options?.hqRemittancePercent ?? 0,
    linkedFundId: options?.linkedFundId ?? (options?.isRestricted ? 'fund-bld' : 'fund-gen'),
    linkedAccountId: options?.linkedAccountId ?? 'acct-4020',
    isActive: true,
    sortOrder,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  switch (preset) {
    case 'STANDARD':
      return [
        makeCat('tithes', 'Tithes', 1, { linkedAccountId: 'acct-4010' }),
        makeCat('general', 'General Offering', 2, { linkedAccountId: 'acct-4020' }),
      ];
    case 'CHARISMATIC':
      return [
        makeCat('tithes', 'Tithes', 1, { linkedAccountId: 'acct-4010' }),
        makeCat('general', 'General Offering', 2, { linkedAccountId: 'acct-4020' }),
        makeCat('seed-faith', 'Seed Faith', 3, { linkedAccountId: 'acct-4025' }),
        makeCat('first-fruit', 'First Fruit', 4, { linkedAccountId: 'acct-4030' }),
      ];
    case 'CUSTOM':
    default:
      return [];
  }
}

/**
 * Generates a URL-safe tenant slug from a church name.
 */
export function slugifyChurchName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Generates a compliant Web App Manifest object for a specific tenant church.
 */
export function buildTenantManifest(branding: PublicChurchBranding) {
  const primaryColor = branding.primaryColor || '#1E3A8A';
  const icon192 = branding.logoUrl || '/pwa-192x192.png';
  const icon512 = branding.logoUrl || '/pwa-512x512.png';

  return {
    name: branding.name,
    short_name: branding.shortName || branding.name.slice(0, 12),
    description: `${branding.name} — Offline-first church financial administration PWA`,
    start_url: `/c/${branding.slug}`,
    scope: '/',
    display: 'standalone',
    theme_color: primaryColor,
    background_color: '#ffffff',
    icons: [
      {
        src: icon192,
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: icon512,
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
