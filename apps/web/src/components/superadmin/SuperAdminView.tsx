import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import {
  calculateSuperAdminSummaryMetrics,
  deriveTenantLifecycleStatus,
  formatAccraTimestamp,
  slugifyChurchName,
  SUPER_ADMIN_PLATFORM_CONFIG,
  type ChurchTenant,
  type OnboardingPresetType,
  type SubscriptionTier,
  type SuperAdminRole,
} from '@church/domain';
import { useTenant } from '../../context/TenantContext.js';
import { SUPER_ADMIN_TESTING_CREDENTIALS, useAuth } from '../../context/AuthContext.js';
import { useDemo } from '../../context/DemoContext.js';
import { DEFAULT_CHURCH_ID } from '../../utils/database.js';
import { formatDate } from '../../config/churchSettings.js';
import {
  LifecycleConfirmModal,
  OpenWorkspaceReasonModal,
  RenewLicenseModal,
  type LifecycleActionKind,
} from './SuperAdminModals.js';
import { ChurchDetailPage } from './ChurchDetailPage.js';
import { AuditLogsSection } from './AuditLogsSection.js';
import { PaymentsTabSection, PlatformOperationsSection } from './BillingOperationsSection.js';

interface SuperAdminViewProps {
  selectedChurchId?: string;
  onSelectChurch?: (churchId: string | null) => void;
  onBackToApp: () => void;
  onOpenBrandedLogin: (slug: string) => void;
}

type SuperAdminTab = 'tenants' | 'payments' | 'audit' | 'operations';
type StatusFilter = 'ALL_ACTIVE' | 'ALL' | 'ACTIVE' | 'EXPIRING_SOON' | 'READ_ONLY' | 'SUSPENDED' | 'ARCHIVED';
type TypeFilter = 'ALL' | 'STANDALONE' | 'HQ' | 'BRANCH';
type PlanFilter = 'ALL' | 'single_assembly' | 'multi_branch';
type SortKey = 'name' | 'expiry' | 'activity';

interface ColumnVisibility {
  planPrice: boolean;
  officers: boolean;
  lastActivity: boolean;
  primaryContact: boolean;
}

function readHashQueryParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  const hash = window.location.hash || '';
  const qIndex = hash.indexOf('?');
  if (qIndex === -1) return new URLSearchParams();
  return new URLSearchParams(hash.slice(qIndex + 1));
}

function syncHashQueryParams(params: Record<string, string>) {
  if (typeof window === 'undefined') return;
  const hash = window.location.hash || '#/super-admin';
  const baseHash = hash.split('?')[0] || '#/super-admin';
  if (!baseHash.startsWith('#/super-admin') || baseHash.includes('/churches/')) return;
  const next = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v && v !== 'ALL_ACTIVE' && v !== 'ALL' && v !== 'name' && v !== 'hierarchy') {
      next.set(k, v);
    }
  }
  const qs = next.toString();
  const targetHash = qs ? `${baseHash}?${qs}` : baseHash;
  if (window.location.hash !== targetHash) {
    window.history.replaceState(null, '', targetHash);
  }
}

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  selectedChurchId,
  onSelectChurch,
  onBackToApp,
  onOpenBrandedLogin,
}) => {
  const { currentUser, switchUser, switchChurch, signInOnlineWithMfa } = useAuth();
  const { isDemoMode } = useDemo();
  const proc = (globalThis as any).process;
  const isTestOrDemo =
    isDemoMode ||
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.MODE === 'test') ||
    Boolean(proc?.env?.VITEST || proc?.env?.NODE_ENV === 'test');
  const isDevOrTesting =
    isTestOrDemo || (typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.DEV));
  const {
    churches,
    allCategories,
    auditLogs,
    payments,
    platformSettings,
    superAdminRole,
    setSuperAdminRole,
    canPerformSuperAdminAction,
    provisionChurch,
    recordLicenseRenewalPayment,
    expireChurchImmediately,
    suspendChurch,
    reactivateChurch,
    archiveChurch,
    restoreArchivedChurch,
    removeChurch,
    enterChurchAsSuperAdmin,
    setPreviewSlug,
  } = useTenant();

  const initialQuery = useMemo(() => readHashQueryParams(), []);

  const [localSelectedChurchId, setLocalSelectedChurchId] = useState<string | null>(null);
  const effectiveSelectedChurchId = selectedChurchId ?? localSelectedChurchId;

  const navigateToChurch = (cid: string | null) => {
    setLocalSelectedChurchId(cid);
    onSelectChurch?.(cid);
  };

  const [activeTab, setActiveTab] = useState<SuperAdminTab>('tenants');
  const [showProvisionForm, setShowProvisionForm] = useState(false);

  // Filters & view state
  const [searchQuery, setSearchQuery] = useState(() => initialQuery.get('q') || '');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => (initialQuery.get('status') as StatusFilter) || 'ALL_ACTIVE'
  );
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(
    () => (initialQuery.get('type') as TypeFilter) || 'ALL'
  );
  const [planFilter, setPlanFilter] = useState<PlanFilter>(
    () => (initialQuery.get('plan') as PlanFilter) || 'ALL'
  );
  const [sortKey, setSortKey] = useState<SortKey>(
    () => (initialQuery.get('sort') as SortKey) || 'name'
  );
  const [viewMode, setViewMode] = useState<'hierarchy' | 'flat'>(
    () => (initialQuery.get('view') === 'flat' ? 'flat' : 'hierarchy')
  );
  const [expandedHqIds, setExpandedHqIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const c of churches) {
      if (!c.parentChurchId) initial[c.id] = true;
    }
    return initial;
  });
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [extraColumns, setExtraColumns] = useState<ColumnVisibility>({
    planPrice: false,
    officers: false,
    lastActivity: false,
    primaryContact: false,
  });

  // Modals & notifications
  const [renewTarget, setRenewTarget] = useState<ChurchTenant | null>(null);
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    church: ChurchTenant;
    action: LifecycleActionKind;
  } | null>(null);
  const [openWorkspaceTarget, setOpenWorkspaceTarget] = useState<ChurchTenant | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [saEmail, setSaEmail] = useState<string>('');
  const [saPassword, setSaPassword] = useState<string>('');
  const [saLoginError, setSaLoginError] = useState<string | null>(null);
  const [isSaSigningIn, setIsSaSigningIn] = useState(false);

  // Provision form state
  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [slug, setSlug] = useState('');
  const [parentChurchId, setParentChurchId] = useState('');
  const [tier, setTier] = useState<SubscriptionTier>('single_assembly');
  const [preset, setPreset] = useState<OnboardingPresetType>('CHARISMATIC');
  const [primaryColor, setPrimaryColor] = useState('#1E3A8A');
  const [adminEmail, setAdminEmail] = useState('');
  const [reportHeaderText, setReportHeaderText] = useState('');

  useEffect(() => {
    syncHashQueryParams({
      q: searchQuery.trim(),
      status: statusFilter,
      type: typeFilter,
      plan: planFilter,
      sort: sortKey,
      view: viewMode,
    });
  }, [searchQuery, statusFilter, typeFilter, planFilter, sortKey, viewMode]);

  const metrics = useMemo(
    () => calculateSuperAdminSummaryMetrics(churches, platformSettings),
    [churches, platformSettings]
  );

  const branchParentIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of churches) {
      if (c.parentChurchId) set.add(c.parentChurchId);
    }
    return set;
  }, [churches]);

  const filteredChurches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = churches.filter((c) => {
      const derived = deriveTenantLifecycleStatus(c);

      if (statusFilter === 'ALL_ACTIVE') {
        if (derived.status === 'ARCHIVED') return false;
      } else if (statusFilter !== 'ALL' && derived.status !== statusFilter) {
        return false;
      }

      const isBranch = Boolean(c.parentChurchId);
      const isHq = !isBranch && branchParentIds.has(c.id);
      if (typeFilter === 'STANDALONE' && (isBranch || isHq)) return false;
      if (typeFilter === 'HQ' && !isHq) return false;
      if (typeFilter === 'BRANCH' && !isBranch) return false;

      if (planFilter !== 'ALL' && c.subscriptionTier !== planFilter) return false;

      if (q) {
        const hay = `${c.name} ${c.shortName} ${c.slug} ${c.primaryContactEmail || ''} ${c.email || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'expiry') {
        return new Date(a.subscriptionExpiresAt).getTime() - new Date(b.subscriptionExpiresAt).getTime();
      }
      if (sortKey === 'activity') {
        const aTime = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
        const bTime = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
        return bTime - aTime;
      }
      return a.name.localeCompare(b.name);
    });
  }, [churches, branchParentIds, searchQuery, statusFilter, typeFilter, planFilter, sortKey]);

  const hierarchicalRows = useMemo(() => {
    if (viewMode === 'flat') {
      return filteredChurches.map((c) => ({ church: c, depth: 0, branchCount: 0 }));
    }
    const filteredIds = new Set(filteredChurches.map((c) => c.id));
    const childrenByParent = new Map<string, ChurchTenant[]>();
    for (const c of filteredChurches) {
      if (c.parentChurchId && filteredIds.has(c.parentChurchId)) {
        const arr = childrenByParent.get(c.parentChurchId) || [];
        arr.push(c);
        childrenByParent.set(c.parentChurchId, arr);
      }
    }

    const roots = filteredChurches.filter(
      (c) => !c.parentChurchId || !filteredIds.has(c.parentChurchId)
    );
    const out: Array<{ church: ChurchTenant; depth: number; branchCount: number }> = [];
    for (const root of roots) {
      const branches = childrenByParent.get(root.id) || [];
      out.push({ church: root, depth: 0, branchCount: branches.length });
      if (branches.length > 0 && expandedHqIds[root.id] !== false) {
        for (const branch of branches) {
          out.push({ church: branch, depth: 1, branchCount: 0 });
        }
      }
    }
    return out;
  }, [filteredChurches, viewMode, expandedHqIds]);

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL_ACTIVE');
    setTypeFilter('ALL');
    setPlanFilter('ALL');
    setSortKey('name');
  };

  const handleSuperAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaLoginError(null);
    setIsSaSigningIn(true);
    try {
      const res = await signInOnlineWithMfa({
        email: saEmail.trim(),
        password: saPassword,
        mfaTokenOrRecovery: '',
      });
      if (!res.success) {
        setSaLoginError(res.error || 'Invalid Super Admin credentials.');
      } else if (saEmail.trim().toLowerCase() !== SUPER_ADMIN_TESTING_CREDENTIALS.email.toLowerCase()) {
        setSaLoginError('That account does not have Super Admin access (is_super_admin = true required).');
      }
    } finally {
      setIsSaSigningIn(false);
    }
  };

  if (!currentUser.isSuperAdmin) {
    return (
      <div className="min-h-screen bg-[var(--surface-ground)] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-6 rounded-[6px] bg-[var(--surface-panel)] border border-[var(--surface-border)] space-y-4">
          <div className="text-center space-y-2">
            <ShieldAlert className="w-9 h-9 text-amber-700 mx-auto" />
            <h1 className="font-serif text-xl font-bold">Super Admin Access Required</h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              This owner control plane is restricted to accounts with <code className="font-semibold">is_super_admin = true</code>.
            </p>
          </div>

          <form onSubmit={(e) => void handleSuperAdminSignIn(e)} className="space-y-3 text-left text-[13px]">
            {saLoginError && (
              <div role="alert" className="p-2.5 rounded-[4px] border border-rose-300 bg-rose-50 text-rose-800 text-[12px]">
                {saLoginError}
              </div>
            )}
            <div>
              <label htmlFor="sa-login-email" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Super Admin Email
              </label>
              <input
                id="sa-login-email"
                type="email"
                required
                value={saEmail}
                onChange={(e) => setSaEmail(e.target.value)}
                placeholder={SUPER_ADMIN_TESTING_CREDENTIALS.email}
                className="w-full px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
              />
            </div>
            <div>
              <label htmlFor="sa-login-password" className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1">
                Password
              </label>
              <input
                id="sa-login-password"
                type="password"
                required
                value={saPassword}
                onChange={(e) => setSaPassword(e.target.value)}
                placeholder="Enter Super Admin password"
                className="w-full px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
              />
            </div>
            <button
              type="submit"
              disabled={isSaSigningIn}
              className="w-full py-2 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {isSaSigningIn ? 'Signing in...' : 'Sign in to Super Admin'}
            </button>
          </form>

          {isDevOrTesting && (
            <div className="p-3 rounded-[4px] border border-blue-200 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-800 text-[12px] space-y-1.5">
              <div className="font-semibold text-[var(--text-primary)]">Testing Credentials (Local / Dev)</div>
              <div className="font-mono text-[11px] text-[var(--text-secondary)] space-y-0.5">
                <div>Email: <strong>{SUPER_ADMIN_TESTING_CREDENTIALS.email}</strong></div>
                <div>Password: <strong>{SUPER_ADMIN_TESTING_CREDENTIALS.password}</strong></div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSaEmail(SUPER_ADMIN_TESTING_CREDENTIALS.email);
                  setSaPassword(SUPER_ADMIN_TESTING_CREDENTIALS.password);
                }}
                className="text-[11px] font-semibold text-[#1e3a8a] dark:text-blue-300 underline"
              >
                Autofill credentials
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {isDevOrTesting && (
              <button
                type="button"
                onClick={() => switchUser('super_admin')}
                className="w-full py-2 rounded-[4px] bg-slate-800 text-white text-[13px] font-semibold hover:opacity-90"
              >
                Switch to Super Admin (Testing)
              </button>
            )}
            <button
              type="button"
              onClick={onBackToApp}
              className="w-full py-2 rounded-[4px] border border-[var(--surface-border)] text-[13px] font-medium hover:bg-[var(--surface-subtle)]"
            >
              Return to Church Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeChurchDetail = effectiveSelectedChurchId
    ? churches.find((c) => c.id === effectiveSelectedChurchId) || null
    : null;

  const handleProvision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setActionError(null);
    try {
      const created = provisionChurch({
        name: name.trim(),
        shortName: (shortName || name).trim(),
        slug: slug.trim() || slugifyChurchName(shortName || name),
        parentChurchId: parentChurchId || null,
        subscriptionTier: tier,
        preset,
        primaryColor,
        adminEmail: adminEmail.trim() || undefined,
        reportHeaderText: reportHeaderText.trim() || undefined,
      });
      setName('');
      setShortName('');
      setSlug('');
      setParentChurchId('');
      setAdminEmail('');
      setReportHeaderText('');
      setShowProvisionForm(false);
      setActionSuccess(`Provisioned "${created.name}" at /c/${created.slug}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to provision church.');
    }
  };

  const handleLifecycleConfirm = ({
    churchId,
    action,
    reason,
    slugConfirm,
    secondApprover,
  }: {
    churchId: string;
    action: LifecycleActionKind;
    reason: string;
    slugConfirm: string;
    secondApprover?: string;
  }) => {
    setActionError(null);
    try {
      if (action === 'EXPIRE') {
        expireChurchImmediately(churchId, reason, slugConfirm, secondApprover);
        setActionSuccess('Church license marked read-only (past_due) and logged.');
      } else if (action === 'SUSPEND') {
        suspendChurch(churchId, reason);
        setActionSuccess('Church suspended and logged.');
      } else if (action === 'REACTIVATE') {
        reactivateChurch(churchId, reason);
        setActionSuccess('Church license reactivated and logged.');
      } else if (action === 'ARCHIVE') {
        archiveChurch(churchId, reason, slugConfirm, secondApprover);
        setActionSuccess('Church archived (data preserved) and logged.');
      } else if (action === 'RESTORE') {
        restoreArchivedChurch(churchId, reason);
        setActionSuccess('Church restored from archive and logged.');
      } else if (action === 'REMOVE') {
        removeChurch(churchId, reason, slugConfirm, secondApprover);
        if (effectiveSelectedChurchId === churchId) {
          navigateToChurch(null);
        }
        setActionSuccess('Church permanently removed and logged.');
      }
      setLifecycleTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to apply lifecycle action.');
    }
  };

  const handleOpenWorkspaceConfirm = (church: ChurchTenant, reason: string) => {
    enterChurchAsSuperAdmin(church.id, reason);
    switchChurch(church.id);
    onBackToApp();
  };

  const renderStatusBadge = (church: ChurchTenant) => {
    const { status, daysRemaining } = deriveTenantLifecycleStatus(church);
    switch (status) {
      case 'ACTIVE':
        return (
          <span className="inline-block px-2 py-0.5 rounded-[4px] border border-emerald-300 bg-emerald-50 text-emerald-800 text-[12px] font-medium tabular-nums">
            Active ({daysRemaining}d)
          </span>
        );
      case 'EXPIRING_SOON':
        return (
          <span className="inline-block px-2 py-0.5 rounded-[4px] border border-amber-300 bg-amber-50 text-amber-800 text-[12px] font-medium tabular-nums">
            Expiring soon ({daysRemaining}d left)
          </span>
        );
      case 'READ_ONLY':
        return (
          <span className="inline-block px-2 py-0.5 rounded-[4px] border border-rose-300 bg-rose-50 text-rose-800 text-[12px] font-medium">
            Read-Only (past_due)
          </span>
        );
      case 'SUSPENDED':
        return (
          <span className="inline-block px-2 py-0.5 rounded-[4px] border border-rose-400 bg-rose-100 text-rose-900 text-[12px] font-medium">
            Suspended
          </span>
        );
      case 'ARCHIVED':
        return (
          <span className="inline-block px-2 py-0.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[var(--text-muted)] text-[12px] font-medium">
            Archived
          </span>
        );
    }
  };

  const getMonthlyPriceGhs = (c: ChurchTenant) =>
    (
      (c.subscriptionTier === 'multi_branch'
        ? platformSettings.multiBranchMonthlyPesewas
        : platformSettings.singleAssemblyMonthlyPesewas) / 100
    ).toFixed(2);

  return (
    <div className="min-h-screen bg-[var(--surface-ground)] text-[var(--text-primary)] p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-5">
        {activeChurchDetail ? (
          <ChurchDetailPage
            church={activeChurchDetail}
            onBack={() => navigateToChurch(null)}
            onOpenRenew={(c) => setRenewTarget(c)}
            onOpenLifecycle={(c, action) => setLifecycleTarget({ church: c, action })}
            onOpenWorkspace={(c) => setOpenWorkspaceTarget(c)}
            onOpenBrandedLogin={(s) => {
              setPreviewSlug(s);
              onOpenBrandedLogin(s);
            }}
          />
        ) : (
          <>
            {/* Header */}
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--surface-border)] pb-4">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={onBackToApp}
                  className="mt-0.5 p-2 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] hover:bg-[var(--surface-subtle)]"
                  title="Back to workspace"
                  aria-label="Back to church workspace"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h1 className="font-serif text-2xl font-bold tracking-tight">
                    Super Admin SaaS Control Plane
                  </h1>
                  <p className="text-[13px] text-[var(--text-secondary)]">
                    Tenant provisioning, offering preset seeding, license billing &amp; cross-tenant audit logs
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[12px]">
                  <span className="text-[var(--text-muted)]">Admin Role:</span>
                  <select
                    aria-label="Super Admin role"
                    value={superAdminRole}
                    onChange={(e) => setSuperAdminRole(e.target.value as SuperAdminRole)}
                    className="bg-transparent font-semibold text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="owner">Owner</option>
                    <option value="billing">Billing</option>
                    <option value="support">Support</option>
                  </select>
                </label>

                <nav className="flex flex-wrap items-center gap-1.5" aria-label="Control plane sections">
                  <button
                    type="button"
                    onClick={() => setActiveTab('tenants')}
                    className={`px-3 py-1.5 rounded-[4px] text-[13px] font-semibold border ${
                      activeTab === 'tenants'
                        ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                        : 'bg-[var(--surface-panel)] border-[var(--surface-border)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    Churches ({churches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('payments')}
                    className={`px-3 py-1.5 rounded-[4px] text-[13px] font-semibold border ${
                      activeTab === 'payments'
                        ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                        : 'bg-[var(--surface-panel)] border-[var(--surface-border)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    Payments ({payments.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className={`px-3 py-1.5 rounded-[4px] text-[13px] font-semibold border ${
                      activeTab === 'audit'
                        ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                        : 'bg-[var(--surface-panel)] border-[var(--surface-border)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    Audit Logs ({auditLogs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('operations')}
                    className={`px-3 py-1.5 rounded-[4px] text-[13px] font-semibold border ${
                      activeTab === 'operations'
                        ? 'bg-[#1e3a8a] text-white border-[#1e3a8a]'
                        : 'bg-[var(--surface-panel)] border-[var(--surface-border)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    Pricing &amp; Reminders
                  </button>
                </nav>

                {canPerformSuperAdminAction('PROVISION') && (
                  <button
                    type="button"
                    onClick={() => setShowProvisionForm((v) => !v)}
                    className="px-3.5 py-1.5 rounded-[4px] bg-emerald-800 text-white text-[13px] font-semibold hover:opacity-90 flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Provision Church</span>
                  </button>
                )}
              </div>
            </header>

            {actionError && (
              <div
                role="alert"
                className="px-4 py-2.5 rounded-[4px] border border-rose-300 bg-rose-50 text-rose-900 text-[13px] flex items-center justify-between gap-2"
              >
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="text-[12px] font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {actionSuccess && (
              <div
                role="status"
                className="px-4 py-2.5 rounded-[4px] border border-emerald-300 bg-emerald-50 text-emerald-900 text-[13px] flex items-center justify-between gap-2"
              >
                <span>{actionSuccess}</span>
                <button
                  type="button"
                  onClick={() => setActionSuccess(null)}
                  className="text-[12px] font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Provision Church Form */}
            {showProvisionForm && (
              <form
                onSubmit={handleProvision}
                className="p-5 rounded-[6px] bg-[var(--surface-panel)] border border-[var(--surface-border)] grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px]"
              >
                <div className="sm:col-span-3 flex items-center justify-between border-b border-[var(--surface-border)] pb-2">
                  <h2 className="font-serif text-base font-semibold">Provision New Church Assembly</h2>
                  <button
                    type="button"
                    onClick={() => setShowProvisionForm(false)}
                    className="text-[12px] text-[var(--text-muted)] hover:underline"
                  >
                    Cancel
                  </button>
                </div>

                <div>
                  <label htmlFor="prov-name" className="block text-[12px] font-semibold mb-1">
                    Church Name *
                  </label>
                  <input
                    id="prov-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!slug) setSlug(slugifyChurchName(e.target.value));
                    }}
                    placeholder="e.g., Bethel Temple Kumasi"
                    className="w-full px-3 py-1.5 text-[15px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  />
                </div>
                <div>
                  <label htmlFor="prov-short" className="block text-[12px] font-semibold mb-1">
                    Short Name
                  </label>
                  <input
                    id="prov-short"
                    type="text"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    placeholder="Bethel Kumasi"
                    className="w-full px-3 py-1.5 text-[15px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  />
                </div>
                <div>
                  <label htmlFor="prov-slug" className="block text-[12px] font-semibold mb-1">
                    URL Slug
                  </label>
                  <input
                    id="prov-slug"
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="bethel-kumasi"
                    className="w-full px-3 py-1.5 text-[15px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="prov-parent" className="block text-[12px] font-semibold mb-1">
                    Headquarters (Optional Branch Parent)
                  </label>
                  <select
                    id="prov-parent"
                    value={parentChurchId}
                    onChange={(e) => {
                      setParentChurchId(e.target.value);
                      setTier(e.target.value ? 'multi_branch' : 'single_assembly');
                    }}
                    className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  >
                    <option value="">Standalone Church / HQ</option>
                    {churches
                      .filter((c) => !c.parentChurchId && !c.isArchived)
                      .map((hq) => (
                        <option key={hq.id} value={hq.id}>
                          Branch under {hq.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="prov-preset" className="block text-[12px] font-semibold mb-1">
                    Offering Preset Template
                  </label>
                  <select
                    id="prov-preset"
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as OnboardingPresetType)}
                    className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  >
                    <option value="STANDARD">Standard (Tithes, General Offering)</option>
                    <option value="CHARISMATIC">Charismatic (Tithes, General, Seed Faith, First Fruit)</option>
                    <option value="CUSTOM">Custom (Blank Slate)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="prov-email" className="block text-[12px] font-semibold mb-1">
                    Initial Church Admin Email
                  </label>
                  <input
                    id="prov-email"
                    type="email"
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@bethelkumasi.org"
                    className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="prov-header" className="block text-[12px] font-semibold mb-1">
                    Report Letterhead Text
                  </label>
                  <input
                    id="prov-header"
                    type="text"
                    value={reportHeaderText}
                    onChange={(e) => setReportHeaderText(e.target.value)}
                    placeholder="Adum, Kumasi, Ghana | Tel: +233..."
                    className="w-full px-3 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div>
                    <label htmlFor="prov-color" className="block text-[12px] font-semibold mb-1">
                      Color
                    </label>
                    <input
                      id="prov-color"
                      type="color"
                      value={primaryColor}
                      onChange={(e) => setPrimaryColor(e.target.value)}
                      className="h-9 w-12 rounded-[4px] border border-[var(--surface-border)]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="flex-1 py-2 rounded-[4px] bg-[#1e3a8a] text-white text-[13px] font-semibold hover:opacity-90"
                  >
                    Create &amp; Seed Categories
                  </button>
                </div>
              </form>
            )}

            {/* Main Sections */}
            {activeTab === 'tenants' && (
              <div className="space-y-4">
                {/* Ledger Summary Strip */}
                <section
                  aria-label="Platform portfolio summary"
                  className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-[var(--surface-border)] rounded-[6px] bg-[var(--surface-panel)] divide-y sm:divide-y-0 sm:divide-x divide-[var(--surface-border)]"
                >
                  <div className="px-4 py-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Total churches
                    </div>
                    <div className="text-xl font-bold tabular-nums mt-0.5">{metrics.totalChurches}</div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Active
                    </div>
                    <div className="text-xl font-bold tabular-nums text-emerald-800 mt-0.5">
                      {metrics.activeCount}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Expiring within 30d
                    </div>
                    <div className="text-xl font-bold tabular-nums text-amber-800 mt-0.5">
                      {metrics.expiringSoonCount}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Read-only / Expired
                    </div>
                    <div className="text-xl font-bold tabular-nums text-[#b91c1c] mt-0.5">
                      {metrics.readOnlyCount + metrics.suspendedCount}
                    </div>
                  </div>
                  <div className="px-4 py-3 col-span-2 sm:col-span-1">
                    <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                      Monthly Recurring Revenue
                    </div>
                    <div className="text-xl font-bold tabular-nums mt-0.5">
                      GHS {(metrics.mrrPesewas / 100).toLocaleString('en-GH', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </section>

                {/* Filter & Toolbar */}
                <div className="p-3 rounded-[6px] bg-[var(--surface-panel)] border border-[var(--surface-border)] flex flex-wrap items-center gap-2.5 text-[13px]">
                  <div className="relative flex-1 min-w-[210px]">
                    <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Search churches"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name, slug, or contact email..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] text-[14px]"
                    />
                  </div>

                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                    className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  >
                    <option value="ALL_ACTIVE">All active &amp; read-only</option>
                    <option value="ACTIVE">Active</option>
                    <option value="EXPIRING_SOON">Expiring soon (≤30d)</option>
                    <option value="READ_ONLY">Read-Only / Expired</option>
                    <option value="SUSPENDED">Suspended</option>
                    <option value="ARCHIVED">Archived</option>
                    <option value="ALL">All (incl. archived)</option>
                  </select>

                  <select
                    aria-label="Filter by hierarchy type"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                    className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  >
                    <option value="ALL">All types</option>
                    <option value="STANDALONE">Standalone</option>
                    <option value="HQ">Headquarters</option>
                    <option value="BRANCH">Branch</option>
                  </select>

                  <select
                    aria-label="Filter by plan"
                    value={planFilter}
                    onChange={(e) => setPlanFilter(e.target.value as PlanFilter)}
                    className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  >
                    <option value="ALL">All plans</option>
                    <option value="single_assembly">Single Assembly</option>
                    <option value="multi_branch">Multi-Branch / HQ</option>
                  </select>

                  <select
                    aria-label="Sort churches"
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as SortKey)}
                    className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
                  >
                    <option value="name">Sort: Name (A–Z)</option>
                    <option value="expiry">Sort: Expiry date</option>
                    <option value="activity">Sort: Last activity</option>
                  </select>

                  <div className="flex items-center rounded-[4px] border border-[var(--surface-border)] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setViewMode('hierarchy')}
                      className={`px-2.5 py-1.5 text-[12px] font-medium ${
                        viewMode === 'hierarchy'
                          ? 'bg-[#1e3a8a] text-white'
                          : 'bg-[var(--surface-ground)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      Hierarchy
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('flat')}
                      className={`px-2.5 py-1.5 text-[12px] font-medium border-l border-[var(--surface-border)] ${
                        viewMode === 'flat'
                          ? 'bg-[#1e3a8a] text-white'
                          : 'bg-[var(--surface-ground)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      Flat
                    </button>
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowColumnMenu((v) => !v)}
                      className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] text-[12px] font-medium flex items-center gap-1.5 hover:bg-[var(--surface-subtle)]"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Columns</span>
                    </button>
                    {showColumnMenu && (
                      <div className="absolute right-0 mt-1 w-52 p-3 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] shadow-md z-20 space-y-2 text-[12px]">
                        <div className="font-semibold text-[var(--text-secondary)]">Optional columns</div>
                        {(
                          [
                            ['planPrice', 'Plan & price (GHS)'],
                            ['officers', 'Officers count'],
                            ['lastActivity', 'Last activity'],
                            ['primaryContact', 'Primary contact'],
                          ] as Array<[keyof ColumnVisibility, string]>
                        ).map(([key, label]) => (
                          <label key={key} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={extraColumns[key]}
                              onChange={(e) =>
                                setExtraColumns((prev) => ({ ...prev, [key]: e.target.checked }))
                              }
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Empty State */}
                {hierarchicalRows.length === 0 ? (
                  <div className="p-8 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-center space-y-2">
                    <p className="font-serif text-base font-semibold">No church assemblies match these filters</p>
                    <p className="text-[13px] text-[var(--text-muted)]">
                      Adjust your search query, status filter, or plan selection to view tenants.
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-2 px-3.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[13px] font-medium hover:bg-[var(--surface-ground)]"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block rounded-[6px] bg-[var(--surface-panel)] border border-[var(--surface-border)] overflow-x-auto">
                      <table className="w-full text-left text-[13px]">
                        <thead className="border-b border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] uppercase text-[11px] tracking-wider">
                          <tr>
                            <th className="py-3 px-4">Church / Assembly</th>
                            <th className="py-3 px-4">Slug &amp; Hierarchy</th>
                            <th className="py-3 px-4">Offerings</th>
                            {extraColumns.planPrice && <th className="py-3 px-4">Plan &amp; Price</th>}
                            {extraColumns.officers && <th className="py-3 px-4">Officers</th>}
                            {extraColumns.lastActivity && <th className="py-3 px-4">Last Activity</th>}
                            {extraColumns.primaryContact && <th className="py-3 px-4">Primary Contact</th>}
                            <th className="py-3 px-4">License Status</th>
                            <th className="py-3 px-4">Expires</th>
                            <th className="py-3 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--surface-border)]">
                          {hierarchicalRows.map(({ church, depth, branchCount }) => {
                            const catCount = allCategories.filter(
                              (cat) => cat.churchId === church.id && cat.isActive
                            ).length;
                            const parent = church.parentChurchId
                              ? churches.find((p) => p.id === church.parentChurchId)
                              : null;
                            const { status } = deriveTenantLifecycleStatus(church);
                            const isHqRow = !church.parentChurchId && branchCount > 0;
                            const isExpanded = expandedHqIds[church.id] !== false;

                            return (
                              <tr key={church.id} className="hover:bg-[var(--surface-subtle)]/40">
                                <td className="py-3 px-4">
                                  <div className={`flex items-center gap-2 ${depth > 0 ? 'pl-6' : ''}`}>
                                    {isHqRow ? (
                                      <button
                                        type="button"
                                        aria-label={`Toggle branches for ${church.name}`}
                                        onClick={() =>
                                          setExpandedHqIds((prev) => ({
                                            ...prev,
                                            [church.id]: !isExpanded,
                                          }))
                                        }
                                        className="p-0.5 rounded-[4px] hover:bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="w-3.5 h-3.5" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    ) : depth > 0 ? (
                                      <span className="text-[var(--text-muted)] text-[12px]">↳</span>
                                    ) : null}
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                                      style={{ backgroundColor: church.primaryColor }}
                                    />
                                    <div>
                                      <button
                                        type="button"
                                        onClick={() => navigateToChurch(church.id)}
                                        className="font-semibold text-left hover:text-[#1e3a8a] hover:underline"
                                      >
                                        {church.name}
                                      </button>
                                      <div className="text-[11px] text-[var(--text-muted)]">
                                        {church.shortName}
                                        {isHqRow && ` • ${branchCount} branch${branchCount === 1 ? '' : 'es'}`}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-medium text-[#1e3a8a] tabular-nums">
                                    /c/{church.slug}
                                  </div>
                                  <div className="text-[11px] text-[var(--text-muted)]">
                                    {parent
                                      ? `Branch of ${parent.shortName}`
                                      : church.subscriptionTier === 'multi_branch' || isHqRow
                                      ? 'Headquarters'
                                      : 'Standalone'}
                                  </div>
                                </td>
                                <td className="py-3 px-4 tabular-nums">
                                  {catCount} active streams
                                </td>
                                {extraColumns.planPrice && (
                                  <td className="py-3 px-4 tabular-nums">
                                    <div>
                                      {church.subscriptionTier === 'multi_branch'
                                        ? 'Multi-Branch'
                                        : 'Single Assembly'}
                                    </div>
                                    <div className="text-[11px] text-[var(--text-muted)]">
                                      GHS {getMonthlyPriceGhs(church)}/mo
                                    </div>
                                  </td>
                                )}
                                {extraColumns.officers && (
                                  <td className="py-3 px-4 tabular-nums">
                                    {church.officersCount ?? 0}
                                  </td>
                                )}
                                {extraColumns.lastActivity && (
                                  <td className="py-3 px-4 text-[12px] text-[var(--text-muted)] tabular-nums">
                                    {church.lastActivityAt
                                      ? formatAccraTimestamp(church.lastActivityAt)
                                      : '—'}
                                  </td>
                                )}
                                {extraColumns.primaryContact && (
                                  <td className="py-3 px-4 text-[12px]">
                                    <div>{church.primaryContactName || '—'}</div>
                                    <div className="text-[11px] text-[var(--text-muted)]">
                                      {church.primaryContactEmail || church.email || ''}
                                    </div>
                                  </td>
                                )}
                                <td className="py-3 px-4">{renderStatusBadge(church)}</td>
                                <td className="py-3 px-4 tabular-nums text-[var(--text-secondary)]">
                                  {formatDate(church.subscriptionExpiresAt.slice(0, 10))}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => navigateToChurch(church.id)}
                                      className="px-2.5 py-1 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] hover:bg-[var(--surface-subtle)] text-[12px] font-medium"
                                    >
                                      View details
                                    </button>
                                    {canPerformSuperAdminAction('RENEW_BILLING') && (
                                      <button
                                        type="button"
                                        onClick={() => setRenewTarget(church)}
                                        className="px-2.5 py-1 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] hover:bg-[var(--surface-subtle)] text-[12px] font-medium"
                                      >
                                        Renew
                                      </button>
                                    )}
                                    {status === 'ARCHIVED' ? (
                                      canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLifecycleTarget({ church, action: 'RESTORE' })
                                          }
                                          className="px-2.5 py-1 rounded-[4px] border border-emerald-300 text-emerald-800 hover:bg-emerald-50 text-[12px] font-medium"
                                        >
                                          Restore
                                        </button>
                                      )
                                    ) : status === 'READ_ONLY' || status === 'SUSPENDED' ? (
                                      canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLifecycleTarget({ church, action: 'REACTIVATE' })
                                          }
                                          className="px-2.5 py-1 rounded-[4px] border border-emerald-300 text-emerald-800 hover:bg-emerald-50 text-[12px] font-medium"
                                        >
                                          Reactivate
                                        </button>
                                      )
                                    ) : (
                                      canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLifecycleTarget({ church, action: 'EXPIRE' })
                                          }
                                          className="px-2.5 py-1 rounded-[4px] border border-rose-300 text-[#b91c1c] hover:bg-rose-50 text-[12px] font-medium"
                                        >
                                          Expire
                                        </button>
                                      )
                                    )}
                                    {canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && church.id !== DEFAULT_CHURCH_ID && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLifecycleTarget({ church, action: 'REMOVE' })
                                        }
                                        className="px-2.5 py-1 rounded-[4px] border border-rose-300 text-[#b91c1c] hover:bg-rose-50 text-[12px] font-medium"
                                      >
                                        Remove
                                      </button>
                                    )}
                                    {canPerformSuperAdminAction('RESET_USER_ACCESS') && !church.isArchived && (
                                      <button
                                        type="button"
                                        onClick={() => setOpenWorkspaceTarget(church)}
                                        className="px-2.5 py-1 rounded-[4px] bg-[#1e3a8a] text-white text-[12px] font-medium hover:opacity-90"
                                      >
                                        Open App
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPreviewSlug(church.slug);
                                        onOpenBrandedLogin(church.slug);
                                      }}
                                      className="p-1.5 rounded-[4px] border border-[var(--surface-border)] hover:bg-[var(--surface-subtle)]"
                                      title={`Preview branded portal /c/${church.slug}`}
                                      aria-label={`Preview branded portal for ${church.name}`}
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards (<768px / 360px support) */}
                    <div className="md:hidden space-y-3">
                      {hierarchicalRows.map(({ church, depth }) => {
                        const catCount = allCategories.filter(
                          (cat) => cat.churchId === church.id && cat.isActive
                        ).length;
                        const { status } = deriveTenantLifecycleStatus(church);
                        return (
                          <div
                            key={church.id}
                            className={`p-4 rounded-[6px] border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-3 ${
                              depth > 0 ? 'ml-4 border-l-2 border-l-[#1e3a8a]' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <span
                                  className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                                  style={{ backgroundColor: church.primaryColor }}
                                />
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => navigateToChurch(church.id)}
                                    className="font-semibold text-[15px] text-left hover:underline"
                                  >
                                    {church.name}
                                  </button>
                                  <div className="text-[12px] text-[#1e3a8a] tabular-nums">
                                    /c/{church.slug}
                                  </div>
                                </div>
                              </div>
                              {renderStatusBadge(church)}
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[12px] text-[var(--text-secondary)]">
                              <div>
                                <span className="text-[var(--text-muted)]">Offerings: </span>
                                <span className="tabular-nums font-medium">{catCount} active</span>
                              </div>
                              <div>
                                <span className="text-[var(--text-muted)]">Expires: </span>
                                <span className="tabular-nums font-medium">
                                  {formatDate(church.subscriptionExpiresAt.slice(0, 10))}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--surface-border)]">
                              <button
                                type="button"
                                onClick={() => navigateToChurch(church.id)}
                                className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] text-[12px] font-medium"
                              >
                                View details
                              </button>
                              {canPerformSuperAdminAction('RENEW_BILLING') && (
                                <button
                                  type="button"
                                  onClick={() => setRenewTarget(church)}
                                  className="px-2.5 py-1.5 rounded-[4px] border border-[var(--surface-border)] text-[12px] font-medium"
                                >
                                  Renew
                                </button>
                              )}
                              {status === 'ARCHIVED'
                                ? canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLifecycleTarget({ church, action: 'RESTORE' })
                                      }
                                      className="px-2.5 py-1.5 rounded-[4px] border border-emerald-300 text-emerald-800 text-[12px] font-medium"
                                    >
                                      Restore
                                    </button>
                                  )
                                : status === 'READ_ONLY' || status === 'SUSPENDED'
                                ? canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLifecycleTarget({ church, action: 'REACTIVATE' })
                                      }
                                      className="px-2.5 py-1.5 rounded-[4px] border border-emerald-300 text-emerald-800 text-[12px] font-medium"
                                    >
                                      Reactivate
                                    </button>
                                  )
                                : canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLifecycleTarget({ church, action: 'EXPIRE' })
                                      }
                                      className="px-2.5 py-1.5 rounded-[4px] border border-rose-300 text-[#b91c1c] text-[12px] font-medium"
                                    >
                                      Expire
                                    </button>
                                  )}
                              {canPerformSuperAdminAction('EXPIRE_SUSPEND_ARCHIVE') && church.id !== DEFAULT_CHURCH_ID && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLifecycleTarget({ church, action: 'REMOVE' })
                                  }
                                  className="px-2.5 py-1.5 rounded-[4px] border border-rose-300 text-[#b91c1c] text-[12px] font-medium"
                                >
                                  Remove
                                </button>
                              )}
                              {canPerformSuperAdminAction('RESET_USER_ACCESS') && !church.isArchived && (
                                <button
                                  type="button"
                                  onClick={() => setOpenWorkspaceTarget(church)}
                                  className="px-2.5 py-1.5 rounded-[4px] bg-[#1e3a8a] text-white text-[12px] font-medium"
                                >
                                  Open App
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}

                <div className="text-[12px] text-[var(--text-muted)]">
                  Reminder cadence: {SUPER_ADMIN_PLATFORM_CONFIG.defaultReminderOffsetsDays.join(', ')} days before expiry • Grace window: {platformSettings.gracePeriodDays} days • All timestamps shown in Africa/Accra (GMT)
                </div>
              </div>
            )}

            {activeTab === 'payments' && (
              <PaymentsTabSection onOpenRenew={(c) => setRenewTarget(c)} />
            )}

            {activeTab === 'audit' && (
              <AuditLogsSection logs={auditLogs} churches={churches} />
            )}

            {activeTab === 'operations' && <PlatformOperationsSection />}
          </>
        )}
      </div>

      {/* Modals */}
      <RenewLicenseModal
        church={renewTarget}
        settings={platformSettings}
        onClose={() => setRenewTarget(null)}
        onConfirm={(params) => {
          setActionError(null);
          try {
            recordLicenseRenewalPayment(params);
            setActionSuccess('Payment recorded and church license extended.');
            setRenewTarget(null);
          } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Unable to record renewal.');
          }
        }}
      />

      <LifecycleConfirmModal
        church={lifecycleTarget?.church || null}
        action={lifecycleTarget?.action || null}
        onClose={() => setLifecycleTarget(null)}
        onConfirm={handleLifecycleConfirm}
      />

      <OpenWorkspaceReasonModal
        church={openWorkspaceTarget}
        onClose={() => setOpenWorkspaceTarget(null)}
        onConfirm={handleOpenWorkspaceConfirm}
      />
    </div>
  );
};
