import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Landmark, Upload, X } from 'lucide-react';
import { useTenant } from '../../context/TenantContext.js';
import { slugifyChurchName, type OnboardingPresetType, type SubscriptionTier } from '@church/domain';
import { LANDING_SITE_CONFIG } from '../../config/landingConfig.js';
import { getSupabaseClient } from '@church/db';

interface RegisterChurchPageProps {
  initialPlan?: SubscriptionTier;
  onNavigateLanding?: (sectionId?: string) => void;
  onNavigateLogin: (slug?: string) => void;
}

interface FieldErrors {
  churchName?: string;
  logo?: string;
  adminEmail?: string;
  adminPassword?: string;
  confirmPassword?: string;
  general?: string;
}

const MAX_LOGO_BYTES = 1024 * 1024; // 1 MB

export const RegisterChurchPage: React.FC<RegisterChurchPageProps> = ({
  initialPlan = 'single_assembly',
  onNavigateLanding,
  onNavigateLogin,
}) => {
  const { provisionChurch, setPreviewSlug } = useTenant();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [churchName, setChurchName] = useState('');
  const [shortName, setShortName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoFileName, setLogoFileName] = useState<string>('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [tier, setTier] = useState<SubscriptionTier>(initialPlan);
  const [preset, setPreset] = useState<OnboardingPresetType>('CHARISMATIC');
  const [primaryColor, setPrimaryColor] = useState('#101C4D');
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);
  const [createdLogoUrl, setCreatedLogoUrl] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setTier(initialPlan);
  }, [initialPlan]);

  const goHome = (sectionId?: string) => {
    if (onNavigateLanding) {
      onNavigateLanding(sectionId);
      return;
    }
    window.location.hash = sectionId ? `#${sectionId}` : '#/landing';
  };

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

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isSupportedType =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(file.name);
    if (!isSupportedType) {
      setFieldErrors((prev) => ({
        ...prev,
        logo: 'Please upload a PNG, JPG, WebP, or SVG image file.',
      }));
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        logo: 'Church logo must be 1 MB or smaller.',
      }));
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setLogoFileName(file.name);
        setFieldErrors((prev) => ({ ...prev, logo: undefined }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setLogoDataUrl(null);
    setLogoFileName('');
    setFieldErrors((prev) => ({ ...prev, logo: undefined }));
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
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
      const supabaseClient = getSupabaseClient();
      if (supabaseClient) {
        try {
          const { error: rpcError } = await supabaseClient.rpc(
            'validate_church_registration_payload',
            {
              p_church_name: cleanName,
              p_slug: cleanSlug,
              p_admin_email: cleanEmail,
              p_admin_password: adminPassword,
              p_confirm_password: confirmPassword,
            }
          );
          if (
            rpcError &&
            !rpcError.message.includes('Could not find the function') &&
            !/fetch|network|failed to fetch/i.test(rpcError.message)
          ) {
            setFieldErrors({ general: rpcError.message });
            return;
          }
        } catch {
          // Offline / unreachable cloud fallback: client 12-char validation remains enforced
        }
      }

      const attachedLogo = logoDataUrl;
      const created = provisionChurch({
        name: cleanName,
        shortName: (shortName || cleanName).trim(),
        slug: cleanSlug,
        subscriptionTier: tier,
        preset,
        primaryColor,
        logoUrl: attachedLogo,
        adminEmail: cleanEmail,
        adminPassword,
        confirmPassword,
        requireStrongPassword: true,
      });

      setCreatedSlug(created.slug);
      setCreatedEmail(created.email || cleanEmail);
      setCreatedLogoUrl(created.logoUrl || attachedLogo || null);
      setChurchName('');
      setShortName('');
      setSlug('');
      setSlugManuallyEdited(false);
      handleRemoveLogo();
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

  return (
    <div className="landing-page min-h-screen overflow-x-clip bg-[#F4F7FF] text-[#111827] flex flex-col">
      {/* Sticky Top Header (matches landing page) */}
      <header className="landing-glass-nav sticky top-0 z-40">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#/landing"
            onClick={(e) => {
              e.preventDefault();
              goHome();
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

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => goHome()}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-[4px] border border-[#DCE3F4] bg-[#FFFFFF] hover:bg-[#F4F7FF] text-[#111827] text-[14px] font-semibold whitespace-nowrap transition-colors duration-150"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to home</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateLogin()}
              className="hidden sm:inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-[4px] bg-[#2547D0] hover:bg-[#1D3AB5] text-[#FFFFFF] text-[14px] font-semibold whitespace-nowrap transition-colors duration-150"
            >
              <span>Church login</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 py-10 sm:py-16">
        <div className="max-w-[720px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-2">
            <h1 className="text-[28px] sm:text-[36px] font-semibold tracking-tight text-[#111827]">
              Register your church
            </h1>
            <p className="text-[16px] sm:text-[18px] text-[#4B5563] leading-[1.55]">
              Create your church’s own workspace and start your 30-day free trial.
            </p>
          </div>

          {createdSlug && (
            <div
              role="status"
              className="p-5 rounded-[8px] bg-[#DDF5EA] border border-[#0B6B4A]/25 text-[#0B6B4A] space-y-3"
            >
              <div className="flex items-center gap-3">
                {createdLogoUrl && (
                  <img
                    src={createdLogoUrl}
                    alt="Uploaded church logo"
                    className="w-11 h-11 rounded-[6px] object-contain bg-[#FFFFFF] border border-[#DCE3F4] p-1 shrink-0"
                  />
                )}
                <div className="flex items-center gap-2 font-ui text-[17px] font-semibold">
                  <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Your church workspace is ready</span>
                </div>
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
            className="rounded-[8px] border border-[#DCE3F4] bg-[#FFFFFF] p-6 sm:p-8 space-y-8 shadow-sm"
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

                {/* Church Logo Upload */}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="reg-church-logo"
                    className="block font-ui text-[14px] font-semibold text-[#111827] mb-1.5"
                  >
                    Church logo (optional)
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-[6px] border border-[#DCE3F4] bg-[#F4F7FF]/60">
                    <div className="w-14 h-14 rounded-[6px] border border-[#C9D4F5] bg-[#FFFFFF] flex items-center justify-center overflow-hidden shrink-0">
                      {logoDataUrl ? (
                        <img
                          src={logoDataUrl}
                          alt={`${churchName || 'Church'} logo preview`}
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <Landmark className="w-6 h-6 text-[#4B5563]" aria-hidden="true" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor="reg-church-logo"
                          className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] hover:bg-[#F4F7FF] text-[#111827] font-ui text-[14px] font-semibold cursor-pointer transition-colors"
                        >
                          <Upload className="w-4 h-4 text-[#2547D0]" aria-hidden="true" />
                          <span>{logoDataUrl ? 'Change logo' : 'Upload church logo'}</span>
                        </label>
                        <input
                          ref={logoInputRef}
                          id="reg-church-logo"
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleLogoFileChange}
                          aria-invalid={Boolean(fieldErrors.logo)}
                          aria-describedby={fieldErrors.logo ? 'err-church-logo' : 'hint-church-logo'}
                          className="sr-only"
                        />
                        {logoDataUrl && (
                          <button
                            type="button"
                            onClick={handleRemoveLogo}
                            className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-[4px] text-[13px] font-ui font-semibold text-[#4B5563] hover:text-rose-700 hover:bg-rose-50 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove logo</span>
                          </button>
                        )}
                      </div>
                      <p id="hint-church-logo" className="text-[13px] text-[#4B5563] truncate">
                        {logoFileName
                          ? `Attached: ${logoFileName}`
                          : 'PNG, JPG, WebP, or SVG (max 1 MB). Appears on your sign-in screen and reports.'}
                      </p>
                      {fieldErrors.logo && (
                        <p id="err-church-logo" className="text-[13px] text-rose-700 font-medium">
                          {fieldErrors.logo}
                        </p>
                      )}
                    </div>
                  </div>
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
      </main>

      <footer className="bg-[#101C4D] text-[#C9D4F5] py-6">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-[14px]">
          <span>DycsonLedger · Offline-ready church accounting across Ghana</span>
          <button
            type="button"
            onClick={() => goHome()}
            className="text-[#FFFFFF] font-semibold hover:underline"
          >
            Return to DycsonLedger home
          </button>
        </div>
      </footer>
    </div>
  );
};
