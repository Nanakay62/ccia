import React, { useEffect, useRef, useState } from 'react';
import {
  Landmark,
  WifiOff,
  ShieldCheck,
  Layers,
  CheckCircle2,
  ArrowRight,
  Building2,
  Smartphone,
  Sparkles,
  X,
  ChevronDown,
  ClipboardCheck,
  FileDown,
  MessageCircle,
  Mail,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext.js';
import { slugifyChurchName, type OnboardingPresetType, type SubscriptionTier } from '@church/domain';
import { FloatingLedgerBackground } from './FloatingLedgerBackground.js';
import { LANDING_PLACEHOLDERS } from './floatingLedgerConfig.js';
import {
  PhoneCountingMockup,
  ReportThumbnail,
  TrialBalanceDrawPill,
  useOnceCountUp,
} from './LandingVisuals.js';

interface LandingPageViewProps {
  onNavigateLogin: (slug?: string) => void;
  onNavigateApp: () => void;
  onNavigateSuperAdmin: () => void;
}

const FAQ_ITEMS = [
  {
    id: 'faq-offline',
    question: 'Does it work without internet?',
    answer:
      'Yes. EcclesiaBooks GH is an offline-first Progressive Web App using tenant-namespaced IndexedDB storage. Counting teams and treasurers can record Sunday offerings, cash denominations, and drafts during dumsor or network drops, and entries sync automatically once internet returns.',
  },
  {
    id: 'faq-security',
    question: 'Is our data safe and separated from other churches?',
    answer:
      'Yes. Every church assembly is isolated across three layers: verified church_id session claims, PostgreSQL Row-Level Security (RLS) policies at the database level, and separate local IndexedDB namespaces per church with local queue purge on explicit logout.',
  },
  {
    id: 'faq-payments',
    question: 'Can we use MoMo and bank/cheque payments?',
    answer:
      'Yes. Both Sunday counting sheets and direct entries support separate payment channels for Physical Cash, Mobile Money (MTN MoMo, Telecel Cash, AT Money), Bank Transfers, and Cheques—keeping cash counts distinct from electronic deposits.',
  },
  {
    id: 'faq-exports',
    question: 'Can we export reports to PDF/Excel?',
    answer:
      'Yes. Counting sheets, approved payment vouchers, member giving statements, and cashbook summaries can be printed/exported with your church letterhead, and offering/ledger registers export to CSV and Excel.',
  },
  {
    id: 'faq-branches',
    question: 'Can denominations see all branches?',
    answer:
      'Yes. Multi-branch denominations link branch assemblies to a Headquarters record. Regional overseers and external auditors can access assigned branches under one login, and offering categories support optional HQ remittance percentages.',
  },
  {
    id: 'faq-android',
    question: 'Does it work on basic Android phones?',
    answer:
      'Yes. It runs directly in standard mobile browsers (Chrome/Edge) with zero app-store installation required, and can be added to the phone home screen with your own church name and logo.',
  },
] as const;

function useRevealSection() {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, visible };
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  onNavigateLogin,
  onNavigateApp,
  onNavigateSuperAdmin,
}) => {
  const { churches, provisionChurch, setPreviewSlug } = useTenant();
  const heroRef = useRef<HTMLElement | null>(null);

  const [churchName, setChurchName] = useState('');
  const [shortName, setShortName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [tier, setTier] = useState<SubscriptionTier>('single_assembly');
  const [preset, setPreset] = useState<OnboardingPresetType>('CHARISMATIC');
  const [primaryColor, setPrimaryColor] = useState('#1E3A8A');
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [samplePreview, setSamplePreview] = useState<'counting' | 'voucher' | 'cashbook' | null>(
    null
  );
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);

  const featuresReveal = useRevealSection();
  const reportsReveal = useRevealSection();
  const pricingReveal = useRevealSection();
  const registerReveal = useRevealSection();
  const faqReveal = useRevealSection();

  const animatedControlsCount = useOnceCountUp(3, 850);

  const handleChurchNameChange = (value: string) => {
    setChurchName(value);
    setFormError(null);
    if (!slugManuallyEdited) {
      setSlug(slugifyChurchName(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugManuallyEdited(true);
    setSlug(slugifyChurchName(value));
  };

  // Preserve exact provisioning logic while polishing validation and UI feedback
  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!churchName.trim()) {
      setFormError('Please enter your church full name.');
      return;
    }
    if (adminEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
      setFormError('Please enter a valid admin or treasurer email address.');
      return;
    }
    if (adminPassword || confirmPassword) {
      if (adminPassword.trim().length < 4) {
        setFormError('Password must be at least 4 characters long.');
        return;
      }
      if (adminPassword.trim() !== confirmPassword.trim()) {
        setFormError('Passwords do not match. Please confirm your password.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const created = provisionChurch({
        name: churchName.trim(),
        shortName: (shortName || churchName).trim(),
        slug: slug.trim() || slugifyChurchName(shortName || churchName),
        subscriptionTier: tier,
        preset,
        primaryColor,
        adminEmail: adminEmail.trim() || undefined,
        adminPassword: adminPassword.trim() || undefined,
      });
      setCreatedSlug(created.slug);
      setCreatedEmail(created.email || null);
      setChurchName('');
      setShortName('');
      setSlug('');
      setSlugManuallyEdited(false);
      setAdminEmail('');
      setAdminPassword('');
      setConfirmPassword('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const liveSlugPreview = slug.trim() || slugifyChurchName(shortName || churchName) || 'your-church';

  const scrollToSection = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    e.preventDefault();
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[var(--surface-ground)] text-[var(--text-primary)]">
      {/* Top Navbar */}
      <header className="border-b border-[var(--surface-border)] bg-[var(--surface-panel)]/95 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#1E3A8A] text-white flex items-center justify-center shadow-sm shrink-0">
              <Landmark className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="font-serif font-bold text-lg tracking-tight block leading-tight truncate">
                EcclesiaBooks GH
              </span>
              <span className="block text-[11px] text-[var(--text-muted)] truncate">
                Church Financial Administration SaaS
              </span>
            </div>
          </div>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-[13px] font-medium text-[var(--text-secondary)]"
          >
            <a
              href="#features"
              onClick={(e) => scrollToSection(e, 'features')}
              className="hover:text-[var(--text-primary)] focus-visible:underline"
            >
              Features
            </a>
            <a
              href="#reports"
              onClick={(e) => scrollToSection(e, 'reports')}
              className="hover:text-[var(--text-primary)] focus-visible:underline"
            >
              Sample Reports
            </a>
            <a
              href="#pricing"
              onClick={(e) => scrollToSection(e, 'pricing')}
              className="hover:text-[var(--text-primary)] focus-visible:underline"
            >
              GHS Pricing
            </a>
            <a
              href="#register"
              onClick={(e) => scrollToSection(e, 'register')}
              className="hover:text-[var(--text-primary)] focus-visible:underline"
            >
              Register Church
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateSuperAdmin}
              className="px-3 py-1.5 rounded-lg border border-[var(--surface-border)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]"
            >
              Super Admin
            </button>
            <button
              type="button"
              onClick={() => onNavigateLogin()}
              className="px-3.5 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold hover:opacity-90 flex items-center gap-1.5"
            >
              <span>Church Login</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section (FloatingLedgerBackground lives ONLY inside this section) */}
        <section ref={heroRef} className="relative overflow-hidden">
          <FloatingLedgerBackground heroRef={heroRef} />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-5 animate-hero-enter">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs font-semibold text-[#1E3A8A] dark:text-blue-300">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Built for Ghanaian Assemblies &amp; Multi-Branch Denominations</span>
              </div>

              <h1 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight leading-[1.14] text-[var(--text-primary)]">
                Church accounting that never stops, even when the power goes.
              </h1>

              <p className="text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
                Replace fragile spreadsheets and flash drives. Your Counting Team records Sunday offerings and Ghana Cedi denominations on phones offline, while Treasurers and Pastors approve vouchers and review fund statements from anywhere.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#register"
                  onClick={(e) => scrollToSection(e, 'register')}
                  className="px-5 py-3 rounded-xl bg-[#1E3A8A] text-white font-semibold text-sm hover:opacity-95 flex items-center gap-2 shadow-sm"
                >
                  <span>Register Your Church</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={onNavigateApp}
                  className="px-4 py-3 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-panel)]/90 font-semibold text-sm text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                >
                  Open Live Workspace
                </button>
              </div>

              {/* Branded Tenant Quick Links */}
              <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Try white-label church portals:</span>
                {churches.slice(0, 3).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setPreviewSlug(c.slug);
                      onNavigateLogin(c.slug);
                    }}
                    className="px-2.5 py-1 rounded-full border border-[var(--surface-border)] bg-[var(--surface-panel)] hover:border-[#1E3A8A] text-[var(--text-primary)] font-medium"
                  >
                    /c/{c.slug}
                  </button>
                ))}
              </div>
            </div>

            {/* Right Column: Finance Committee Card + Phone Counting Mockup */}
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center animate-hero-enter">
              <div className="sm:col-span-7 bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-2xl p-5 shadow-md space-y-3.5">
                <div className="flex items-center justify-between border-b border-[var(--surface-border)] pb-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] tabular-nums">
                      {animatedControlsCount}-Layer Isolation &amp; Controls
                    </p>
                    <h2 className="font-serif text-lg font-bold mt-0.5">Finance Committee Ready</h2>
                  </div>
                  <ShieldCheck className="w-7 h-7 text-emerald-600 animate-stroke-draw shrink-0" aria-hidden="true" />
                </div>

                <ul className="space-y-2.5 text-[13px]">
                  <li className="flex items-start gap-2.5">
                    <WifiOff className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Dumsor-Resilient Offline PWA:</strong> Tenant-namespaced IndexedDB keeps Sunday counting sheets running offline and syncs automatically.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Layers className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Custom Offering Streams:</strong> Standard, Charismatic, or Custom categories with Restricted Fund protection and HQ remittance quotas.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Smartphone className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>White-Label Phone Install:</strong> Each assembly gets its own /c/[slug] portal, church logo, colors, and home-screen PWA icon.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Building2 className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Multi-Officer Dual Custody:</strong> Counters record cash + MoMo on mobile; Treasurers and Pastors approve payment vouchers on laptop.
                    </span>
                  </li>
                </ul>

                <div className="pt-2 border-t border-[var(--surface-border-subtle)] flex items-center justify-between gap-2">
                  <TrialBalanceDrawPill />
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    GHS &amp; USD ready
                  </span>
                </div>
              </div>

              <div className="sm:col-span-5">
                <PhoneCountingMockup />
              </div>
            </div>
          </div>
        </section>

        {/* Trust Strip directly below hero */}
        <section className="border-y border-[var(--surface-border)] bg-[var(--surface-panel)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <p className="text-xs sm:text-[13px] font-medium text-[var(--text-primary)]">
              Built for Ghanaian assemblies · GHS-native · Works offline · Audit-ready reports.
            </p>
            {/* TODO: Replace with verified pilot church logos or finance committee testimonial */}
            <span className="inline-flex items-center px-3 py-1 rounded-full border border-dashed border-[var(--surface-border)] bg-[var(--surface-ground)] text-[11px] text-[var(--text-muted)]">
              Pilot churches &amp; board endorsements — TODO: add approved church logos/quotes
            </span>
          </div>
        </section>

        {/* How It Works (3 Steps) & Features */}
        <section
          id="features"
          ref={featuresReveal.ref}
          className={`max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-8 reveal-section ${
            featuresReveal.visible ? 'reveal-visible' : ''
          }`}
        >
          <div className="max-w-2xl">
            <h2 className="font-serif text-2xl sm:text-3xl font-bold">
              How EcclesiaBooks GH works on Sunday and Monday
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Designed around real Ghanaian counting-room and church-office workflows with zero software installation.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: '01',
                icon: Building2,
                title: 'Register your church & pick an offering preset',
                desc: 'Create your branded /c/slug portal in minutes. Start with Standard, Charismatic, or Custom offering categories and set Restricted Funds or HQ quotas.',
              },
              {
                step: '02',
                icon: WifiOff,
                title: 'Count on Sunday, even offline',
                desc: 'Counting teams tally GHS 200–10p notes, coins, and MoMo/cheque totals on phones or tablets—safely stored in IndexedDB during power or network drops.',
              },
              {
                step: '03',
                icon: ClipboardCheck,
                title: 'Approve vouchers & download reports',
                desc: 'Treasurers and Pastors review pending vouchers from a laptop, post balanced cashbook entries, and download branded PDF/Excel statements for the Board.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="p-5 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-panel)] space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#1E3A8A] dark:text-blue-300 flex items-center justify-center">
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-bold tabular-nums text-[var(--text-muted)]">
                      Step {item.step}
                    </span>
                  </div>
                  <h3 className="font-serif font-semibold text-base">{item.title}</h3>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Sample Reports Section */}
        <section
          id="reports"
          ref={reportsReveal.ref}
          className={`bg-[var(--surface-panel)] border-y border-[var(--surface-border)] py-14 reveal-section ${
            reportsReveal.visible ? 'reveal-visible' : ''
          }`}
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="max-w-2xl">
              <h2 className="font-serif text-2xl font-bold">Sample Church Board &amp; Audit Reports</h2>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                Every printable counting sheet, payment voucher, and monthly cashbook statement automatically carries your church&apos;s own logo, name, and address letterhead.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  key: 'counting' as const,
                  title: 'Sunday Counting Sheet PDF',
                  desc: 'Dynamic offering rows, GHS 200–10p denomination breakdown, MoMo & cheque totals, and dual-counter timestamps.',
                },
                {
                  key: 'voucher' as const,
                  title: 'Approved Payment Voucher',
                  desc: 'Draft → Pending Approval → Approved audit trail, receipt attachment preview, WHT calculation, and signatory blocks.',
                },
                {
                  key: 'cashbook' as const,
                  title: 'Monthly Cashbook & Fund Summary',
                  desc: 'Real-time split between Unrestricted General Funds and Restricted Building/Missions Funds by payment channel.',
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className="p-5 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-ground)] flex flex-col justify-between space-y-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="space-y-3">
                    <ReportThumbnail kind={item.key} />
                    <h3 className="font-semibold text-base">{item.title}</h3>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSamplePreview(item.key)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A] dark:text-blue-400 hover:underline text-left"
                  >
                    <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Preview sample layout →</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* GHS Pricing Section */}
        <section
          id="pricing"
          ref={pricingReveal.ref}
          className={`max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-8 reveal-section ${
            pricingReveal.visible ? 'reveal-visible' : ''
          }`}
        >
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <h2 className="font-serif text-2xl sm:text-3xl font-bold">
              Transparent Pricing in Ghana Cedis (GHS)
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Zero installation fees. Instant browser updates. Read-only access to historical records is always preserved.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
            <div className="p-6 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-panel)] flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Single Assembly
                  </span>
                  <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-serif text-3xl font-bold">GHS 250</span>
                    <span className="text-xs text-[var(--text-muted)]">/ month</span>
                  </div>
                  <p className="text-xs font-medium text-[var(--text-secondary)] tabular-nums mt-0.5">
                    GHS 3,000 billed annually
                  </p>
                </div>
                <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Unlimited Sunday Counting Sheets &amp; Officers</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Custom Offering Streams + Cash/MoMo/Bank Splits</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Custom Logo, Branded /c/slug Login &amp; PWA Icon</span>
                  </li>
                </ul>
              </div>
              <p className="pt-3 border-t border-[var(--surface-border-subtle)] text-[11px] text-[var(--text-muted)]">
                Trial workspace includes dedicated tenant isolation, preset offering streams, and sample reports.
              </p>
            </div>

            <div className="p-6 rounded-2xl border-2 border-[#1E3A8A] bg-[var(--surface-panel)] flex flex-col justify-between space-y-4 shadow-md relative">
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#1E3A8A] dark:text-blue-400">
                      Multi-Branch Denomination / HQ
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[10px] font-semibold text-[#1E3A8A] dark:text-blue-300">
                      For Denominations
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-serif text-3xl font-bold">GHS 180</span>
                    <span className="text-xs text-[var(--text-muted)]">/ branch / month</span>
                  </div>
                </div>
                <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Headquarters + Unlimited Branch Assemblies</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Single Login for Regional Overseers &amp; External Auditors</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Automated HQ Remittance % Tracking per Offering Stream</span>
                  </li>
                </ul>
              </div>
              <div className="pt-3 border-t border-[var(--surface-border-subtle)] flex items-center justify-between gap-2 text-xs">
                <a
                  href={LANDING_PLACEHOLDERS.whatsappHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#1E3A8A] dark:text-blue-400 hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Contact us for large denominations</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Self-Service Registration / Onboarding Form */}
        <section
          id="register"
          ref={registerReveal.ref}
          className={`bg-[var(--surface-panel)] border-y border-[var(--surface-border)] py-14 reveal-section ${
            registerReveal.visible ? 'reveal-visible' : ''
          }`}
        >
          <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="text-center space-y-1">
              <h2 className="font-serif text-2xl font-bold">Register Your Church or Request a Demo</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                Provision a dedicated tenant workspace immediately with your church&apos;s offering preset and white-label URL.
              </p>
            </div>

            {createdSlug && (
              <div
                role="status"
                className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-sm space-y-2"
              >
                <div className="font-semibold text-emerald-800 dark:text-emerald-200">
                  Church workspace provisioned!
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  Your branded portal is ready at <code className="font-sans font-bold">/c/{createdSlug}</code>
                  {createdEmail ? (
                    <>
                      {' '}with login email <span className="font-semibold">{createdEmail}</span>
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
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:opacity-90"
                >
                  Open /c/{createdSlug} Login Portal →
                </button>
              </div>
            )}

            <form
              onSubmit={handleRegister}
              noValidate
              className="p-6 rounded-2xl border border-[var(--surface-border)] bg-[var(--surface-ground)] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
            >
              {formError && (
                <div
                  role="alert"
                  className="sm:col-span-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-medium"
                >
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="reg-church-name" className="block font-semibold mb-1">
                  Church Full Name *
                </label>
                <input
                  id="reg-church-name"
                  type="text"
                  required
                  value={churchName}
                  onChange={(e) => handleChurchNameChange(e.target.value)}
                  placeholder="e.g., Victory Sanctuary Accra"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div>
                <label htmlFor="reg-short-name" className="block font-semibold mb-1">
                  Short Name (Phone Icon)
                </label>
                <input
                  id="reg-short-name"
                  type="text"
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  placeholder="e.g., Victory Accra"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div>
                <label htmlFor="reg-slug" className="block font-semibold mb-1">
                  Branded URL Slug (/c/slug)
                </label>
                <input
                  id="reg-slug"
                  type="text"
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="victory-accra"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] font-sans focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
                <p className="mt-1 text-[11px] text-[var(--text-muted)] truncate">
                  Preview: <span className="font-semibold text-[var(--text-primary)]">{LANDING_PLACEHOLDERS.appDomain}/c/{liveSlugPreview}</span>
                </p>
              </div>

              <div>
                <label htmlFor="reg-admin-email" className="block font-semibold mb-1">
                  Admin / Treasurer Email
                </label>
                <input
                  id="reg-admin-email"
                  type="email"
                  value={adminEmail}
                  onChange={(e) => {
                    setAdminEmail(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="treasurer@yourchurch.org"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div>
                <label htmlFor="reg-admin-password" className="block font-semibold mb-1">
                  Admin Password (Optional)
                </label>
                <input
                  id="reg-admin-password"
                  type="password"
                  value={adminPassword}
                  onChange={(e) => {
                    setAdminPassword(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="Create password (min 4 chars)"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div>
                <label htmlFor="reg-confirm-password" className="block font-semibold mb-1">
                  Confirm Password
                </label>
                <input
                  id="reg-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="Confirm password"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              {/* Full-width preset dropdown so selected text is never truncated */}
              <div className="sm:col-span-2">
                <label htmlFor="reg-preset" className="block font-semibold mb-1">
                  Offering Starter Preset
                </label>
                <select
                  id="reg-preset"
                  value={preset}
                  onChange={(e) => setPreset(e.target.value as OnboardingPresetType)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                >
                  <option value="STANDARD">Standard (Tithes, General Offering)</option>
                  <option value="CHARISMATIC">
                    Charismatic (Tithes, General Offering, Seed Faith, First Fruit)
                  </option>
                  <option value="CUSTOM">Custom (Blank Slate)</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex flex-wrap sm:flex-nowrap gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label htmlFor="reg-tier" className="block font-semibold mb-1">
                    Plan Tier
                  </label>
                  <select
                    id="reg-tier"
                    value={tier}
                    onChange={(e) => setTier(e.target.value as SubscriptionTier)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--surface-border)] bg-[var(--surface-panel)] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  >
                    <option value="single_assembly">Single Assembly (GHS 250 / mo)</option>
                    <option value="multi_branch">Multi-Branch HQ (GHS 180 / branch / mo)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-color" className="block font-semibold mb-1">
                    Brand Color
                  </label>
                  <input
                    id="reg-color"
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-16 rounded border border-[var(--surface-border)] cursor-pointer bg-[var(--surface-panel)]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-[#1E3A8A] text-white font-semibold text-sm hover:opacity-90 disabled:opacity-50"
                >
                  {isSubmitting ? 'Provisioning workspace...' : 'Provision Trial Church Workspace'}
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Accessible FAQ Accordion */}
        <section
          id="faq"
          ref={faqReveal.ref}
          className={`max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-6 reveal-section ${
            faqReveal.visible ? 'reveal-visible' : ''
          }`}
        >
          <div className="text-center space-y-1">
            <h2 className="font-serif text-2xl sm:text-3xl font-bold">
              Frequently Asked Questions
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Practical answers for Church Boards, Finance Committees, and Treasurers.
            </p>
          </div>

          <div className="space-y-2.5">
            {FAQ_ITEMS.map((faq) => {
              const isOpen = openFaqId === faq.id;
              const panelId = `${faq.id}-panel`;
              return (
                <div
                  key={faq.id}
                  className="rounded-xl border border-[var(--surface-border)] bg-[var(--surface-panel)] overflow-hidden"
                >
                  <h3>
                    <button
                      type="button"
                      id={faq.id}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                      className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]/60"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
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
                      className="px-5 pb-4 text-xs sm:text-[13px] text-[var(--text-secondary)] leading-relaxed border-t border-[var(--surface-border-subtle)] pt-3"
                    >
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--surface-border)] bg-[var(--surface-panel)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8 text-xs">
          <div className="md:col-span-5 space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded bg-[#1E3A8A] text-white flex items-center justify-center">
                <Landmark className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-serif font-bold text-base">EcclesiaBooks GH</span>
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed max-w-sm">
              Offline-first double-entry church accounting and multi-branch financial stewardship platform built for assemblies across Ghana.
            </p>
          </div>

          <div className="md:col-span-3 space-y-2">
            <p className="font-semibold text-[var(--text-primary)] uppercase tracking-wider text-[11px]">
              Platform
            </p>
            <ul className="space-y-1.5 text-[var(--text-secondary)]">
              <li><a href="#features" onClick={(e) => scrollToSection(e, 'features')} className="hover:text-[var(--text-primary)]">Features</a></li>
              <li><a href="#reports" onClick={(e) => scrollToSection(e, 'reports')} className="hover:text-[var(--text-primary)]">Sample Reports</a></li>
              <li><a href="#pricing" onClick={(e) => scrollToSection(e, 'pricing')} className="hover:text-[var(--text-primary)]">GHS Pricing</a></li>
              <li><a href="#register" onClick={(e) => scrollToSection(e, 'register')} className="hover:text-[var(--text-primary)]">Register Church</a></li>
              <li><a href="#faq" onClick={(e) => scrollToSection(e, 'faq')} className="hover:text-[var(--text-primary)]">FAQ</a></li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2">
            <p className="font-semibold text-[var(--text-primary)] uppercase tracking-wider text-[11px]">
              Contact &amp; Governance
            </p>
            <div className="space-y-1.5 text-[var(--text-secondary)]">
              <p className="flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-[#1E3A8A]" aria-hidden="true" />
                <a href={LANDING_PLACEHOLDERS.whatsappHref} target="_blank" rel="noreferrer" className="hover:underline">
                  WhatsApp: {LANDING_PLACEHOLDERS.whatsappDisplay}
                </a>
              </p>
              <p className="flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#1E3A8A]" aria-hidden="true" />
                <a href={`mailto:${LANDING_PLACEHOLDERS.supportEmail}`} className="hover:underline">
                  {LANDING_PLACEHOLDERS.supportEmail}
                </a>
              </p>
              <div className="pt-2 flex flex-wrap gap-4 text-[11px] text-[var(--text-muted)]">
                {/* TODO: Link to hosted Privacy Policy & Data Protection pages */}
                <a href={LANDING_PLACEHOLDERS.privacyPolicyHref} className="hover:underline">
                  Privacy Policy (TODO)
                </a>
                <a href={LANDING_PLACEHOLDERS.dataProtectionHref} className="hover:underline">
                  Data Protection Policy (TODO)
                </a>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* Sample Report Preview Modal */}
      {samplePreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sample report preview"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
        >
          <div className="bg-[var(--surface-panel)] border border-[var(--surface-border)] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--surface-border)] pb-3">
              <h3 className="font-serif font-bold text-lg">
                {samplePreview === 'counting'
                  ? 'Sample Sunday Counting Sheet'
                  : samplePreview === 'voucher'
                  ? 'Sample Approved Payment Voucher'
                  : 'Sample Monthly Cashbook Statement'}
              </h3>
              <button
                type="button"
                aria-label="Close sample preview"
                onClick={() => setSamplePreview(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 rounded-xl border border-[var(--surface-border)] bg-[var(--surface-ground)] text-xs space-y-2 font-sans tabular-nums">
              <div className="font-serif font-bold text-sm">GRACE ASSEMBLY — LEGON BRANCH</div>
              <div className="text-[var(--text-muted)]">
                East Legon Boundary Rd, Accra · Tel: +233 24 900 1122
              </div>
              <hr className="border-[var(--surface-border)]" />
              {samplePreview === 'counting' && (
                <>
                  <div>Service: Sunday First Service · Channels: Cash + MTN MoMo</div>
                  <div>Tithes (15% HQ): GHS 4,200.00 | General Offering: GHS 3,150.00</div>
                  <div>Seed Faith: GHS 1,800.00 | Building Fund (Restricted): GHS 2,500.00</div>
                  <div className="font-bold pt-1">Signed: Counter A &amp; Counter B · POSTED</div>
                </>
              )}
              {samplePreview === 'voucher' && (
                <>
                  <div>Voucher PV-FS-0041 · Status: APPROVED · Method: MoMo</div>
                  <div>Payee: ECG Prepaid Utilities · Gross: GHS 1,200.00 · WHT: 0%</div>
                  <div className="font-bold pt-1">Prepared: Fin. Sec · Approved: Treasurer</div>
                </>
              )}
              {samplePreview === 'cashbook' && (
                <>
                  <div>Unrestricted General Funds Balance: GHS 46,500.00</div>
                  <div>Restricted Project Funds (Building + Missions): GHS 7,600.00</div>
                  <div className="font-bold pt-1">Total Liquid Cash, Bank &amp; MoMo: GHS 54,100.00</div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
