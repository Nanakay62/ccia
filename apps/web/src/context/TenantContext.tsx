import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import {
  buildTenantManifest,
  calculateLicenseRenewalExpiry,
  canSuperAdminPerform,
  evaluateSubscriptionAccess,
  generateOfferingPresetCategories,
  slugifyChurchName,
  SUPER_ADMIN_PLATFORM_CONFIG,
  type ChurchSupportNote,
  type ChurchTenant,
  type OfferingCategory,
  type OnboardingPresetType,
  type PlatformAnnouncement,
  type PlatformPricingSettings,
  type PublicChurchBranding,
  type RenewalReminderAdapter,
  type RenewalReminderRecord,
  type SubscriptionAccessEvaluation,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentRecord,
  type SubscriptionStatus,
  type SubscriptionTier,
  type SuperAdminAction,
  type SuperAdminAuditLog,
  type SuperAdminRole,
} from '@church/domain';
import { useAuth } from './AuthContext.js';
import { defaultChurchSettings } from '../config/churchSettings.js';
import {
  DEFAULT_CHURCH_ID,
  loadTenantOfflineItem,
  saveTenantOfflineItem,
} from '../utils/database.js';

const PLATFORM_CHURCHES_KEY = 'church_saas_churches_v1';
const PLATFORM_CATEGORIES_KEY = 'church_saas_offering_categories_v1';
const PLATFORM_AUDIT_LOGS_KEY = 'church_saas_superadmin_audit_logs_v1';
const PLATFORM_PAYMENTS_KEY = 'church_saas_subscription_payments_v1';
const PLATFORM_NOTES_KEY = 'church_saas_support_notes_v1';
const PLATFORM_SETTINGS_KEY = 'church_saas_platform_settings_v1';
const PLATFORM_ANNOUNCEMENTS_KEY = 'church_saas_announcements_v1';
const PLATFORM_REMINDERS_KEY = 'church_saas_reminders_v1';
const PLATFORM_OFFICERS_KEY = 'church_saas_officers_v2';
const SA_SESSION_KEY = 'church_saas_superadmin_session_v1';

const GRACE_HQ_ID = '00000000-0000-0000-0000-000000000010';
const GRACE_LEGON_ID = '00000000-0000-0000-0000-000000000002';
const EXPIRED_DEMO_ID = '00000000-0000-0000-0000-000000000003';

const NEXT_YEAR_ISO = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
const EXPIRING_SOON_ISO = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString();
const EXPIRED_ISO = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

export interface ManagedChurchOfficer {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: string;
  readonly team?: string;
  readonly isActive: boolean;
  readonly mfaEnrolled: boolean;
  readonly lastLoginAt: string;
  readonly devices?: readonly string[];
}

export interface SuperAdminSessionState {
  readonly active: boolean;
  readonly churchId: string | null;
  readonly reason: string | null;
  readonly startedAt: string | null;
}

// TODO: Replace with real SMS/WhatsApp provider adapter (e.g. Hubtel, Arkesel, Meta WhatsApp Cloud API)
const defaultReminderAdapter: RenewalReminderAdapter = {
  async sendReminder() {
    return { delivered: true, providerId: `manual-log-${Date.now()}` };
  },
};

export const INITIAL_CHURCHES: ChurchTenant[] = [
  {
    id: DEFAULT_CHURCH_ID,
    name: defaultChurchSettings.churchName,
    shortName: defaultChurchSettings.shortName,
    slug: 'calvary-crystal',
    parentChurchId: null,
    subscriptionStatus: 'active',
    subscriptionTier: 'single_assembly',
    subscriptionExpiresAt: NEXT_YEAR_ISO,
    logoUrl: null,
    primaryColor: '#1e4620',
    reportHeaderText: `${defaultChurchSettings.address} • Tel: ${defaultChurchSettings.phone} • ${defaultChurchSettings.email}`,
    address: defaultChurchSettings.address,
    phone: defaultChurchSettings.phone,
    email: defaultChurchSettings.email,
    taxRegNumber: defaultChurchSettings.taxRegNumber,
    currency: 'GHS',
    lastActivityAt: '2026-11-16T09:15:00Z',
    primaryContactName: "Agnes De'Graft Dickson",
    primaryContactEmail: 'agnes.dickson@calvarycrystal.org',
    primaryContactPhone: '+233 24 455 6677',
    officersCount: 6,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: GRACE_HQ_ID,
    name: 'Grace Assembly International (HQ)',
    shortName: 'Grace HQ',
    slug: 'grace-hq',
    parentChurchId: null,
    subscriptionStatus: 'active',
    subscriptionTier: 'multi_branch',
    subscriptionExpiresAt: NEXT_YEAR_ISO,
    logoUrl: null,
    primaryColor: '#1E3A8A',
    reportHeaderText: 'Plot 14 Independence Ave, Ridge, Accra • Tel: +233 30 277 8899',
    address: 'Plot 14 Independence Ave, Ridge, Accra, Ghana',
    phone: '+233 30 277 8899',
    email: 'hq@graceassembly.org',
    taxRegNumber: 'TIN: C0008812390',
    currency: 'GHS',
    lastActivityAt: '2026-11-15T18:40:00Z',
    primaryContactName: 'Rev. Emmanuel Addo',
    primaryContactEmail: 'hq@graceassembly.org',
    primaryContactPhone: '+233 30 277 8899',
    officersCount: 5,
    createdAt: '2026-02-01T00:00:00Z',
    updatedAt: '2026-02-01T00:00:00Z',
  },
  {
    id: GRACE_LEGON_ID,
    name: 'Grace Assembly — Legon Branch',
    shortName: 'Grace Legon',
    slug: 'grace-legon',
    parentChurchId: GRACE_HQ_ID,
    subscriptionStatus: 'active',
    subscriptionTier: 'multi_branch',
    subscriptionExpiresAt: EXPIRING_SOON_ISO,
    logoUrl: null,
    primaryColor: '#0f4c81',
    reportHeaderText: 'East Legon Boundary Rd, P.O. Box LG 212, Accra • Tel: +233 24 900 1122',
    address: 'East Legon Boundary Rd, P.O. Box LG 212, Accra, Ghana',
    phone: '+233 24 900 1122',
    email: 'legon@graceassembly.org',
    taxRegNumber: 'TIN: C0008812390-LG',
    currency: 'GHS',
    lastActivityAt: '2026-11-16T07:50:00Z',
    primaryContactName: 'Akosua Osei',
    primaryContactEmail: 'legon@graceassembly.org',
    primaryContactPhone: '+233 24 900 1122',
    officersCount: 4,
    createdAt: '2026-02-15T00:00:00Z',
    updatedAt: '2026-02-15T00:00:00Z',
  },
  {
    id: EXPIRED_DEMO_ID,
    name: 'Maranatha Chapel Tema (Expired License)',
    shortName: 'Maranatha Tema',
    slug: 'maranatha-tema',
    parentChurchId: null,
    subscriptionStatus: 'past_due',
    subscriptionTier: 'single_assembly',
    subscriptionExpiresAt: EXPIRED_ISO,
    logoUrl: null,
    primaryColor: '#7c2d12',
    reportHeaderText: 'Community 11, Tema, Ghana • Tel: +233 30 320 4411',
    address: 'Community 11, Tema, Ghana',
    phone: '+233 30 320 4411',
    email: 'accounts@maranathatema.org',
    currency: 'GHS',
    lastActivityAt: '2026-11-02T14:20:00Z',
    primaryContactName: 'Deacon Samuel Tetteh',
    primaryContactEmail: 'accounts@maranathatema.org',
    primaryContactPhone: '+233 30 320 4411',
    officersCount: 3,
    createdAt: '2025-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
  },
];

export const INITIAL_OFFERING_CATEGORIES: OfferingCategory[] = [
  {
    id: 'cat-calvary-tithes',
    churchId: DEFAULT_CHURCH_ID,
    name: 'Tithe',
    isRestricted: false,
    hqRemittancePercent: 10,
    linkedFundId: 'fund-gen',
    linkedAccountId: 'acct-4010',
    isActive: true,
    sortOrder: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-calvary-general',
    churchId: DEFAULT_CHURCH_ID,
    name: 'General Offering',
    isRestricted: false,
    hqRemittancePercent: 0,
    linkedFundId: 'fund-gen',
    linkedAccountId: 'acct-4020',
    isActive: true,
    sortOrder: 2,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-calvary-seed',
    churchId: DEFAULT_CHURCH_ID,
    name: 'Seed Faith',
    isRestricted: false,
    hqRemittancePercent: 0,
    linkedFundId: 'fund-gen',
    linkedAccountId: 'acct-4025',
    isActive: true,
    sortOrder: 3,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-calvary-building',
    churchId: DEFAULT_CHURCH_ID,
    name: 'Building Pledge',
    isRestricted: true,
    hqRemittancePercent: 0,
    linkedFundId: 'fund-bld',
    linkedAccountId: 'acct-4040',
    isActive: true,
    sortOrder: 4,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'cat-calvary-missions',
    churchId: DEFAULT_CHURCH_ID,
    name: 'Missions',
    isRestricted: true,
    hqRemittancePercent: 0,
    linkedFundId: 'fund-mis',
    linkedAccountId: 'acct-4030',
    isActive: true,
    sortOrder: 5,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  ...generateOfferingPresetCategories(GRACE_HQ_ID, 'CHARISMATIC'),
  ...generateOfferingPresetCategories(GRACE_LEGON_ID, 'CHARISMATIC').map((c) => ({
    ...c,
    hqRemittancePercent: c.name === 'Tithes' ? 15 : c.hqRemittancePercent,
  })),
  ...generateOfferingPresetCategories(EXPIRED_DEMO_ID, 'STANDARD'),
];

const INITIAL_AUDIT_LOGS: SuperAdminAuditLog[] = [
  {
    id: 'sa-log-1',
    actorUserId: 'user-0009-superadmin',
    actorName: 'Platform Owner (Super Admin)',
    churchId: GRACE_LEGON_ID,
    churchName: 'Grace Assembly — Legon Branch',
    action: 'PROVISION_CHURCH_BRANCH',
    entityType: 'churches',
    entityId: GRACE_LEGON_ID,
    reason: 'New branch assembly onboarded under Grace Assembly International HQ',
    afterState: { subscriptionStatus: 'active', preset: 'CHARISMATIC' },
    metadata: { preset: 'CHARISMATIC', parentChurchId: GRACE_HQ_ID },
    createdAt: '2026-02-15T09:00:00Z',
  },
  {
    id: 'sa-log-2',
    actorUserId: 'user-0009-superadmin',
    actorName: 'Platform Owner (Super Admin)',
    churchId: EXPIRED_DEMO_ID,
    churchName: 'Maranatha Chapel Tema (Expired License)',
    action: 'SUBSCRIPTION_PAST_DUE',
    entityType: 'churches',
    entityId: EXPIRED_DEMO_ID,
    reason: 'Annual renewal overdue past 7-day grace period; switched to read-only access',
    beforeState: { subscriptionStatus: 'active' },
    afterState: { subscriptionStatus: 'past_due' },
    metadata: { reason: 'Annual renewal overdue; switched to read-only access' },
    createdAt: '2026-11-06T00:00:00Z',
  },
];

const INITIAL_PAYMENTS: SubscriptionPaymentRecord[] = [
  {
    id: 'pay-calvary-2026',
    churchId: DEFAULT_CHURCH_ID,
    churchName: defaultChurchSettings.churchName,
    idempotencyKey: 'seed-calvary-2026',
    amountPesewas: 300000, // GHS 3,000.00
    currency: 'GHS',
    periodMonths: 12,
    paymentMethod: 'bank_transfer',
    paymentReference: 'GCB-TR-998120',
    paymentDate: '2026-01-05',
    previousExpiresAt: '2026-01-01T00:00:00Z',
    newExpiresAt: NEXT_YEAR_ISO,
    notes: 'Annual Single Assembly subscription settled via GCB Bank.',
    recordedBy: 'user-0009-superadmin',
    recordedByName: 'Platform Owner (Super Admin)',
    createdAt: '2026-01-05T10:15:00Z',
  },
  {
    id: 'pay-grace-hq-2026',
    churchId: GRACE_HQ_ID,
    churchName: 'Grace Assembly International (HQ)',
    idempotencyKey: 'seed-grace-hq-2026',
    amountPesewas: 216000, // GHS 2,160.00
    currency: 'GHS',
    periodMonths: 12,
    paymentMethod: 'momo',
    paymentReference: 'MTN-MOMO-4471209',
    paymentDate: '2026-02-01',
    previousExpiresAt: '2026-02-01T00:00:00Z',
    newExpiresAt: NEXT_YEAR_ISO,
    notes: 'Headquarters annual branch seat.',
    recordedBy: 'user-0009-superadmin',
    recordedByName: 'Platform Owner (Super Admin)',
    createdAt: '2026-02-01T11:30:00Z',
  },
];

const INITIAL_SUPPORT_NOTES: ChurchSupportNote[] = [
  {
    id: 'note-1',
    churchId: GRACE_LEGON_ID,
    authorUserId: 'user-0009-superadmin',
    authorName: 'Platform Owner (Super Admin)',
    noteBody: 'Treasurer confirmed annual renewal cheque will clear before month-end.',
    createdAt: '2026-11-12T14:20:00Z',
  },
];

const INITIAL_PLATFORM_SETTINGS: PlatformPricingSettings = {
  singleAssemblyMonthlyPesewas: SUPER_ADMIN_PLATFORM_CONFIG.singleAssemblyMonthlyPesewas,
  multiBranchMonthlyPesewas: SUPER_ADMIN_PLATFORM_CONFIG.multiBranchMonthlyPesewas,
  trialDays: SUPER_ADMIN_PLATFORM_CONFIG.defaultTrialDays,
  gracePeriodDays: SUPER_ADMIN_PLATFORM_CONFIG.defaultGracePeriodDays,
  reminderOffsetsDays: [...SUPER_ADMIN_PLATFORM_CONFIG.defaultReminderOffsetsDays],
  updatedAt: '2026-01-01T00:00:00Z',
};

const INITIAL_OFFICERS_BY_CHURCH: Record<string, ManagedChurchOfficer[]> = {
  [DEFAULT_CHURCH_ID]: [
    {
      id: 'user-0001-treasurer',
      fullName: "Agnes De'Graft Dickson",
      email: 'agnes.dickson@calvarycrystal.org',
      role: 'Treasurer',
      team: 'Finance & Accounting (Chief Accountant)',
      isActive: true,
      mfaEnrolled: true,
      lastLoginAt: '2026-11-16T08:15:00Z',
      devices: ['DEV-TR-01'],
    },
    {
      id: 'user-0005-pastor',
      fullName: 'Bishop Emmanuel Dankyi Anane',
      email: 'bishop.anane@calvarycrystal.org',
      role: 'Pastor / Elder',
      team: 'Executive Leadership (The Bishop)',
      isActive: true,
      mfaEnrolled: true,
      lastLoginAt: '2026-11-15T18:20:00Z',
      devices: ['DEV-PE-01'],
    },
    {
      id: 'user-0002-finsec',
      fullName: 'Rev. Diana',
      email: 'rev.diana@calvarycrystal.org',
      role: 'Finance Secretary',
      team: 'Administration & Voucher Prep',
      isActive: true,
      mfaEnrolled: true,
      lastLoginAt: '2026-11-15T16:30:00Z',
      devices: ['DEV-FS-01'],
    },
    {
      id: 'user-0003-counter1',
      fullName: 'Andrew Boafo Afari',
      email: 'andrew.afari@calvarycrystal.org',
      role: 'Counter',
      team: 'Counting Team',
      isActive: true,
      mfaEnrolled: false,
      lastLoginAt: '2026-11-15T12:10:00Z',
      devices: ['DEV-CS-01'],
    },
    {
      id: 'user-0004-counter2',
      fullName: 'Mrs. Verity Boafo Afari',
      email: 'verity.afari@calvarycrystal.org',
      role: 'Counter',
      team: 'Counting Team',
      isActive: true,
      mfaEnrolled: false,
      lastLoginAt: '2026-11-15T12:10:00Z',
      devices: ['DEV-CS-02'],
    },
    {
      id: 'user-0009-counter3',
      fullName: 'Mrs. Dora Annan',
      email: 'dora.annan@calvarycrystal.org',
      role: 'Counter',
      team: 'Counting Team',
      isActive: true,
      mfaEnrolled: false,
      lastLoginAt: '2026-11-15T12:10:00Z',
      devices: ['DEV-CS-03'],
    },
  ],
  [GRACE_HQ_ID]: [
    { id: 'gr-hq-1', fullName: 'Rev. Emmanuel Addo', email: 'hq@graceassembly.org', role: 'Pastor / Elder', isActive: true, mfaEnrolled: true, lastLoginAt: '2026-11-15T18:40:00Z' },
  ],
  [GRACE_LEGON_ID]: [
    { id: 'gr-lg-1', fullName: 'Akosua Osei', email: 'legon@graceassembly.org', role: 'Treasurer', isActive: true, mfaEnrolled: true, lastLoginAt: '2026-11-16T07:50:00Z' },
  ],
  [EXPIRED_DEMO_ID]: [
    { id: 'mt-1', fullName: 'Deacon Samuel Tetteh', email: 'accounts@maranathatema.org', role: 'Treasurer', isActive: true, mfaEnrolled: false, lastLoginAt: '2026-11-02T14:20:00Z' },
  ],
};

export interface ProvisionChurchInput {
  name: string;
  shortName: string;
  slug?: string;
  parentChurchId?: string | null;
  subscriptionTier: SubscriptionTier;
  preset: OnboardingPresetType;
  primaryColor?: string;
  logoUrl?: string | null;
  reportHeaderText?: string;
  adminEmail?: string;
  adminPassword?: string;
  confirmPassword?: string;
  requireStrongPassword?: boolean;
}

export interface RecordLicenseRenewalInput {
  churchId: string;
  idempotencyKey: string;
  periodMonths: number;
  amountPesewas: number;
  paymentMethod: SubscriptionPaymentMethod;
  paymentReference: string;
  paymentDate: string;
  notes?: string;
}

export interface TenantContextType {
  churches: ChurchTenant[];
  activeChurch: ChurchTenant;
  activeChurchId: string;
  offeringCategories: OfferingCategory[];
  activeOfferingCategories: OfferingCategory[];
  allCategories: OfferingCategory[];
  cachedLogoDataUrl: string | null;
  subscriptionAccess: SubscriptionAccessEvaluation;
  auditLogs: SuperAdminAuditLog[];
  payments: SubscriptionPaymentRecord[];
  supportNotes: ChurchSupportNote[];
  platformSettings: PlatformPricingSettings;
  announcements: PlatformAnnouncement[];
  remindersLog: RenewalReminderRecord[];
  churchOfficers: Record<string, ManagedChurchOfficer[]>;
  superAdminRole: SuperAdminRole;
  setSuperAdminRole: (role: SuperAdminRole) => void;
  superAdminSession: SuperAdminSessionState;
  canPerformSuperAdminAction: (action: SuperAdminAction) => boolean;
  previewSlug: string | null;
  setPreviewSlug: (slug: string | null) => void;
  getPublicBrandingBySlug: (slug: string) => PublicChurchBranding | null;
  assertWritable: (actionLabel?: string) => void;
  provisionChurch: (input: ProvisionChurchInput) => ChurchTenant;
  updateChurchBranding: (
    churchId: string,
    patch: Partial<Pick<ChurchTenant, 'name' | 'shortName' | 'slug' | 'logoUrl' | 'primaryColor' | 'reportHeaderText' | 'address' | 'phone' | 'email' | 'primaryContactName' | 'primaryContactEmail' | 'primaryContactPhone'>>
  ) => void;
  updateChurchSubscription: (
    churchId: string,
    status: SubscriptionStatus,
    expiresAt: string
  ) => void;
  renewChurchLicense: (churchId: string, years?: number) => void;
  recordLicenseRenewalPayment: (input: RecordLicenseRenewalInput) => SubscriptionPaymentRecord;
  expireChurchImmediately: (churchId: string, reason: string, slugConfirm: string, secondApprover?: string) => void;
  suspendChurch: (churchId: string, reason: string) => void;
  reactivateChurch: (churchId: string, reason: string) => void;
  archiveChurch: (churchId: string, reason: string, slugConfirm: string, secondApprover?: string) => void;
  restoreArchivedChurch: (churchId: string, reason: string) => void;
  removeChurch: (churchId: string, reason: string, slugConfirm: string, secondApprover?: string) => void;
  toggleChurchOfficerAccess: (churchId: string, officerId: string, reason: string) => void;
  resetChurchOfficerMfa: (churchId: string, officerId: string, reason: string) => void;
  addChurchTeamMember: (params: {
    churchId?: string;
    fullName: string;
    email: string;
    role: string;
    team: string;
  }) => ManagedChurchOfficer;
  updateChurchTeamMemberRole: (
    officerId: string,
    newRole: string,
    newTeam?: string,
    reason?: string
  ) => void;
  toggleChurchTeamMemberActive: (officerId: string) => void;
  addChurchSupportNote: (churchId: string, noteBody: string) => void;
  updatePlatformSettings: (patch: Partial<PlatformPricingSettings>, reason?: string) => void;
  publishAnnouncement: (input: { title: string; message: string; targetChurchId: string | null }) => void;
  dismissAnnouncement: (id: string) => void;
  sendRenewalReminder: (churchId: string, offsetDays: number) => Promise<RenewalReminderRecord>;
  enterChurchAsSuperAdmin: (churchId: string, reason: string) => void;
  exitSuperAdminSession: () => void;
  addOfferingCategory: (input: {
    name: string;
    isRestricted: boolean;
    hqRemittancePercent?: number;
    linkedFundId?: string;
    linkedAccountId?: string;
  }) => OfferingCategory;
  updateOfferingCategory: (
    id: string,
    patch: Partial<Pick<OfferingCategory, 'name' | 'isRestricted' | 'hqRemittancePercent' | 'isActive' | 'sortOrder' | 'linkedFundId' | 'linkedAccountId'>>
  ) => void;
  toggleOfferingCategoryActive: (id: string) => void;
  reorderOfferingCategory: (id: string, direction: 'up' | 'down') => void;
  applyOfferingPreset: (churchId: string, preset: OnboardingPresetType) => void;
  logPlatformAction: (
    action: string,
    churchId: string | null,
    metadata?: Record<string, unknown>,
    details?: { reason?: string; beforeState?: Record<string, unknown>; afterState?: Record<string, unknown>; secondApprover?: string }
  ) => void;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

function readPlatformJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writePlatformJson<T>(key: string, val: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {}
}

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();

  const [churches, setChurches] = useState<ChurchTenant[]>(() =>
    readPlatformJson<ChurchTenant[]>(PLATFORM_CHURCHES_KEY, INITIAL_CHURCHES)
  );
  const [allCategories, setAllCategories] = useState<OfferingCategory[]>(() =>
    readPlatformJson<OfferingCategory[]>(PLATFORM_CATEGORIES_KEY, INITIAL_OFFERING_CATEGORIES)
  );
  const [auditLogs, setAuditLogs] = useState<SuperAdminAuditLog[]>(() =>
    readPlatformJson<SuperAdminAuditLog[]>(PLATFORM_AUDIT_LOGS_KEY, INITIAL_AUDIT_LOGS)
  );
  const [payments, setPayments] = useState<SubscriptionPaymentRecord[]>(() =>
    readPlatformJson<SubscriptionPaymentRecord[]>(PLATFORM_PAYMENTS_KEY, INITIAL_PAYMENTS)
  );
  const [supportNotes, setSupportNotes] = useState<ChurchSupportNote[]>(() =>
    readPlatformJson<ChurchSupportNote[]>(PLATFORM_NOTES_KEY, INITIAL_SUPPORT_NOTES)
  );
  const [platformSettings, setPlatformSettings] = useState<PlatformPricingSettings>(() =>
    readPlatformJson<PlatformPricingSettings>(PLATFORM_SETTINGS_KEY, INITIAL_PLATFORM_SETTINGS)
  );
  const [announcements, setAnnouncements] = useState<PlatformAnnouncement[]>(() =>
    readPlatformJson<PlatformAnnouncement[]>(PLATFORM_ANNOUNCEMENTS_KEY, [])
  );
  const [remindersLog, setRemindersLog] = useState<RenewalReminderRecord[]>(() =>
    readPlatformJson<RenewalReminderRecord[]>(PLATFORM_REMINDERS_KEY, [])
  );
  const [churchOfficers, setChurchOfficers] = useState<Record<string, ManagedChurchOfficer[]>>(() =>
    readPlatformJson<Record<string, ManagedChurchOfficer[]>>(PLATFORM_OFFICERS_KEY, INITIAL_OFFICERS_BY_CHURCH)
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!window.localStorage.getItem(PLATFORM_OFFICERS_KEY)) {
      writePlatformJson(PLATFORM_OFFICERS_KEY, INITIAL_OFFICERS_BY_CHURCH);
    }
  }, []);
  const [superAdminRole, setSuperAdminRole] = useState<SuperAdminRole>('owner');
  const [superAdminSession, setSuperAdminSession] = useState<SuperAdminSessionState>(() =>
    readPlatformJson<SuperAdminSessionState>(SA_SESSION_KEY, {
      active: false,
      churchId: null,
      reason: null,
      startedAt: null,
    })
  );
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);
  const [cachedLogoDataUrl, setCachedLogoDataUrl] = useState<string | null>(null);

  const persistChurches = useCallback(
    (nextOrUpdater: ChurchTenant[] | ((prev: ChurchTenant[]) => ChurchTenant[])) => {
      setChurches((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        writePlatformJson(PLATFORM_CHURCHES_KEY, next);
        return next;
      });
    },
    []
  );

  const persistCategories = useCallback(
    (nextOrUpdater: OfferingCategory[] | ((prev: OfferingCategory[]) => OfferingCategory[])) => {
      setAllCategories((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        writePlatformJson(PLATFORM_CATEGORIES_KEY, next);
        return next;
      });
    },
    []
  );

  const persistAuditLogs = useCallback(
    (nextOrUpdater: SuperAdminAuditLog[] | ((prev: SuperAdminAuditLog[]) => SuperAdminAuditLog[])) => {
      setAuditLogs((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        writePlatformJson(PLATFORM_AUDIT_LOGS_KEY, next);
        return next;
      });
    },
    []
  );

  const activeChurch = useMemo(() => {
    if (previewSlug) {
      const bySlug = churches.find((c) => c.slug.toLowerCase() === previewSlug.toLowerCase());
      if (bySlug) return bySlug;
    }
    const targetId = currentUser.churchId || currentUser.branchId || DEFAULT_CHURCH_ID;
    return churches.find((c) => c.id === targetId) || churches[0] || INITIAL_CHURCHES[0]!;
  }, [churches, currentUser.churchId, currentUser.branchId, previewSlug]);

  // Cache tenant logo as Base64/DataURL inside tenant-namespaced IndexedDB (`cashbook_offline_<church_id>`)
  useEffect(() => {
    let cancelled = false;
    const cacheLogo = async () => {
      const cached = await loadTenantOfflineItem<string | null>(
        activeChurch.id,
        'cached_branding_logo',
        null
      );
      if (!cancelled && cached) {
        setCachedLogoDataUrl(cached);
      }

      if (!activeChurch.logoUrl) {
        if (!cancelled && !cached) setCachedLogoDataUrl(null);
        return;
      }

      if (activeChurch.logoUrl.startsWith('data:')) {
        await saveTenantOfflineItem(activeChurch.id, 'cached_branding_logo', activeChurch.logoUrl);
        if (!cancelled) setCachedLogoDataUrl(activeChurch.logoUrl);
        return;
      }

      try {
        const res = await fetch(activeChurch.logoUrl);
        if (res.ok) {
          const blob = await res.blob();
          const reader = new FileReader();
          reader.onloadend = async () => {
            const base64 = typeof reader.result === 'string' ? reader.result : null;
            if (base64) {
              await saveTenantOfflineItem(activeChurch.id, 'cached_branding_logo', base64);
              if (!cancelled) setCachedLogoDataUrl(base64);
            }
          };
          reader.readAsDataURL(blob);
        }
      } catch {
        // Offline: rely on cachedLogoDataUrl from IndexedDB
      }
    };

    void cacheLogo();
    return () => {
      cancelled = true;
    };
  }, [activeChurch.id, activeChurch.logoUrl]);

  // Apply white-label primary_color & dynamic <link rel="manifest"> when active church changes
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (activeChurch.primaryColor) {
      root.style.setProperty('--accent', activeChurch.primaryColor);
    }

    // Also update dynamic manifest link so PWA Add to Home Screen uses the active church's identity
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return;
    }

    const manifestObj = buildTenantManifest({
      id: activeChurch.id,
      name: activeChurch.name,
      shortName: activeChurch.shortName,
      slug: activeChurch.slug,
      logoUrl: cachedLogoDataUrl || activeChurch.logoUrl,
      primaryColor: activeChurch.primaryColor,
      reportHeaderText: activeChurch.reportHeaderText,
    });
    const blob = new Blob([JSON.stringify(manifestObj)], { type: 'application/manifest+json' });
    const manifestUrl = URL.createObjectURL(blob);

    let linkEl = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!linkEl) {
      linkEl = document.createElement('link');
      linkEl.rel = 'manifest';
      document.head.appendChild(linkEl);
    }
    linkEl.href = manifestUrl;

    return () => {
      if (typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(manifestUrl);
      }
    };
  }, [activeChurch, cachedLogoDataUrl]);

  const offeringCategories = useMemo(() => {
    return allCategories
      .filter((c) => c.churchId === activeChurch.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [allCategories, activeChurch.id]);

  const activeOfferingCategories = useMemo(() => {
    return offeringCategories.filter((c) => c.isActive);
  }, [offeringCategories]);

  const subscriptionAccess = useMemo(() => {
    const parentChurch = activeChurch.parentChurchId
      ? churches.find((p) => p.id === activeChurch.parentChurchId) ?? null
      : null;
    return evaluateSubscriptionAccess(activeChurch, undefined, parentChurch);
  }, [activeChurch, churches]);

  const assertWritable = useCallback(
    (actionLabel?: string) => {
      if (!subscriptionAccess.canWrite && !currentUser.isSuperAdmin) {
        throw new Error(
          `${actionLabel ? `${actionLabel} blocked: ` : ''}${subscriptionAccess.bannerMessage || 'Subscription expired. Read-only mode active.'}`
        );
      }
    },
    [subscriptionAccess, currentUser.isSuperAdmin]
  );

  const logPlatformAction = useCallback(
    (
      action: string,
      churchId: string | null,
      metadata: Record<string, unknown> = {},
      details?: {
        reason?: string;
        beforeState?: Record<string, unknown>;
        afterState?: Record<string, unknown>;
        secondApprover?: string;
      }
    ) => {
      const targetChurch = churchId ? churches.find((c) => c.id === churchId) : undefined;
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent : undefined;
      const entry: SuperAdminAuditLog = {
        id: `sa-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorUserId: currentUser.id,
        actorName: currentUser.fullName,
        churchId,
        churchName: targetChurch?.name,
        action,
        entityType: churchId ? 'churches' : 'platform',
        entityId: churchId || undefined,
        reason: details?.reason,
        beforeState: details?.beforeState,
        afterState: details?.afterState,
        userAgent: ua,
        secondApprover: details?.secondApprover,
        metadata,
        createdAt: new Date().toISOString(),
      };
      persistAuditLogs([entry, ...auditLogs]);
    },
    [currentUser.id, currentUser.fullName, churches, auditLogs, persistAuditLogs]
  );

  const canPerformSuperAdminAction = useCallback(
    (action: SuperAdminAction) => canSuperAdminPerform(superAdminRole, action),
    [superAdminRole]
  );

  const getPublicBrandingBySlug = useCallback(
    (slug: string): PublicChurchBranding | null => {
      const found = churches.find((c) => c.slug.toLowerCase() === slug.toLowerCase());
      if (!found) return null;
      return {
        id: found.id,
        name: found.name,
        shortName: found.shortName,
        slug: found.slug,
        logoUrl: found.logoUrl,
        primaryColor: found.primaryColor,
        reportHeaderText: found.reportHeaderText,
      };
    },
    [churches]
  );

  const provisionChurch = useCallback(
    (input: ProvisionChurchInput): ChurchTenant => {
      if (input.parentChurchId && !currentUser.isSuperAdmin) {
        throw new Error('Super Admin authorization required to attach a branch church to a parent HQ.');
      }
      if (input.requireStrongPassword) {
        const pwd = input.adminPassword ?? '';
        if (pwd.length < 12) {
          throw new Error('Administrator password must be at least 12 characters long.');
        }
        if (pwd !== (input.confirmPassword ?? '')) {
          throw new Error('Administrator password confirmation does not match.');
        }
      }
      const nowIso = new Date().toISOString();
      const expiresAt = calculateLicenseRenewalExpiry(nowIso, 12, nowIso);
      const baseSlug = slugifyChurchName(input.slug?.trim() || input.shortName || input.name) || `church-${Date.now()}`;
      const uniqueSlug = churches.some((c) => c.slug === baseSlug)
        ? `${baseSlug}-${Date.now().toString().slice(-4)}`
        : baseSlug;

      const newId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `church-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const adminEmailClean = (input.adminEmail?.trim() || `admin@${uniqueSlug}.org`).toLowerCase();

      const newChurch: ChurchTenant = {
        id: newId,
        name: input.name.trim(),
        shortName: (input.shortName || input.name).trim(),
        slug: uniqueSlug,
        parentChurchId: input.parentChurchId || null,
        subscriptionStatus: 'active',
        subscriptionTier: input.subscriptionTier,
        subscriptionExpiresAt: expiresAt,
        logoUrl: input.logoUrl || null,
        primaryColor: input.primaryColor || '#1E3A8A',
        reportHeaderText: input.reportHeaderText?.trim() || 'Accra, Ghana',
        email: adminEmailClean,
        primaryContactEmail: adminEmailClean,
        currency: 'GHS',
        officersCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const seededCategories = generateOfferingPresetCategories(newId, input.preset, nowIso);
      persistChurches((prev) => [...prev, newChurch]);
      if (seededCategories.length > 0) {
        persistCategories((prev) => [...prev, ...seededCategories]);
      }

      // Persist local trial account credential so password sign-in works seamlessly offline or before cloud confirmation
      try {
        const rawTrials = localStorage.getItem('church_trial_accounts_v1');
        const parsed = rawTrials ? (JSON.parse(rawTrials) as Array<Record<string, string>>) : [];
        const filtered = parsed.filter(
          (item) =>
            item.churchSlug !== uniqueSlug &&
            !(item.churchId === newId && item.email?.toLowerCase() === adminEmailClean)
        );
        filtered.push({
          churchId: newId,
          churchSlug: uniqueSlug,
          churchName: newChurch.name,
          email: adminEmailClean,
          password: input.adminPassword?.trim() || '',
          role: 'Treasurer',
          createdAt: nowIso,
        });
        localStorage.setItem('church_trial_accounts_v1', JSON.stringify(filtered));
      } catch {}

      // Seed initial officer record for Super Admin Control Plane Users & Roles tab
      setChurchOfficers((prevOfficers) => {
        const nextOfficersMap: Record<string, ManagedChurchOfficer[]> = {
          ...prevOfficers,
          [newId]: [
            {
              id: `off-trial-${Date.now()}`,
              fullName: `${newChurch.shortName} Admin`,
              email: adminEmailClean,
              role: 'Treasurer',
              isActive: true,
              mfaEnrolled: false,
              lastLoginAt: nowIso,
            },
          ],
        };
        writePlatformJson(PLATFORM_OFFICERS_KEY, nextOfficersMap);
        return nextOfficersMap;
      });

      const logEntry: SuperAdminAuditLog = {
        id: `sa-log-${Date.now()}`,
        actorUserId: currentUser.id,
        actorName: currentUser.fullName,
        churchId: newId,
        churchName: newChurch.name,
        action: 'PROVISION_CHURCH',
        entityType: 'churches',
        entityId: newId,
        metadata: {
          slug: newChurch.slug,
          preset: input.preset,
          tier: input.subscriptionTier,
          adminEmail: input.adminEmail,
        },
        createdAt: nowIso,
      };
      persistAuditLogs((prev) => [logEntry, ...prev]);

      return newChurch;
    },
    [churches, currentUser.id, currentUser.fullName, currentUser.isSuperAdmin, persistChurches, persistCategories, persistAuditLogs]
  );

  const updateChurchBranding = useCallback(
    (
      churchId: string,
      patch: Partial<
        Pick<
          ChurchTenant,
          'name' | 'shortName' | 'slug' | 'logoUrl' | 'primaryColor' | 'reportHeaderText' | 'address' | 'phone' | 'email'
        >
      >
    ) => {
      const nowIso = new Date().toISOString();
      const next = churches.map((c) =>
        c.id === churchId
          ? {
              ...c,
              ...patch,
              slug: patch.slug ? slugifyChurchName(patch.slug) : c.slug,
              updatedAt: nowIso,
            }
          : c
      );
      persistChurches(next);
      if (patch.logoUrl) {
        void saveTenantOfflineItem(churchId, 'cached_branding_logo', patch.logoUrl);
        if (churchId === activeChurch.id) {
          setCachedLogoDataUrl(patch.logoUrl);
        }
      }
      logPlatformAction('UPDATE_CHURCH_BRANDING', churchId, { fields: Object.keys(patch) });
    },
    [churches, activeChurch.id, persistChurches, logPlatformAction]
  );

  const updateChurchSubscription = useCallback(
    (churchId: string, status: SubscriptionStatus, expiresAt: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'RENEW_BILLING')) {
        throw new Error('Super Admin authorization required to update church subscription.');
      }
      const nowIso = new Date().toISOString();
      persistChurches(
        churches.map((c) =>
          c.id === churchId
            ? { ...c, subscriptionStatus: status, subscriptionExpiresAt: expiresAt, updatedAt: nowIso }
            : c
        )
      );
      logPlatformAction('UPDATE_SUBSCRIPTION', churchId, { status, expiresAt });
    },
    [currentUser.isSuperAdmin, superAdminRole, churches, persistChurches, logPlatformAction]
  );

  const renewChurchLicense = useCallback(
    (churchId: string, years = 1) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'RENEW_BILLING')) {
        throw new Error('Super Admin authorization required to renew church licenses.');
      }
      const target = churches.find((c) => c.id === churchId);
      const nextExpiry = calculateLicenseRenewalExpiry(
        target?.subscriptionExpiresAt || new Date().toISOString(),
        years * 12
      );
      updateChurchSubscription(churchId, 'active', nextExpiry);
    },
    [currentUser.isSuperAdmin, superAdminRole, churches, updateChurchSubscription]
  );

  const recordLicenseRenewalPayment = useCallback(
    (input: RecordLicenseRenewalInput): SubscriptionPaymentRecord => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'RENEW_BILLING')) {
        throw new Error('Your Super Admin role does not allow recording license renewals.');
      }
      const existing = payments.find((p) => p.idempotencyKey === input.idempotencyKey);
      if (existing) return existing;

      const target = churches.find((c) => c.id === input.churchId);
      if (!target) throw new Error('Church not found');

      const nowIso = new Date().toISOString();
      const newExpiresAt = calculateLicenseRenewalExpiry(
        target.subscriptionExpiresAt,
        input.periodMonths,
        nowIso
      );

      const payment: SubscriptionPaymentRecord = {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        churchId: target.id,
        churchName: target.name,
        idempotencyKey: input.idempotencyKey,
        amountPesewas: Math.max(0, Math.round(input.amountPesewas)),
        currency: 'GHS',
        periodMonths: input.periodMonths,
        paymentMethod: input.paymentMethod,
        paymentReference: input.paymentReference.trim() || `REF-${Date.now().toString().slice(-6)}`,
        paymentDate: input.paymentDate,
        previousExpiresAt: target.subscriptionExpiresAt,
        newExpiresAt,
        notes: input.notes?.trim() || undefined,
        recordedBy: currentUser.id,
        recordedByName: currentUser.fullName,
        createdAt: nowIso,
      };

      const nextPayments = [payment, ...payments];
      setPayments(nextPayments);
      writePlatformJson(PLATFORM_PAYMENTS_KEY, nextPayments);

      persistChurches(
        churches.map((c) =>
          c.id === target.id
            ? {
                ...c,
                subscriptionStatus: 'active',
                subscriptionExpiresAt: newExpiresAt,
                isArchived: false,
                updatedAt: nowIso,
              }
            : c
        )
      );

      logPlatformAction(
        'RENEW_LICENSE_PAYMENT',
        target.id,
        {
          amountPesewas: payment.amountPesewas,
          periodMonths: input.periodMonths,
          paymentMethod: input.paymentMethod,
          paymentReference: payment.paymentReference,
        },
        {
          reason: input.notes?.trim() || `Renewed for ${input.periodMonths} months`,
          beforeState: {
            subscriptionStatus: target.subscriptionStatus,
            subscriptionExpiresAt: target.subscriptionExpiresAt,
          },
          afterState: {
            subscriptionStatus: 'active',
            subscriptionExpiresAt: newExpiresAt,
          },
        }
      );

      return payment;
    },
    [currentUser.isSuperAdmin, superAdminRole, payments, churches, currentUser.id, currentUser.fullName, persistChurches, logPlatformAction]
  );

  const expireChurchImmediately = useCallback(
    (churchId: string, reason: string, slugConfirm: string, secondApprover?: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'EXPIRE_SUSPEND_ARCHIVE')) {
        throw new Error('Only Owner super admins can expire a church license.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      if (slugConfirm.trim().toLowerCase() !== target.slug.toLowerCase()) {
        throw new Error(`Please type "${target.slug}" to confirm.`);
      }
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A reason is required.');

      const nowIso = new Date().toISOString();
      const pastIso = new Date(Date.now() - 86400000).toISOString();
      persistChurches(
        churches.map((c) =>
          c.id === churchId
            ? { ...c, subscriptionStatus: 'past_due', subscriptionExpiresAt: pastIso, updatedAt: nowIso }
            : c
        )
      );
      logPlatformAction(
        'EXPIRE_CHURCH_LICENSE',
        churchId,
        { slugConfirmed: slugConfirm },
        {
          reason: cleanReason,
          secondApprover: secondApprover?.trim() || undefined,
          beforeState: {
            subscriptionStatus: target.subscriptionStatus,
            subscriptionExpiresAt: target.subscriptionExpiresAt,
          },
          afterState: { subscriptionStatus: 'past_due', subscriptionExpiresAt: pastIso },
        }
      );
    },
    [currentUser.isSuperAdmin, superAdminRole, churches, persistChurches, logPlatformAction]
  );

  const suspendChurch = useCallback(
    (churchId: string, reason: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'EXPIRE_SUSPEND_ARCHIVE')) {
        throw new Error('Only Owner super admins can suspend a church.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A reason is required.');
      const nowIso = new Date().toISOString();
      persistChurches(
        churches.map((c) =>
          c.id === churchId
            ? { ...c, subscriptionStatus: 'suspended', suspendedAt: nowIso, suspendedReason: cleanReason, updatedAt: nowIso }
            : c
        )
      );
      logPlatformAction(
        'SUSPEND_CHURCH',
        churchId,
        {},
        {
          reason: cleanReason,
          beforeState: { subscriptionStatus: target.subscriptionStatus },
          afterState: { subscriptionStatus: 'suspended', suspendedAt: nowIso },
        }
      );
    },
    [currentUser.isSuperAdmin, superAdminRole, churches, persistChurches, logPlatformAction]
  );

  const reactivateChurch = useCallback(
    (churchId: string, reason: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'EXPIRE_SUSPEND_ARCHIVE')) {
        throw new Error('Only Owner super admins can reactivate a church.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A reason is required.');
      const nowIso = new Date().toISOString();
      persistChurches(
        churches.map((c) =>
          c.id === churchId
            ? { ...c, subscriptionStatus: 'active', suspendedAt: null, suspendedReason: null, updatedAt: nowIso }
            : c
        )
      );
      logPlatformAction(
        'REACTIVATE_CHURCH',
        churchId,
        {},
        {
          reason: cleanReason,
          beforeState: { subscriptionStatus: target.subscriptionStatus },
          afterState: { subscriptionStatus: 'active' },
        }
      );
    },
    [currentUser.isSuperAdmin, superAdminRole, churches, persistChurches, logPlatformAction]
  );

  const archiveChurch = useCallback(
    (churchId: string, reason: string, slugConfirm: string, secondApprover?: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'EXPIRE_SUSPEND_ARCHIVE')) {
        throw new Error('Only Owner super admins can archive a church.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      if (slugConfirm.trim().toLowerCase() !== target.slug.toLowerCase()) {
        throw new Error(`Please type "${target.slug}" to confirm.`);
      }
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A reason is required.');
      const nowIso = new Date().toISOString();
      persistChurches(
        churches.map((c) =>
          c.id === churchId
            ? { ...c, isArchived: true, archivedAt: nowIso, archivedReason: cleanReason, subscriptionStatus: 'archived', updatedAt: nowIso }
            : c
        )
      );
      logPlatformAction(
        'ARCHIVE_CHURCH',
        churchId,
        { slugConfirmed: slugConfirm },
        {
          reason: cleanReason,
          secondApprover: secondApprover?.trim() || undefined,
          beforeState: { isArchived: Boolean(target.isArchived), subscriptionStatus: target.subscriptionStatus },
          afterState: { isArchived: true, subscriptionStatus: 'archived' },
        }
      );
    },
    [currentUser.isSuperAdmin, superAdminRole, churches, persistChurches, logPlatformAction]
  );

  const restoreArchivedChurch = useCallback(
    (churchId: string, reason: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'EXPIRE_SUSPEND_ARCHIVE')) {
        throw new Error('Only Owner super admins can restore an archived church.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A reason is required.');
      const nowIso = new Date().toISOString();
      const restoredStatus: SubscriptionStatus =
        new Date(target.subscriptionExpiresAt).getTime() > Date.now() ? 'active' : 'past_due';
      persistChurches(
        churches.map((c) =>
          c.id === churchId
            ? { ...c, isArchived: false, archivedAt: null, archivedReason: null, subscriptionStatus: restoredStatus, updatedAt: nowIso }
            : c
        )
      );
      logPlatformAction(
        'RESTORE_ARCHIVED_CHURCH',
        churchId,
        {},
        {
          reason: cleanReason,
          beforeState: { isArchived: true, subscriptionStatus: target.subscriptionStatus },
          afterState: { isArchived: false, subscriptionStatus: restoredStatus },
        }
      );
    },
    [superAdminRole, churches, persistChurches, logPlatformAction]
  );

  const removeChurch = useCallback(
    (churchId: string, reason: string, slugConfirm: string, secondApprover?: string) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'EXPIRE_SUSPEND_ARCHIVE')) {
        throw new Error('Only Owner super admins can remove a church.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      if (target.id === DEFAULT_CHURCH_ID || churches.length <= 1) {
        throw new Error('Cannot remove the primary default church workspace. Archive it instead.');
      }
      if (slugConfirm.trim().toLowerCase() !== target.slug.toLowerCase()) {
        throw new Error(`Please type "${target.slug}" to confirm.`);
      }
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A reason is required.');

      // Remove church and detach any child branch references pointing to it
      persistChurches((prev) =>
        prev
          .filter((c) => c.id !== churchId)
          .map((c) => (c.parentChurchId === churchId ? { ...c, parentChurchId: null } : c))
      );

      // Clean up tenant categories, officers, notes, announcements, trial credentials, and local offline keys
      persistCategories((prev) => prev.filter((cat) => cat.churchId !== churchId));

      setChurchOfficers((prev) => {
        const next = { ...prev };
        delete next[churchId];
        writePlatformJson(PLATFORM_OFFICERS_KEY, next);
        return next;
      });

      setSupportNotes((prev) => {
        const next = prev.filter((n) => n.churchId !== churchId);
        writePlatformJson(PLATFORM_NOTES_KEY, next);
        return next;
      });

      setAnnouncements((prev) => {
        const next = prev.filter((a) => a.targetChurchId !== churchId);
        writePlatformJson(PLATFORM_ANNOUNCEMENTS_KEY, next);
        return next;
      });

      if (previewSlug && previewSlug.toLowerCase() === target.slug.toLowerCase()) {
        setPreviewSlug(null);
      }

      if (superAdminSession.churchId === churchId) {
        const cleared = { active: false, churchId: null, reason: null, startedAt: null };
        setSuperAdminSession(cleared);
        writePlatformJson(SA_SESSION_KEY, cleared);
      }

      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const rawTrials = window.localStorage.getItem('church_trial_accounts_v1');
          if (rawTrials) {
            const parsedTrials = JSON.parse(rawTrials) as Array<{ churchId?: string }>;
            window.localStorage.setItem(
              'church_trial_accounts_v1',
              JSON.stringify(parsedTrials.filter((t) => t.churchId !== churchId))
            );
          }
          const prefix = `cashbook_offline_${churchId}`;
          const keysToRemove: string[] = [];
          for (let i = 0; i < window.localStorage.length; i++) {
            const k = window.localStorage.key(i);
            if (k && k.startsWith(prefix)) keysToRemove.push(k);
          }
          keysToRemove.forEach((k) => window.localStorage.removeItem(k));
        }
      } catch {}

      const nowIso = new Date().toISOString();
      const entry: SuperAdminAuditLog = {
        id: `sa-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorUserId: currentUser.id,
        actorName: currentUser.fullName,
        churchId,
        churchName: target.name,
        action: 'REMOVE_CHURCH',
        entityType: 'churches',
        entityId: churchId,
        reason: cleanReason,
        secondApprover: secondApprover?.trim() || undefined,
        beforeState: {
          name: target.name,
          slug: target.slug,
          subscriptionStatus: target.subscriptionStatus,
        },
        afterState: { deleted: true },
        metadata: { slugConfirmed: slugConfirm },
        createdAt: nowIso,
      };
      persistAuditLogs((prev) => [entry, ...prev]);
    },
    [
      currentUser.isSuperAdmin,
      currentUser.id,
      currentUser.fullName,
      superAdminRole,
      churches,
      persistChurches,
      persistCategories,
      persistAuditLogs,
      previewSlug,
      superAdminSession.churchId,
    ]
  );

  const toggleChurchOfficerAccess = useCallback(
    (churchId: string, officerId: string, reason: string) => {
      if (!canSuperAdminPerform(superAdminRole, 'RESET_USER_ACCESS')) {
        throw new Error('Insufficient permissions to modify officer access.');
      }
      const list = churchOfficers[churchId] || [];
      const target = list.find((o) => o.id === officerId);
      if (!target) return;
      const nextList = list.map((o) => (o.id === officerId ? { ...o, isActive: !o.isActive } : o));
      const nextMap = { ...churchOfficers, [churchId]: nextList };
      setChurchOfficers(nextMap);
      writePlatformJson(PLATFORM_OFFICERS_KEY, nextMap);
      logPlatformAction(
        target.isActive ? 'DISABLE_CHURCH_OFFICER' : 'ENABLE_CHURCH_OFFICER',
        churchId,
        { officerEmail: target.email },
        {
          reason: reason.trim() || 'Super admin user access update',
          beforeState: { isActive: target.isActive },
          afterState: { isActive: !target.isActive },
        }
      );
    },
    [superAdminRole, churchOfficers, logPlatformAction]
  );

  const resetChurchOfficerMfa = useCallback(
    (churchId: string, officerId: string, reason: string) => {
      if (!canSuperAdminPerform(superAdminRole, 'RESET_USER_ACCESS')) {
        throw new Error('Insufficient permissions to reset officer MFA.');
      }
      const list = churchOfficers[churchId] || [];
      const target = list.find((o) => o.id === officerId);
      if (!target) return;
      const nextList = list.map((o) => (o.id === officerId ? { ...o, mfaEnrolled: false } : o));
      const nextMap = { ...churchOfficers, [churchId]: nextList };
      setChurchOfficers(nextMap);
      writePlatformJson(PLATFORM_OFFICERS_KEY, nextMap);
      logPlatformAction(
        'RESET_OFFICER_ACCESS_MFA',
        churchId,
        { officerEmail: target.email },
        {
          reason: reason.trim() || 'Support reset requested by church officer',
          beforeState: { mfaEnrolled: target.mfaEnrolled },
          afterState: { mfaEnrolled: false },
        }
      );
    },
    [superAdminRole, churchOfficers, logPlatformAction]
  );

  const addChurchTeamMember = useCallback(
    (params: {
      churchId?: string;
      fullName: string;
      email: string;
      role: string;
      team: string;
    }): ManagedChurchOfficer => {
      const targetChurchId = params.churchId || activeChurch.id;
      const newMember: ManagedChurchOfficer = {
        id: `usr-${Date.now()}`,
        fullName: params.fullName.trim(),
        email: params.email.trim().toLowerCase(),
        role: params.role,
        team: params.team.trim() || 'General Team',
        isActive: true,
        mfaEnrolled: false,
        lastLoginAt: 'Just onboarded',
        devices: ['Pending first device sign-in'],
      };
      const existingList = churchOfficers[targetChurchId] || [];
      const nextMap = {
        ...churchOfficers,
        [targetChurchId]: [newMember, ...existingList],
      };
      setChurchOfficers(nextMap);
      writePlatformJson(PLATFORM_OFFICERS_KEY, nextMap);
      persistChurches(
        churches.map((c) =>
          c.id === targetChurchId ? { ...c, officersCount: nextMap[targetChurchId]!.length } : c
        )
      );
      logPlatformAction(
        'ADD_CHURCH_TEAM_MEMBER',
        targetChurchId,
        { fullName: newMember.fullName, email: newMember.email, role: newMember.role, team: newMember.team },
        { reason: `Added by ${currentUser.fullName} to ${newMember.team}` }
      );
      return newMember;
    },
    [activeChurch.id, churchOfficers, churches, persistChurches, logPlatformAction, currentUser.fullName]
  );

  const updateChurchTeamMemberRole = useCallback(
    (officerId: string, newRole: string, newTeam?: string, reason?: string) => {
      const targetChurchId = activeChurch.id;
      const list = churchOfficers[targetChurchId] || [];
      const target = list.find((o) => o.id === officerId);
      if (!target) return;
      const nextList = list.map((o) =>
        o.id === officerId ? { ...o, role: newRole, team: newTeam || o.team } : o
      );
      const nextMap = { ...churchOfficers, [targetChurchId]: nextList };
      setChurchOfficers(nextMap);
      writePlatformJson(PLATFORM_OFFICERS_KEY, nextMap);
      logPlatformAction(
        'UPDATE_CHURCH_TEAM_MEMBER_ROLE',
        targetChurchId,
        { fullName: target.fullName, newRole, newTeam },
        {
          reason: reason?.trim() || `Role updated by ${currentUser.fullName}`,
          beforeState: { role: target.role, team: target.team },
          afterState: { role: newRole, team: newTeam || target.team },
        }
      );
    },
    [activeChurch.id, churchOfficers, logPlatformAction, currentUser.fullName]
  );

  const toggleChurchTeamMemberActive = useCallback(
    (officerId: string) => {
      const targetChurchId = activeChurch.id;
      const list = churchOfficers[targetChurchId] || [];
      const target = list.find((o) => o.id === officerId);
      if (!target) return;
      const nextList = list.map((o) =>
        o.id === officerId ? { ...o, isActive: !o.isActive } : o
      );
      const nextMap = { ...churchOfficers, [targetChurchId]: nextList };
      setChurchOfficers(nextMap);
      writePlatformJson(PLATFORM_OFFICERS_KEY, nextMap);
      logPlatformAction(
        target.isActive ? 'DEACTIVATE_TEAM_MEMBER' : 'REACTIVATE_TEAM_MEMBER',
        targetChurchId,
        { fullName: target.fullName, email: target.email },
        { reason: `Status updated by ${currentUser.fullName}` }
      );
    },
    [activeChurch.id, churchOfficers, logPlatformAction, currentUser.fullName]
  );

  const addChurchSupportNote = useCallback(
    (churchId: string, noteBody: string) => {
      if (!currentUser.isSuperAdmin) {
        throw new Error('Super Admin authorization required to add support notes.');
      }
      const clean = noteBody.trim();
      if (!clean) return;
      const note: ChurchSupportNote = {
        id: `note-${Date.now()}`,
        churchId,
        authorUserId: currentUser.id,
        authorName: currentUser.fullName,
        noteBody: clean,
        createdAt: new Date().toISOString(),
      };
      const next = [note, ...supportNotes];
      setSupportNotes(next);
      writePlatformJson(PLATFORM_NOTES_KEY, next);
      logPlatformAction('ADD_SUPPORT_NOTE', churchId, { noteId: note.id }, { reason: clean });
    },
    [currentUser.isSuperAdmin, currentUser.id, currentUser.fullName, supportNotes, logPlatformAction]
  );

  const updatePlatformSettings = useCallback(
    (patch: Partial<PlatformPricingSettings>, reason = 'Updated platform pricing and grace rules') => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'RENEW_BILLING')) {
        throw new Error('Insufficient permissions to modify platform pricing settings.');
      }
      const next: PlatformPricingSettings = {
        ...platformSettings,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      setPlatformSettings(next);
      writePlatformJson(PLATFORM_SETTINGS_KEY, next);
      logPlatformAction(
        'UPDATE_PLATFORM_SETTINGS',
        null,
        { ...patch },
        { reason, beforeState: { ...platformSettings }, afterState: { ...next } }
      );
    },
    [currentUser.isSuperAdmin, superAdminRole, platformSettings, logPlatformAction]
  );

  const publishAnnouncement = useCallback(
    (input: { title: string; message: string; targetChurchId: string | null }) => {
      if (!currentUser.isSuperAdmin || !canSuperAdminPerform(superAdminRole, 'SETTINGS_ANNOUNCEMENTS')) {
        throw new Error('Only Owner super admins can publish platform announcements.');
      }
      const nextItem: PlatformAnnouncement = {
        id: `ann-${Date.now()}`,
        title: input.title.trim(),
        message: input.message.trim(),
        targetChurchId: input.targetChurchId,
        isActive: true,
        createdByName: currentUser.fullName,
        createdAt: new Date().toISOString(),
      };
      const next = [nextItem, ...announcements];
      setAnnouncements(next);
      writePlatformJson(PLATFORM_ANNOUNCEMENTS_KEY, next);
      logPlatformAction('PUBLISH_ANNOUNCEMENT', input.targetChurchId, { title: nextItem.title });
    },
    [currentUser.isSuperAdmin, superAdminRole, currentUser.fullName, announcements, logPlatformAction]
  );

  const dismissAnnouncement = useCallback(
    (id: string) => {
      const next = announcements.map((a) => (a.id === id ? { ...a, isActive: false } : a));
      setAnnouncements(next);
      writePlatformJson(PLATFORM_ANNOUNCEMENTS_KEY, next);
    },
    [announcements]
  );

  const sendRenewalReminder = useCallback(
    async (churchId: string, offsetDays: number): Promise<RenewalReminderRecord> => {
      if (!currentUser.isSuperAdmin) {
        throw new Error('Super Admin authorization required to send renewal reminders.');
      }
      const target = churches.find((c) => c.id === churchId);
      if (!target) throw new Error('Church not found');
      const recipient = target.primaryContactEmail || target.email || target.primaryContactPhone || 'treasurer@church.org';
      const message = `Reminder: ${target.name} license expires on ${target.subscriptionExpiresAt.slice(0, 10)} (${offsetDays}d notice).`;
      await defaultReminderAdapter.sendReminder({ churchId, recipient, message, offsetDays });
      const rec: RenewalReminderRecord = {
        id: `rem-${Date.now()}`,
        churchId,
        churchName: target.name,
        offsetDays,
        channel: 'manual',
        recipient,
        messagePreview: message,
        sentByName: currentUser.fullName,
        sentAt: new Date().toISOString(),
      };
      const next = [rec, ...remindersLog];
      setRemindersLog(next);
      writePlatformJson(PLATFORM_REMINDERS_KEY, next);
      logPlatformAction('SEND_RENEWAL_REMINDER', churchId, { offsetDays, recipient });
      return rec;
    },
    [currentUser.isSuperAdmin, churches, currentUser.fullName, remindersLog, logPlatformAction]
  );

  const enterChurchAsSuperAdmin = useCallback(
    (churchId: string, reason: string) => {
      if (!currentUser.isSuperAdmin) {
        throw new Error('Super Admin authorization required to open a tenant workspace.');
      }
      const cleanReason = reason.trim();
      if (!cleanReason) throw new Error('A support reason is required to enter a church workspace.');
      const nextSession: SuperAdminSessionState = {
        active: true,
        churchId,
        reason: cleanReason,
        startedAt: new Date().toISOString(),
      };
      setSuperAdminSession(nextSession);
      writePlatformJson(SA_SESSION_KEY, nextSession);
      logPlatformAction(
        'OPEN_TENANT_WORKSPACE',
        churchId,
        { startedAt: nextSession.startedAt },
        { reason: cleanReason }
      );
    },
    [currentUser.isSuperAdmin, logPlatformAction]
  );

  const exitSuperAdminSession = useCallback(() => {
    const prevChurchId = superAdminSession.churchId;
    const cleared: SuperAdminSessionState = {
      active: false,
      churchId: null,
      reason: null,
      startedAt: null,
    };
    setSuperAdminSession(cleared);
    writePlatformJson(SA_SESSION_KEY, cleared);
    if (prevChurchId) {
      logPlatformAction('EXIT_TENANT_WORKSPACE', prevChurchId, {});
    }
  }, [superAdminSession.churchId, logPlatformAction]);

  const addOfferingCategory = useCallback(
    (input: {
      name: string;
      isRestricted: boolean;
      hqRemittancePercent?: number;
      linkedFundId?: string;
      linkedAccountId?: string;
    }): OfferingCategory => {
      assertWritable('Add offering category');
      const nowIso = new Date().toISOString();
      const maxSort = offeringCategories.reduce((m, c) => Math.max(m, c.sortOrder), 0);
      const created: OfferingCategory = {
        id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        churchId: activeChurch.id,
        name: input.name.trim(),
        isRestricted: input.isRestricted,
        hqRemittancePercent: Math.max(0, Math.min(100, input.hqRemittancePercent ?? 0)),
        linkedFundId: input.linkedFundId || (input.isRestricted ? 'fund-bld' : 'fund-gen'),
        linkedAccountId: input.linkedAccountId || (input.isRestricted ? 'acct-4030' : 'acct-4020'),
        isActive: true,
        sortOrder: maxSort + 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      persistCategories([...allCategories, created]);
      return created;
    },
    [assertWritable, offeringCategories, activeChurch.id, allCategories, persistCategories]
  );

  const updateOfferingCategory = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          OfferingCategory,
          'name' | 'isRestricted' | 'hqRemittancePercent' | 'isActive' | 'sortOrder' | 'linkedFundId' | 'linkedAccountId'
        >
      >
    ) => {
      assertWritable('Update offering category');
      const nowIso = new Date().toISOString();
      persistCategories(
        allCategories.map((c) =>
          c.id === id && c.churchId === activeChurch.id
            ? { ...c, ...patch, updatedAt: nowIso }
            : c
        )
      );
    },
    [assertWritable, allCategories, activeChurch.id, persistCategories]
  );

  const toggleOfferingCategoryActive = useCallback(
    (id: string) => {
      const found = offeringCategories.find((c) => c.id === id);
      if (!found) return;
      updateOfferingCategory(id, { isActive: !found.isActive });
    },
    [offeringCategories, updateOfferingCategory]
  );

  const reorderOfferingCategory = useCallback(
    (id: string, direction: 'up' | 'down') => {
      assertWritable('Reorder offering category');
      const sorted = [...offeringCategories];
      const idx = sorted.findIndex((c) => c.id === id);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const a = sorted[idx]!;
      const b = sorted[swapIdx]!;
      const nowIso = new Date().toISOString();
      persistCategories(
        allCategories.map((c) => {
          if (c.id === a.id) return { ...c, sortOrder: b.sortOrder, updatedAt: nowIso };
          if (c.id === b.id) return { ...c, sortOrder: a.sortOrder, updatedAt: nowIso };
          return c;
        })
      );
    },
    [assertWritable, offeringCategories, allCategories, persistCategories]
  );

  const applyOfferingPreset = useCallback(
    (churchId: string, preset: OnboardingPresetType) => {
      const existingNames = new Set(
        allCategories
          .filter((c) => c.churchId === churchId)
          .map((c) => c.name.toLowerCase())
      );
      const presetCats = generateOfferingPresetCategories(churchId, preset).filter(
        (c) => !existingNames.has(c.name.toLowerCase())
      );
      if (presetCats.length > 0) {
        persistCategories([...allCategories, ...presetCats]);
      }
      logPlatformAction('APPLY_OFFERING_PRESET', churchId, { preset, addedCount: presetCats.length });
    },
    [allCategories, persistCategories, logPlatformAction]
  );

  return (
    <TenantContext.Provider
      value={{
        churches,
        activeChurch,
        activeChurchId: activeChurch.id,
        offeringCategories,
        activeOfferingCategories,
        allCategories,
        cachedLogoDataUrl,
        subscriptionAccess,
        auditLogs,
        payments,
        supportNotes,
        platformSettings,
        announcements,
        remindersLog,
        churchOfficers,
        superAdminRole,
        setSuperAdminRole,
        superAdminSession,
        canPerformSuperAdminAction,
        previewSlug,
        setPreviewSlug,
        getPublicBrandingBySlug,
        assertWritable,
        provisionChurch,
        updateChurchBranding,
        updateChurchSubscription,
        renewChurchLicense,
        recordLicenseRenewalPayment,
        expireChurchImmediately,
        suspendChurch,
        reactivateChurch,
        archiveChurch,
        restoreArchivedChurch,
        removeChurch,
        toggleChurchOfficerAccess,
        resetChurchOfficerMfa,
        addChurchTeamMember,
        updateChurchTeamMemberRole,
        toggleChurchTeamMemberActive,
        addChurchSupportNote,
        updatePlatformSettings,
        publishAnnouncement,
        dismissAnnouncement,
        sendRenewalReminder,
        enterChurchAsSuperAdmin,
        exitSuperAdminSession,
        addOfferingCategory,
        updateOfferingCategory,
        toggleOfferingCategoryActive,
        reorderOfferingCategory,
        applyOfferingPreset,
        logPlatformAction,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

const fallbackTenantValue: TenantContextType = {
  churches: INITIAL_CHURCHES,
  activeChurch: INITIAL_CHURCHES[0]!,
  activeChurchId: DEFAULT_CHURCH_ID,
  offeringCategories: INITIAL_OFFERING_CATEGORIES.filter((c) => c.churchId === DEFAULT_CHURCH_ID),
  activeOfferingCategories: INITIAL_OFFERING_CATEGORIES.filter((c) => c.churchId === DEFAULT_CHURCH_ID && c.isActive),
  allCategories: INITIAL_OFFERING_CATEGORIES,
  cachedLogoDataUrl: null,
  subscriptionAccess: { canRead: true, canWrite: true, isExpired: false, status: 'active', daysRemaining: 365 },
  auditLogs: INITIAL_AUDIT_LOGS,
  payments: INITIAL_PAYMENTS,
  supportNotes: INITIAL_SUPPORT_NOTES,
  platformSettings: INITIAL_PLATFORM_SETTINGS,
  announcements: [],
  remindersLog: [],
  churchOfficers: INITIAL_OFFICERS_BY_CHURCH,
  superAdminRole: 'owner',
  setSuperAdminRole: () => {},
  superAdminSession: { active: false, churchId: null, reason: null, startedAt: null },
  canPerformSuperAdminAction: () => true,
  previewSlug: null,
  setPreviewSlug: () => {},
  getPublicBrandingBySlug: () => null,
  assertWritable: () => {},
  provisionChurch: () => INITIAL_CHURCHES[0]!,
  updateChurchBranding: () => {},
  updateChurchSubscription: () => {},
  renewChurchLicense: () => {},
  recordLicenseRenewalPayment: () => INITIAL_PAYMENTS[0]!,
  expireChurchImmediately: () => {},
  suspendChurch: () => {},
  reactivateChurch: () => {},
  archiveChurch: () => {},
  restoreArchivedChurch: () => {},
  removeChurch: () => {},
  toggleChurchOfficerAccess: () => {},
  resetChurchOfficerMfa: () => {},
  addChurchTeamMember: ({ fullName, email, role, team }) => ({
    id: `usr-${Date.now()}`,
    fullName,
    email,
    role,
    team,
    isActive: true,
    mfaEnrolled: false,
    lastLoginAt: 'Just onboarded',
  }),
  updateChurchTeamMemberRole: () => {},
  toggleChurchTeamMemberActive: () => {},
  addChurchSupportNote: () => {},
  updatePlatformSettings: () => {},
  publishAnnouncement: () => {},
  dismissAnnouncement: () => {},
  sendRenewalReminder: async () => ({
    id: 'rem-fallback',
    churchId: DEFAULT_CHURCH_ID,
    churchName: 'Calvary Crystal Church',
    offsetDays: 30,
    channel: 'manual',
    recipient: '',
    messagePreview: '',
    sentByName: 'System',
    sentAt: new Date().toISOString(),
  }),
  enterChurchAsSuperAdmin: () => {},
  exitSuperAdminSession: () => {},
  addOfferingCategory: () => INITIAL_OFFERING_CATEGORIES[0]!,
  updateOfferingCategory: () => {},
  toggleOfferingCategoryActive: () => {},
  reorderOfferingCategory: () => {},
  applyOfferingPreset: () => {},
  logPlatformAction: () => {},
};

export function useTenant(): TenantContextType {
  const ctx = useContext(TenantContext);
  return ctx || fallbackTenantValue;
}
