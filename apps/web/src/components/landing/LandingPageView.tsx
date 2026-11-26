import React, { useEffect, useRef, useState } from 'react';
import {
  WifiOff,
  ShieldCheck,
  Users,
  ClipboardCheck,
  Check,
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  Mail,
  MessageCircle,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext.js';
import { slugifyChurchName, type OnboardingPresetType, type SubscriptionTier } from '@church/domain';
import { FloatingLedgerBackground } from './FloatingLedgerBackground.js';
import { PhoneCountingMockup } from './LandingVisuals.js';
import { LANDING_SITE_CONFIG } from '../../config/landingConfig.js';
import { getSupabaseClient } from '@church/db';

interface LandingPageViewProps {
  onNavigateLogin: (slug?: string) => void;
  onNavigateApp?: () => void;
}

type ReportTabKey = 'counting' | 'voucher' | 'cashbook';

const REPORT_TABS: readonly {
  readonly key: ReportTabKey;
  readonly label: string;
  readonly title: string;
  readonly description: string;
  readonly imageSrc: string;
  readonly imageAlt: string;
}[] = [
  {
    key: 'counting',
    label: 'Counting sheet',
    title: 'Sunday counting sheet',
    description:
      'Record Ghana Cedi notes and coins from GHS 200 down to 10 pesewas alongside Mobile Money and cheques, signed by two counters before posting.',
    imageSrc: '/images/landing/report-counting-sheet.webp',
    imageAlt:
      'Sample Sunday counting sheet for Demo Assembly showing cash denominations, Mobile Money, cheques, and two-counter sign-off',
  },
  {
    key: 'voucher',
    label: 'Payment voucher',
    title: 'Approved payment voucher',
    description:
      'Track every church disbursement from request to payment with clear separation between who requests, who prepares, and who approves.',
    imageSrc: '/images/landing/report-payment-voucher.webp',
    imageAlt:
      'Sample approved payment voucher for Demo Assembly showing payee details, expenditure breakdown, and three-step approval trail',
  },
  {
    key: 'cashbook',
    label: 'Cashbook summary',
    title: 'Monthly cashbook and fund summary',
    description:
      'Review cash on hand, bank balances, and Mobile Money alongside restricted and unrestricted fund totals, ready for PDF or Excel export.',
    imageSrc: '/images/landing/report-cashbook-summary.webp',
    imageAlt:
      'Sample monthly cashbook and fund summary for Demo Assembly showing cash, bank, Mobile Money, and restricted fund balances',
  },
];

const FAQ_ITEMS = [
  {
    id: 'faq-offline',
    question: 'Does it work without internet?',
    answer:
      'Yes. Your counting team and treasurer can record Sunday offerings, cash denominations, and draft entries on a phone even during power outages or poor network coverage. Saved work syncs automatically when your connection returns.',
  },
  {
    id: 'faq-security',
    question: 'Is our data safe and separated from other churches?',
    answer:
      'Yes. Each church has its own separate workspace and database access rules so officers only see records for their assigned church. Local data saved on a shared device is cleared when you sign out.',
  },
  {
    id: 'faq-payments',
    question: 'Can we record MoMo, bank transfers, and cheques?',
    answer:
      'Yes. Sunday counting sheets and direct receipts keep physical cash, Mobile Money (MTN MoMo, Telecel Cash, AT Money), bank transfers, and cheques separate so every channel reconciles cleanly.',
  },
  {
    id: 'faq-exports',
    question: 'Can we export reports to PDF and Excel?',
    answer:
      'Yes. Counting sheets, approved payment vouchers, member giving statements, trial balances, and cashbook summaries print cleanly with your church letterhead and export to PDF, formatted Excel (.xlsx), and CSV.',
  },
  {
    id: 'faq-branches',
    question: 'Can denominations oversee multiple branches?',
    answer:
      'Yes. Multi-branch churches can link branch assemblies under one denomination structure. Authorised overseers and auditors can review assigned branches, and offering streams support optional remittance percentages.',
  },
  {
    id: 'faq-android',
    question: 'Does it work on basic Android phones?',
    answer:
      'Yes. It opens directly in Chrome or Edge on standard Android phones with no app-store download needed, and you can pin it to your home screen with your church name and icon.',
  },
] as const;

const HOW_IT_WORKS_STEPS = [
  {
    number: '1',
    title: 'Register your church',
    description:
      'Set up your church details, choose your offering streams, and get your church’s own web address in minutes.',
  },
  {
    number: '2',
    title: 'Count on Sunday',
    description:
      'Two counters enter cash notes, coins, Mobile Money, and cheques on a phone — even offline during power cuts.',
  },
  {
    number: '3',
    title: 'Approve and report',
    description:
      'Treasurers and pastors approve payment vouchers and share PDF or Excel fund reports with the finance committee.',
  },
] as const;

const SECURITY_ITEMS = [
  {
    icon: WifiOff,
    title: 'Offline working',
    description:
      'Counting sheets and receipts save on the device when internet drops and queue automatically for sync when you reconnect.',
  },
  {
    icon: ShieldCheck,
    title: 'Separation between churches',
    description:
      'Database access policies restrict every query to your church account, and local device storage is isolated per church.',
  },
  {
    icon: Users,
    title: 'Defined officer roles',
    description:
      'Separate permissions for Counting Team, Finance Secretary, Treasurer, Pastor or Elder, Department Head, and Auditor.',
  },
  {
    icon: ClipboardCheck,
    title: 'Approval trail',
    description:
      'Counting sheets require two distinct counters, and payment vouchers record who requested, prepared, and approved each step.',
  },
] as const;

interface FieldErrors {
  churchName?: string;
  adminEmail?: string;
  adminPassword?: string;
  confirmPassword?: string;
  general?: string;
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({ onNavigateLogin }) => {
  const { provisionChurch, setPreviewSlug } = useTenant();
  const heroRef = useRef<HTMLElement | null>(null);
  const mobileMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeReportTab, setActiveReportTab] = useState<ReportTabKey>('counting');
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  // Registration form state
  const [churchName, setChurchName] = useState('');
  const [shortName, setShortName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [tier, setTier] = useState<SubscriptionTier>('single_assembly');
  const [preset, setPreset] = useState<OnboardingPresetType>('CHARISMATIC');
  const [primaryColor, setPrimaryColor] = useState('#101C4D');
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Close mobile menu on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        mobileMenuBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleChurchNameChange = (value: string) => {
    setChurchName(value);
    if (fieldErrors.churchName || fieldErrors.general) {
      setFieldErrors((prev) => ({ ...prev, churchName: undefined, general: undefined }));
    }
    if (!slugManuallyEdited) {
      setSlug(slugifyChurchName(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugManuallyEdited(true);
    setSlug(slugifyChurchName(value));
  };

  const scrollToSection = (
    e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
    sectionId: string
  ) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectPlan = (selectedTier: SubscriptionTier) => {
    setTier(selectedTier);
    const el = document.getElementById('register');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: FieldErrors = {};

    const cleanName = churchName.trim();
    const cleanEmail = adminEmail.trim();
    const cleanSlug = slug.trim() || slugifyChurchName(shortName || cleanName);

    if (cleanName.length < 2) {
      errors.churchName = 'Enter your church full name.';
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.adminEmail = 'Enter a valid administrator email address.';
    }
    if (adminPassword.length < 12) {
      errors.adminPassword = 'Password must be at least 12 characters long.';
    }
    if (!confirmPassword || adminPassword !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match. Re-enter the same password.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      // Server-side validation RPC when Supabase is configured and reachable
      const supabaseClient = getSupabaseClient();
      if (supabaseClient) {
        try {
          const { error: rpcError } = await supabaseClient.rpc('validate_church_registration_payload', {
            p_church_name: cleanName,
            p_slug: cleanSlug,
            p_admin_email: cleanEmail,
            p_admin_password: adminPassword,
            p_confirm_password: confirmPassword,
          });
          if (
            rpcError &&
            !rpcError.message.includes('Could not find the function') &&
            !/fetch|network|failed to fetch/i.test(rpcError.message)
          ) {
            setFieldErrors({ general: rpcError.message });
            return;
          }
        } catch {
          // Offline / unreachable cloud fallback: client + TenantContext 12-char validation still enforced
        }
      }

      const created = provisionChurch({
        name: cleanName,
        shortName: (shortName || cleanName).trim(),
        slug: cleanSlug,
        subscriptionTier: tier,
        preset,
        primaryColor,
        adminEmail: cleanEmail,
        adminPassword,
        confirmPassword,
        requireStrongPassword: true,
      });

      setCreatedSlug(created.slug);
      setCreatedEmail(created.email || cleanEmail);
      setChurchName('');
      setShortName('');
      setSlug('');
      setSlugManuallyEdited(false);
      setAdminEmail('');
      setAdminPassword('');
      setConfirmPassword('');
    } catch (err) {
      setFieldErrors({
        general: err instanceof Error ? err.message : 'Unable to create church workspace right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const liveSlugPreview =
    slug.trim() || slugifyChurchName(shortName || churchName) || 'your-church';

  const activeReport =
    REPORT_TABS.find((tab) => tab.key === activeReportTab) ?? REPORT_TABS[0]!;

  const handleReportTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = REPORT_TABS[(idx + 1) % REPORT_TABS.length]!;
      setActiveReportTab(next.key);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = REPORT_TABS[(idx - 1 + REPORT_TABS.length) % REPORT_TABS.length]!;
      setActiveReportTab(prev.key);
    }
  };

  const navLinks = [
    { id: 'how-it-works', label: 'How it works' },
    { id: 'reports', label: 'Reports' },
    { id: 'security', label: 'Security' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'register', label: 'Register' },
  ] as const;

  const hasPolicies = Boolean(
    LANDING_SITE_CONFIG.privacyPolicyHref || LANDING_SITE_CONFIG.dataProtectionHref
  );

  return (
    <div className="landing-page min-h-screen overflow-x-hidden bg-[#FFFFFF] text-[#111827]">
      {/* Skip to content link for keyboard navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-[4px] focus:bg-[#101C4D] focus:text-white focus:font-ui focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* 1. Sticky Navigation (Glass effect #1) */}
      <header className="landing-glass-nav sticky top-0 z-40">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center min-h-[44px] min-w-0 focus-visible:outline-2 focus-visible:outline-[#2547D0] rounded-[4px]"
          >
            <img
              src="/images/brand/dycsonledger-logo-transparent.webp"
              alt="DycsonLedger — Church Accounting Software"
              width={180}
              height={69}
              className="h-10 sm:h-11 w-auto object-contain"
            />
            <span className="sr-only">DycsonLedger</span>
          </a>

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-[15px] font-semibold text-[#4B5563]"
          >
            {navLinks.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToSection(e, item.id)}
                className="min-h-[44px] inline-flex items-center whitespace-nowrap hover:text-[#101C4D] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#2547D0] rounded-[4px] px-1"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Desktop Login CTA + Mobile/Tablet Menu Button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateLogin()}
              className="hidden sm:inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-[4px] bg-[#2547D0] hover:bg-[#1D3AB5] text-[#FFFFFF] text-[15px] font-semibold whitespace-nowrap transition-colors duration-150"
            >
              <span>Church login</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              ref={mobileMenuBtnRef}
              type="button"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-[4px] border border-[#DCE3F4] text-[#111827] hover:bg-[#F4F7FF] transition-colors duration-150"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Accessible Mobile & Tablet Menu */}
        {mobileMenuOpen && (
          <nav
            id="landing-mobile-menu"
            aria-label="Mobile navigation"
            className="lg:hidden border-t border-[#DCE3F4] bg-[#FFFFFF] px-4 py-4 space-y-1 shadow-md"
          >
            {navLinks.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToSection(e, item.id)}
                className="flex items-center min-h-[44px] px-3 rounded-[4px] text-[16px] font-semibold text-[#111827] hover:bg-[#F4F7FF] transition-colors duration-150"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigateLogin();
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-[4px] bg-[#2547D0] hover:bg-[#1D3AB5] text-[#FFFFFF] text-[15px] font-semibold transition-colors duration-150"
              >
                <span>Church login</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content">
        {/* 2. Hero (Navy) */}
        <section
          id="top"
          ref={heroRef}
          className="relative overflow-hidden bg-[#101C4D] text-[#FFFFFF]"
        >
          <FloatingLedgerBackground heroRef={heroRef} />

          <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <h1 className="text-[32px] sm:text-[40px] lg:text-[48px] font-semibold tracking-tight leading-[1.15] text-[#FFFFFF]">
                Church accounting that never stops,{' '}
                <span className="text-[#F5B62E]">even when the power goes.</span>
              </h1>

              <p className="text-[16px] sm:text-[18px] text-[#C9D4F5] leading-[1.55] max-w-[580px]">
                Count Sunday offerings on your phone, even offline. Approve payments and review fund
                reports from anywhere.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <a
                  href="#register"
                  onClick={(e) => scrollToSection(e, 'register')}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-[4px] bg-[#F5B62E] hover:bg-[#E5A61E] text-[#101C4D] font-ui text-[16px] font-semibold transition-colors duration-150"
                >
                  <span>Register your church</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>

              <p className="text-[14px] text-[#C9D4F5] pt-1">
                Cash, MoMo and cheques · PDF and Excel reports
              </p>
            </div>

            <div className="lg:col-span-5 flex justify-center lg:justify-end">
              <PhoneCountingMockup />
            </div>
          </div>
        </section>

        {/* 3. Pilot churches (Rendered ONLY when approved quotes exist in config) */}
        {LANDING_SITE_CONFIG.pilotChurchQuotes.length > 0 && (
          <section aria-label="Pilot churches" className="bg-[#FFFFFF] border-b border-[#DCE3F4]">
            <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
              <h2 className="text-[26px] sm:text-[32px] font-semibold text-[#111827] tracking-tight">
                Trusted by pilot churches in Ghana
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {LANDING_SITE_CONFIG.pilotChurchQuotes.map((item) => (
                  <blockquote
                    key={item.id}
                    className="p-6 rounded-[8px] border border-[#DCE3F4] bg-[#FFFFFF] space-y-4"
                  >
                    <p className="text-[16px] sm:text-[17px] text-[#111827] leading-[1.55]">
                      “{item.quote}”
                    </p>
                    <footer className="flex items-center gap-3 pt-2 border-t border-[#DCE3F4]">
                      {item.logoUrl && (
                        <img
                          src={item.logoUrl}
                          alt={`${item.churchName} logo`}
                          loading="lazy"
                          className="w-10 h-10 rounded-[4px] object-contain"
                        />
                      )}
                      <div>
                        <p className="font-ui text-[15px] font-semibold text-[#111827]">
                          {item.speakerName}
                        </p>
                        <p className="text-[14px] text-[#4B5563]">
                          {item.speakerRole}, {item.churchName} · {item.location}
                        </p>
                      </div>
                    </footer>
                  </blockquote>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 4. How it works (Tint, no cards, large numbers 1-2-3 joined by a line) */}
        <section id="how-it-works" className="bg-[#F4F7FF] py-16 sm:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-[640px] space-y-3">
              <h2 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#111827]">
                How it works
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#4B5563] leading-[1.55]">
                Built around the real rhythm of Sunday counting and Monday finance committee review.
              </p>
            </div>

            <div className="relative">
              {/* Desktop horizontal connector line */}
              <div
                aria-hidden="true"
                className="hidden md:block absolute top-7 left-7 right-7 h-[2px] bg-[#C9D4F5]"
              />
              {/* Mobile vertical connector line */}
              <div
                aria-hidden="true"
                className="md:hidden absolute top-7 bottom-7 left-7 w-[2px] bg-[#C9D4F5]"
              />

              <ol className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12 relative z-10">
                {HOW_IT_WORKS_STEPS.map((step) => (
                  <li
                    key={step.number}
                    className="flex md:flex-col items-start gap-5 md:gap-5"
                  >
                    <span className="w-14 h-14 rounded-full bg-[#101C4D] text-[#FFFFFF] font-ui text-[22px] font-semibold inline-flex items-center justify-center shrink-0 tabular-nums ring-4 ring-[#F4F7FF]">
                      {step.number}
                    </span>
                    <div className="space-y-2 pt-1 md:pt-0">
                      <h3 className="text-[20px] font-semibold text-[#111827] leading-snug">
                        {step.title}
                      </h3>
                      <p className="text-[16px] text-[#4B5563] leading-[1.55]">
                        {step.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* 5. Reports (White — Tabs on desktop, swipeable strip on phones, compressed lazy-loaded real screenshots) */}
        <section id="reports" className="bg-[#FFFFFF] py-16 sm:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="max-w-[680px] space-y-3">
              <h2 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#111827]">
                Reports ready for your finance committee
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#4B5563] leading-[1.55]">
                Every report carries your church name and logo. Below are sample views using
                fictional records for Demo Assembly.
              </p>
            </div>

            {/* Desktop Tabbed Preview */}
            <div className="hidden md:block space-y-6">
              <div
                role="tablist"
                aria-label="Sample church reports"
                className="flex items-center gap-2 border-b border-[#DCE3F4]"
              >
                {REPORT_TABS.map((tab, idx) => {
                  const selected = tab.key === activeReportTab;
                  return (
                    <button
                      key={tab.key}
                      id={`report-tab-${tab.key}`}
                      role="tab"
                      type="button"
                      aria-selected={selected}
                      aria-controls={`report-panel-${tab.key}`}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setActiveReportTab(tab.key)}
                      onKeyDown={(e) => handleReportTabKeyDown(e, idx)}
                      className={`min-h-[44px] px-5 pb-3 pt-2 text-[16px] font-semibold border-b-2 transition-colors duration-150 ${
                        selected
                          ? 'border-[#2547D0] text-[#2547D0]'
                          : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div
                id={`report-panel-${activeReport.key}`}
                role="tabpanel"
                aria-labelledby={`report-tab-${activeReport.key}`}
                className="space-y-4"
              >
                <p className="text-[16px] text-[#4B5563] max-w-[760px] leading-[1.55]">
                  {activeReport.description}
                </p>
                <div className="rounded-[8px] border border-[#DCE3F4] bg-[#F4F7FF] p-3 shadow-lg">
                  <img
                    src={activeReport.imageSrc}
                    alt={activeReport.imageAlt}
                    width={1200}
                    height={760}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-auto rounded-[6px] block"
                  />
                </div>
              </div>
            </div>

            {/* Mobile Swipeable Reports Strip (next item partly visible, no auto-play) */}
            <div className="md:hidden">
              <div
                className="landing-reports-strip flex gap-4 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-2"
                aria-label="Swipe through sample church reports"
              >
                {REPORT_TABS.map((tab) => (
                  <article
                    key={tab.key}
                    className="w-[86%] shrink-0 snap-start space-y-3"
                  >
                    <div className="rounded-[8px] border border-[#DCE3F4] bg-[#F4F7FF] p-2 shadow-sm">
                      <img
                        src={tab.imageSrc}
                        alt={tab.imageAlt}
                        width={1200}
                        height={760}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-auto rounded-[4px] block"
                      />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-[18px] font-semibold text-[#111827]">
                        {tab.title}
                      </h3>
                      <p className="text-[15px] text-[#4B5563] leading-[1.55]">
                        {tab.description}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6. Security (Royal — icons and short text directly on background) */}
        <section id="security" className="bg-[#2547D0] text-[#FFFFFF] py-16 sm:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-[660px] space-y-3">
              <h2 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#FFFFFF]">
                Built for careful church stewardship
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#E6ECFF] leading-[1.55]">
                Practical controls that protect your church’s offerings, approvals, and records
                every week.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-10">
              {SECURITY_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="space-y-3">
                    <Icon className="w-7 h-7 text-[#FFFFFF]" aria-hidden="true" />
                    <h3 className="text-[20px] font-semibold text-[#FFFFFF] leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-[15px] sm:text-[16px] text-[#E6ECFF] leading-[1.55]">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. Pricing (Tint — Single assembly + recommended Navy Multi-branch card) */}
        <section id="pricing" className="bg-[#F4F7FF] py-16 sm:py-24">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-[640px] space-y-3">
              <h2 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#111827]">
                Simple pricing in Ghana Cedis
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#4B5563] leading-[1.55]">
                Start with a 30-day free trial. Choose the plan that fits your assembly or
                denomination.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-[920px]">
              {/* Single assembly */}
              <div className="rounded-[8px] border border-[#DCE3F4] bg-[#FFFFFF] p-8 flex flex-col justify-between gap-8 hover:shadow-md transition-shadow duration-200">
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="text-[20px] font-semibold text-[#111827]">
                      Single assembly
                    </h3>
                    <p className="text-[15px] text-[#4B5563]">
                      For an independent local church with its own finance committee.
                    </p>
                  </div>

                  <div className="tabular-nums space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-ui text-[36px] font-semibold text-[#111827]">
                        GHS 250
                      </span>
                      <span className="text-[15px] text-[#4B5563]">per month</span>
                    </div>
                    <p className="text-[14px] text-[#4B5563]">
                      GHS 3,000 billed annually · 30-day free trial
                    </p>
                  </div>

                  <ul className="space-y-3 text-[15px] text-[#111827]">
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="w-5 h-5 text-[#0B6B4A] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Sunday counting sheets, cashbook, tithes, and expense vouchers</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="w-5 h-5 text-[#0B6B4A] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Your church’s own web address, logo, and PDF/Excel reports</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="w-5 h-5 text-[#0B6B4A] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Role-based accounts for counters, treasurer, pastor, and auditor</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPlan('single_assembly')}
                  className="w-full min-h-[48px] px-5 rounded-[4px] bg-[#2547D0] hover:bg-[#1D3AB5] text-[#FFFFFF] text-[15px] font-semibold transition-colors duration-150"
                >
                  Start single assembly trial
                </button>
              </div>

              {/* Multi-branch (Recommended Navy Card) */}
              <div className="rounded-[8px] border border-[#101C4D] bg-[#101C4D] text-[#FFFFFF] p-8 flex flex-col justify-between gap-8 hover:shadow-lg transition-shadow duration-200">
                <div className="space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-[20px] font-semibold text-[#FFFFFF]">
                        Multi-branch
                      </h3>
                      <span className="px-2.5 py-1 rounded-[4px] bg-[#F5B62E] text-[#101C4D] font-ui text-[12px] font-semibold">
                        Recommended for denominations
                      </span>
                    </div>
                    <p className="text-[15px] text-[#C9D4F5]">
                      For church networks and denominations managing several assemblies.
                    </p>
                  </div>

                  <div className="tabular-nums space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-ui text-[36px] font-semibold text-[#FFFFFF]">
                        GHS 180
                      </span>
                      <span className="text-[15px] text-[#C9D4F5]">per branch / month</span>
                    </div>
                    <p className="text-[14px] text-[#C9D4F5]">
                      30-day free trial · Each active branch is billed
                    </p>
                  </div>

                  <ul className="space-y-3 text-[15px] text-[#FFFFFF]">
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="w-5 h-5 text-[#F5B62E] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Add as many branches as you need</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="w-5 h-5 text-[#F5B62E] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Headquarters oversight and remittance tracking per offering stream</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="w-5 h-5 text-[#F5B62E] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>Separate books per branch with shared auditor and overseer access</span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPlan('multi_branch')}
                  className="w-full min-h-[48px] px-5 rounded-[4px] bg-[#F5B62E] hover:bg-[#E5A61E] text-[#101C4D] text-[15px] font-semibold transition-colors duration-150"
                >
                  Start multi-branch trial
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 8. FAQ (White — simple rows with divider lines, keyboard accessible) */}
        <section id="faq" className="bg-[#FFFFFF] py-16 sm:py-24">
          <div className="max-w-[820px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="space-y-2">
              <h2 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#111827]">
                Frequently asked questions
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#4B5563]">
                Straightforward answers for church boards, pastors, and finance committees.
              </p>
            </div>

            <div className="divide-y divide-[#DCE3F4] border-y border-[#DCE3F4]">
              {FAQ_ITEMS.map((faq) => {
                const isOpen = openFaqId === faq.id;
                const panelId = `${faq.id}-panel`;
                return (
                  <div key={faq.id}>
                    <h3>
                      <button
                        type="button"
                        id={faq.id}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                        className="w-full min-h-[56px] py-4 text-left flex items-center justify-between gap-4 text-[17px] font-semibold text-[#111827] hover:text-[#2547D0] transition-colors duration-150"
                      >
                        <span>{faq.question}</span>
                        <ChevronDown
                          className={`w-5 h-5 text-[#4B5563] shrink-0 transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </h3>
                    {isOpen && (
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={faq.id}
                        className="pb-5 pr-8 text-[16px] text-[#4B5563] leading-[1.55]"
                      >
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 9. Registration (Tint — one form card, grouped fields, required 12+ char password) */}
        <section id="register" className="bg-[#F4F7FF] py-16 sm:py-24">
          <div className="max-w-[720px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="space-y-2">
              <h2 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#111827]">
                Register your church
              </h2>
              <p className="text-[16px] sm:text-[18px] text-[#4B5563] leading-[1.55]">
                Create your church’s own workspace and start your 30-day free trial.
              </p>
            </div>

            {createdSlug && (
              <div
                role="status"
                className="p-5 rounded-[8px] bg-[#DDF5EA] border border-[#0B6B4A]/25 text-[#0B6B4A] space-y-3"
              >
                <div className="flex items-center gap-2 font-ui text-[17px] font-semibold">
                  <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Your church workspace is ready</span>
                </div>
                <p className="text-[15px] text-[#111827]">
                  Your church’s web address is{' '}
                  <strong className="font-semibold">
                    {LANDING_SITE_CONFIG.appDomain}/c/{createdSlug}
                  </strong>
                  {createdEmail ? (
                    <>
                      {' '}
                      with administrator email{' '}
                      <strong className="font-semibold">{createdEmail}</strong>
                    </>
                  ) : null}
                  .
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewSlug(createdSlug);
                    onNavigateLogin(createdSlug);
                  }}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[4px] bg-[#0B6B4A] hover:opacity-95 text-[#FFFFFF] text-[15px] font-semibold transition-opacity duration-150"
                >
                  <span>Sign in to your church workspace</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => void handleRegister(e)}
              noValidate
              className="rounded-[8px] border border-[#DCE3F4] bg-[#FFFFFF] p-6 sm:p-8 space-y-8"
            >
              {fieldErrors.general && (
                <div
                  role="alert"
                  className="p-3.5 rounded-[4px] bg-rose-50 border border-rose-300 text-rose-800 text-[15px] font-medium"
                >
                  {fieldErrors.general}
                </div>
              )}

              {/* Group 1: Church details */}
              <fieldset className="space-y-4">
                <legend className="font-ui text-[18px] font-semibold text-[#111827] pb-2 border-b border-[#DCE3F4] w-full">
                  Church details
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label
                      htmlFor="reg-church-name"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Church full name *
                    </label>
                    <input
                      id="reg-church-name"
                      type="text"
                      required
                      value={churchName}
                      onChange={(e) => handleChurchNameChange(e.target.value)}
                      placeholder="e.g., Victory Sanctuary Accra"
                      aria-invalid={Boolean(fieldErrors.churchName)}
                      aria-describedby={fieldErrors.churchName ? 'err-church-name' : undefined}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    />
                    {fieldErrors.churchName && (
                      <p id="err-church-name" className="mt-1 text-[13px] text-rose-700 font-medium">
                        {fieldErrors.churchName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-short-name"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Short name (for phone home screen)
                    </label>
                    <input
                      id="reg-short-name"
                      type="text"
                      value={shortName}
                      onChange={(e) => setShortName(e.target.value)}
                      placeholder="e.g., Victory Accra"
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-slug"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Your church’s own web address
                    </label>
                    <input
                      id="reg-slug"
                      type="text"
                      value={slug}
                      onChange={(e) => handleSlugChange(e.target.value)}
                      placeholder="victory-accra"
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    />
                    <p className="mt-1.5 text-[14px] text-[#4B5563] break-all">
                      Web address preview:{' '}
                      <span className="font-semibold text-[#101C4D]">
                        https://{LANDING_SITE_CONFIG.appDomain}/c/{liveSlugPreview}
                      </span>
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-preset"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Offering streams starter preset
                    </label>
                    <select
                      id="reg-preset"
                      value={preset}
                      onChange={(e) => setPreset(e.target.value as OnboardingPresetType)}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    >
                      <option value="STANDARD">Standard (Tithes, General offering)</option>
                      <option value="CHARISMATIC">
                        Charismatic (Tithes, General, Seed faith, First fruit)
                      </option>
                      <option value="CUSTOM">Custom (Start blank)</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-color"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Church colour (for your signed-in app)
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        id="reg-color"
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="h-11 w-16 rounded-[4px] border border-[#C9D4F5] cursor-pointer bg-[#FFFFFF]"
                      />
                      <span className="text-[14px] text-[#4B5563]">
                        Used on your own login screen and reports
                      </span>
                    </div>
                  </div>
                </div>
              </fieldset>

              {/* Group 2: Administrator */}
              <fieldset className="space-y-4">
                <legend className="font-ui text-[18px] font-semibold text-[#111827] pb-2 border-b border-[#DCE3F4] w-full">
                  Administrator
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="reg-admin-email"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Administrator or treasurer email *
                    </label>
                    <input
                      id="reg-admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={adminEmail}
                      onChange={(e) => {
                        setAdminEmail(e.target.value);
                        if (fieldErrors.adminEmail) {
                          setFieldErrors((prev) => ({ ...prev, adminEmail: undefined }));
                        }
                      }}
                      placeholder="treasurer@yourchurch.org"
                      aria-invalid={Boolean(fieldErrors.adminEmail)}
                      aria-describedby={fieldErrors.adminEmail ? 'err-admin-email' : undefined}
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    />
                    {fieldErrors.adminEmail && (
                      <p id="err-admin-email" className="mt-1 text-[13px] text-rose-700 font-medium">
                        {fieldErrors.adminEmail}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="reg-admin-password"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Admin password *
                    </label>
                    <input
                      id="reg-admin-password"
                      type="password"
                      required
                      minLength={12}
                      autoComplete="new-password"
                      value={adminPassword}
                      onChange={(e) => {
                        setAdminPassword(e.target.value);
                        if (fieldErrors.adminPassword) {
                          setFieldErrors((prev) => ({ ...prev, adminPassword: undefined }));
                        }
                      }}
                      placeholder="At least 12 characters"
                      aria-invalid={Boolean(fieldErrors.adminPassword)}
                      aria-describedby="hint-admin-password"
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    />
                    <p
                      id="hint-admin-password"
                      className={`mt-1 text-[13px] ${
                        fieldErrors.adminPassword ? 'text-rose-700 font-medium' : 'text-[#4B5563]'
                      }`}
                    >
                      {fieldErrors.adminPassword || 'Use at least 12 characters.'}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                    >
                      Confirm password *
                    </label>
                    <input
                      id="reg-confirm-password"
                      type="password"
                      required
                      minLength={12}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (fieldErrors.confirmPassword) {
                          setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                        }
                      }}
                      placeholder="Re-enter your password"
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      aria-describedby={
                        fieldErrors.confirmPassword ? 'err-confirm-password' : undefined
                      }
                      className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                    />
                    {fieldErrors.confirmPassword && (
                      <p
                        id="err-confirm-password"
                        className="mt-1 text-[13px] text-rose-700 font-medium"
                      >
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>
                </div>
              </fieldset>

              {/* Group 3: Plan */}
              <fieldset className="space-y-4">
                <legend className="font-ui text-[18px] font-semibold text-[#111827] pb-2 border-b border-[#DCE3F4] w-full">
                  Plan
                </legend>

                <div className="pt-1">
                  <label
                    htmlFor="reg-tier"
                    className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                  >
                    Choose your plan
                  </label>
                  <select
                    id="reg-tier"
                    value={tier}
                    onChange={(e) => setTier(e.target.value as SubscriptionTier)}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[16px] text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                  >
                    <option value="single_assembly">
                      Single assembly — GHS 250 / month (GHS 3,000 / year)
                    </option>
                    <option value="multi_branch">
                      Multi-branch — GHS 180 / branch / month
                    </option>
                  </select>
                </div>
              </fieldset>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto min-h-[48px] px-6 rounded-[4px] bg-[#2547D0] hover:bg-[#1D3AB5] text-[#FFFFFF] text-[16px] font-semibold transition-colors duration-150 disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating workspace...' : 'Create church workspace'}
                </button>

                {LANDING_SITE_CONFIG.demoContactHref && (
                  <a
                    href={LANDING_SITE_CONFIG.demoContactHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center min-h-[44px] px-4 text-[15px] font-ui font-semibold text-[#2547D0] hover:underline"
                  >
                    {LANDING_SITE_CONFIG.demoContactLabel || 'Request a demo'}
                  </a>
                )}
              </div>
            </form>
          </div>
        </section>
      </main>

      {/* 10. Footer (Navy) */}
      <footer className="bg-[#101C4D] text-[#FFFFFF]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-[6px] bg-[#FFFFFF] p-1 flex items-center justify-center shrink-0">
                <img
                  src="/images/brand/dycsonledger-mark.svg"
                  alt=""
                  aria-hidden="true"
                  width={32}
                  height={32}
                  className="w-full h-full object-contain"
                />
              </span>
              <span className="landing-wordmark font-bold text-[19px] text-[#FFFFFF]">
                DycsonLedger
              </span>
            </div>
            <p className="text-[15px] text-[#C9D4F5] leading-[1.55] max-w-[360px]">
              Offline-ready church accounting for assemblies and denominations across Ghana.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <p className="font-ui text-[14px] font-semibold text-[#FFFFFF]">Product</p>
            <ul className="space-y-2 text-[15px] text-[#C9D4F5]">
              {navLinks.map((item) => (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    onClick={(e) => scrollToSection(e, item.id)}
                    className="inline-flex items-center min-h-[36px] hover:text-[#FFFFFF] transition-colors duration-150"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="#faq"
                  onClick={(e) => scrollToSection(e, 'faq')}
                  className="inline-flex items-center min-h-[36px] hover:text-[#FFFFFF] transition-colors duration-150"
                >
                  FAQ
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <p className="font-ui text-[14px] font-semibold text-[#FFFFFF]">Contact</p>
            <div className="space-y-2 text-[15px] text-[#C9D4F5]">
              {LANDING_SITE_CONFIG.supportEmail && (
                <p>
                  <a
                    href={`mailto:${LANDING_SITE_CONFIG.supportEmail}`}
                    className="inline-flex items-center gap-2 min-h-[36px] hover:text-[#FFFFFF] transition-colors duration-150"
                  >
                    <Mail className="w-4 h-4 text-[#F5B62E]" aria-hidden="true" />
                    <span>{LANDING_SITE_CONFIG.supportEmail}</span>
                  </a>
                </p>
              )}

              {LANDING_SITE_CONFIG.whatsappHref && LANDING_SITE_CONFIG.whatsappDisplay && (
                <p>
                  <a
                    href={LANDING_SITE_CONFIG.whatsappHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 min-h-[36px] hover:text-[#FFFFFF] transition-colors duration-150"
                  >
                    <MessageCircle className="w-4 h-4 text-[#F5B62E]" aria-hidden="true" />
                    <span>WhatsApp: {LANDING_SITE_CONFIG.whatsappDisplay}</span>
                  </a>
                </p>
              )}

              {hasPolicies && (
                <div className="pt-3 flex flex-wrap gap-4 text-[14px]">
                  {LANDING_SITE_CONFIG.privacyPolicyHref && (
                    <a
                      href={LANDING_SITE_CONFIG.privacyPolicyHref}
                      className="hover:text-[#FFFFFF] underline"
                    >
                      Privacy policy
                    </a>
                  )}
                  {LANDING_SITE_CONFIG.dataProtectionHref && (
                    <a
                      href={LANDING_SITE_CONFIG.dataProtectionHref}
                      className="hover:text-[#FFFFFF] underline"
                    >
                      Data protection policy
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
