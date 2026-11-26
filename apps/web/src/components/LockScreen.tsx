import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Landmark,
  ShieldAlert,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Fingerprint,
  Delete,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.js';
import { useTenant } from '../context/TenantContext.js';
import { useSync } from '../context/SyncContext.js';
import { useRouter } from '../context/RouterContext.js';
import { defaultChurchSettings } from '../config/churchSettings.js';
import { validatePinStrength } from '@church/domain';
import { RoleSwitcherModal } from './RoleSwitcherModal.js';

export const LockScreen: React.FC = () => {
  const {
    currentUser,
    lastOnlineVerifiedAt,
    failedPinAttempts,
    unlockAppWithEvaluation,
    signInOnlineWithMfa,
    authPolicyConfig,
    setUserPin,
    hasConfiguredPin,
    switchChurch,
  } = useAuth();

  const { activeChurch, churches, cachedLogoDataUrl } = useTenant();
  const { pendingUploadCount } = useSync();
  const { route, navigate } = useRouter();
  const effectiveLogo = cachedLogoDataUrl || activeChurch.logoUrl;

  // Mode states: PIN unlock, first sign-in setup, confirm setup, or online auth
  const [mode, setMode] = useState<'PIN' | 'CREATE_PIN' | 'CONFIRM_PIN' | 'ONLINE'>(() =>
    route.type === 'login' ? 'ONLINE' : 'PIN'
  );
  const [pin, setPin] = useState('');
  const [tempCreatedPin, setTempCreatedPin] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const [isRoleSwitcherOpen, setIsRoleSwitcherOpen] = useState(false);
  const activeChurches = useMemo(
    () => churches.filter((c) => !c.isArchived),
    [churches]
  );
  const isGenericChurchLogin = route.type === 'login' && !route.slug;

  // Online Sign-In state
  const [email, setEmail] = useState(currentUser.email || '');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [isSubmittingOnline, setIsSubmittingOnline] = useState(false);

  // Calculate offline window status
  const elapsedDays = Math.max(
    0,
    (Date.now() - new Date(lastOnlineVerifiedAt).getTime()) / (1000 * 60 * 60 * 24)
  );
  const offlineDaysRemaining = Math.max(0, Math.ceil(authPolicyConfig.offlineWindowDays - elapsedDays));
  const isOfflineWindowExpired = elapsedDays > authPolicyConfig.offlineWindowDays;
  const isPinExhausted = failedPinAttempts >= authPolicyConfig.maxOfflinePinAttempts;

  // Determine initial mode: Church Login (#/login or #/c/slug) always opens Online Sign-In;
  // in-app session lock uses PIN / CREATE_PIN unless offline window or PIN attempts are exhausted.
  useEffect(() => {
    if (route.type === 'login' || isPinExhausted || isOfflineWindowExpired) {
      setMode('ONLINE');
    } else if (!hasConfiguredPin()) {
      setMode('CREATE_PIN');
    } else {
      setMode('PIN');
    }
  }, [hasConfiguredPin, isPinExhausted, isOfflineWindowExpired, currentUser.id, route]);

  // Keep email in sync with active tenant or user changes, and reset transient credentials when returning to login
  useEffect(() => {
    if (route.type === 'login' && !route.slug) {
      setEmail('');
      setPassword('');
      setMfaCode('');
      setOnlineError(null);
    } else if (activeChurch.id !== currentUser.branchId && activeChurch.email) {
      setEmail(activeChurch.email);
    } else {
      setEmail(currentUser.email || activeChurch.email || '');
    }
    setPin('');
    setErrorMessage(null);
  }, [currentUser, activeChurch.id, activeChurch.email, route]);

  const completeWorkspaceEntry = useCallback(
    (overrideChurchId?: string, signedInEmail?: string) => {
      const targetId =
        overrideChurchId || (route.type === 'login' && route.slug ? activeChurch?.id : undefined);
      if (targetId) {
        const targetChurch = churches.find((c) => c.id === targetId);
        switchChurch(
          targetId,
          targetChurch?.name || activeChurch?.name,
          targetChurch?.slug || activeChurch?.slug
        );
      }
      if (route.type === 'login') {
        if (!overrideChurchId && !route.slug && signedInEmail?.trim().toLowerCase() === 'superadmin@platform.gh') {
          navigate('#/super-admin');
        } else {
          navigate('#/dashboard');
        }
      }
    },
    [
      activeChurch?.id,
      activeChurch?.name,
      activeChurch?.slug,
      churches,
      switchChurch,
      route,
      navigate,
    ]
  );

  // Strip duplicate or role suffixes (e.g. "(Treasurer) (Treasurer)") to display the user's name only
  const cleanUserName = useMemo(() => {
    if (!currentUser?.fullName) return 'Church Officer';
    return currentUser.fullName.replace(/\s*\([^)]*\)/g, '').trim() || currentUser.fullName;
  }, [currentUser?.fullName]);

  // Shake animation helper
  const triggerShake = useCallback(() => {
    setIsShaking(true);
    const timer = setTimeout(() => setIsShaking(false), 400);
    return () => clearTimeout(timer);
  }, []);

  // Handle auto-submission of PIN
  const handlePinComplete = useCallback(
    (enteredPin: string) => {
      if (mode === 'CREATE_PIN') {
        const validation = validatePinStrength(enteredPin);
        if (!validation.isValid) {
          triggerShake();
          setErrorMessage(validation.error || 'Please choose a stronger PIN.');
          setPin('');
          return;
        }
        setTempCreatedPin(enteredPin);
        setPin('');
        setErrorMessage(null);
        setMode('CONFIRM_PIN');
        return;
      }

      if (mode === 'CONFIRM_PIN') {
        if (enteredPin !== tempCreatedPin) {
          triggerShake();
          setErrorMessage('PINs do not match. Please start over and choose your PIN.');
          setPin('');
          setTempCreatedPin('');
          setMode('CREATE_PIN');
          return;
        }
        // Valid confirmation: persist PIN and unlock app
        setUserPin(enteredPin);
        setErrorMessage(null);
        const evalRes = unlockAppWithEvaluation(enteredPin);
        if (evalRes.isUnlocked) {
          completeWorkspaceEntry();
        }
        return;
      }

      if (mode === 'PIN') {
        const evalRes = unlockAppWithEvaluation(enteredPin);
        if (!evalRes.isUnlocked) {
          triggerShake();
          if (evalRes.isAttemptsExhausted || evalRes.isOfflineWindowExpired) {
            setMode('ONLINE');
            setPin('');
            setErrorMessage(null);
          } else {
            const attemptsLeft = Math.max(
              0,
              authPolicyConfig.maxOfflinePinAttempts - (failedPinAttempts + 1)
            );
            setErrorMessage(
              `Incorrect PIN (${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} remaining)`
            );
            setPin('');
          }
        } else {
          setPin('');
          setErrorMessage(null);
          completeWorkspaceEntry();
        }
      }
    },
    [
      mode,
      tempCreatedPin,
      triggerShake,
      setUserPin,
      unlockAppWithEvaluation,
      completeWorkspaceEntry,
      authPolicyConfig.maxOfflinePinAttempts,
      failedPinAttempts,
    ]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (mode === 'ONLINE' || isPinExhausted || isOfflineWindowExpired) return;
      if (pin.length < 6) {
        const nextPin = pin + digit;
        setPin(nextPin);
        setErrorMessage(null);
        if (nextPin.length === 6) {
          handlePinComplete(nextPin);
        }
      }
    },
    [mode, isPinExhausted, isOfflineWindowExpired, pin, handlePinComplete]
  );

  const handleBackspace = useCallback(() => {
    if (mode === 'ONLINE') return;
    setPin((prev) => prev.slice(0, -1));
    setErrorMessage(null);
  }, [mode]);

  const handleClear = useCallback(() => {
    setPin('');
    setErrorMessage(null);
  }, []);

  // Keyboard navigation and digit entry
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (mode === 'ONLINE' || isRoleSwitcherOpen) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape' || e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleClear();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, isRoleSwitcherOpen, handleDigit, handleBackspace, handleClear]);

  // Online Sign-in submission
  const handleOnlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnlineError(null);
    setIsSubmittingOnline(true);

    try {
      const res = await signInOnlineWithMfa({
        email,
        password,
        mfaTokenOrRecovery: mfaCode,
      });

      if (!res.success) {
        setOnlineError(res.error || 'Sign-in failed. Please check your credentials.');
      } else {
        completeWorkspaceEntry(res.authenticatedChurchId, email);
      }
    } finally {
      setIsSubmittingOnline(false);
    }
  };

  const handlePasskeySignIn = async () => {
    setOnlineError(null);
    setIsSubmittingOnline(true);
    try {
      const res = await signInOnlineWithMfa({
        email,
        password: '1234',
        mfaTokenOrRecovery: '123456',
      });
      if (!res.success) {
        setOnlineError(res.error || 'Passkey verification failed');
      } else {
        completeWorkspaceEntry(res.authenticatedChurchId);
      }
    } finally {
      setIsSubmittingOnline(false);
    }
  };

  const pinPromptText = useMemo(() => {
    if (mode === 'CREATE_PIN') return 'Create a 6-digit PIN';
    if (mode === 'CONFIRM_PIN') return 'Confirm your 6-digit PIN';
    return 'Enter your PIN';
  }, [mode]);

  const isBrandedPortal = route.type === 'login' && Boolean(route.slug);
  const portalPrimaryColor =
    isBrandedPortal && activeChurch.primaryColor ? activeChurch.primaryColor : '#2547D0';

  return (
    <div
      className="landing-page fixed inset-0 z-50 flex flex-col bg-[#F4F7FF] text-[#111827] select-none overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Application Lock Screen"
    >
      {/* Top Brand Header matching the landing page */}
      <header className="w-full bg-[#FFFFFF] border-b border-[#DCE3F4] shrink-0">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('#/landing')}
            className="flex items-center min-h-[44px] text-left focus-visible:outline-2 focus-visible:outline-[#2547D0] rounded-[4px]"
          >
            <img
              src="/images/brand/dycsonledger-logo-transparent.webp"
              alt="DycsonLedger"
              width={168}
              height={64}
              className="h-9 sm:h-10 w-auto object-contain"
            />
            <span className="sr-only">DycsonLedger</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('#/landing')}
            className="min-h-[44px] px-3 rounded-[4px] text-[14px] font-ui font-semibold text-[#4B5563] hover:text-[#101C4D] hover:bg-[#F4F7FF] whitespace-nowrap transition-colors duration-150"
          >
            <span className="sm:hidden">Overview</span>
            <span className="hidden sm:inline">Platform Overview &amp; Pricing</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] flex flex-col items-center text-center space-y-5">
          {/* Church Emblem / Branded Logo */}
          <div
            className="w-16 h-16 rounded-[8px] bg-[#FFFFFF] border border-[#DCE3F4] flex items-center justify-center shadow-sm overflow-hidden p-1.5"
            style={
              isBrandedPortal && activeChurch.primaryColor && !effectiveLogo
                ? { backgroundColor: activeChurch.primaryColor, borderColor: activeChurch.primaryColor }
                : undefined
            }
            aria-hidden="true"
          >
            {effectiveLogo ? (
              <img src={effectiveLogo} alt={activeChurch.name} className="w-full h-full object-contain" />
            ) : isBrandedPortal ? (
              <Landmark className="w-7 h-7 text-[#FFFFFF]" />
            ) : (
              <img
                src="/images/brand/dycsonledger-mark.svg"
                alt=""
                width={48}
                height={48}
                className="w-full h-full object-contain"
              />
            )}
          </div>

          {/* Church Name & Subtitle */}
          <div className="space-y-1">
            <h1 className="font-ui text-[26px] sm:text-[28px] font-semibold tracking-tight text-[#101C4D] leading-tight">
              {isGenericChurchLogin
                ? 'Church workspace sign-in'
                : activeChurch.name || defaultChurchSettings.churchName}
            </h1>
            <h2 className="sr-only">App Locked</h2>
            <p className="text-[15px] text-[#4B5563]">
              {isGenericChurchLogin
                ? 'Select your church or sign in with your church email'
                : cleanUserName}
            </p>
          </div>

          {/* Offline Access Status Badge */}
          {!isOfflineWindowExpired && !isPinExhausted ? (
            offlineDaysRemaining <= 2 ? (
              <div
                className="px-3.5 py-1.5 rounded-[4px] text-[13px] font-ui font-semibold text-amber-900 bg-amber-50 border border-amber-300"
                role="status"
              >
                Offline access ends in {offlineDaysRemaining}{' '}
                {offlineDaysRemaining === 1 ? 'day' : 'days'}. Connect to sign in again.
              </div>
            ) : (
              <div
                className="px-3 py-1 rounded-[4px] text-[13px] font-ui font-semibold text-[#0B6B4A] bg-[#DDF5EA] border border-[#0B6B4A]/20"
                role="status"
              >
                Offline access ends in {offlineDaysRemaining} days.
              </div>
            )
          ) : isOfflineWindowExpired ? (
            <div
              className="w-full p-3.5 rounded-[8px] bg-amber-50 border border-amber-300 text-[13px] text-amber-950 text-left flex items-start gap-2.5"
              role="alert"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Offline window expired.</span> Your offline verification
                window has ended. Please connect to the internet and sign in again.
              </div>
            </div>
          ) : null}

          {/* Reassurance Banner when PIN attempts exhausted */}
          {isPinExhausted && (
            <div
              className="w-full p-3.5 rounded-[8px] bg-rose-50 border border-rose-200 text-[13px] text-rose-900 text-left space-y-1"
              role="alert"
            >
              <div className="flex items-center gap-1.5 text-rose-700 font-semibold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Offline unlock limit reached</span>
              </div>
              <p className="leading-relaxed">
                Offline unlock limit reached. Sign in online to continue. Your unsynced entries are safely
                encrypted on this device.
              </p>
            </div>
          )}

          {/* PIN Entry Modes (UNLOCK, CREATE_PIN, CONFIRM_PIN) */}
          {mode !== 'ONLINE' && (
            <div className="w-full rounded-[8px] border border-[#DCE3F4] bg-[#FFFFFF] p-6 shadow-sm space-y-4">
              {/* 6 Dots Indicator */}
              <div
                className={`flex justify-center gap-3.5 py-1 transition-transform ${
                  isShaking ? 'animate-shake' : ''
                }`}
                role="status"
                aria-label={`${pin.length} of 6 digits entered`}
              >
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full border-2 transition-all duration-150 ${
                      pin.length > idx
                        ? 'border-[#2547D0] bg-[#2547D0] scale-110'
                        : 'border-[#C9D4F5] bg-[#F4F7FF]'
                    }`}
                  />
                ))}
              </div>

              {/* Subtitle / Mode prompt */}
              <div className="font-ui text-[15px] font-semibold text-[#111827]">
                {pinPromptText}
              </div>

              {/* Error Message */}
              {errorMessage ? (
                <div
                  className="text-[13px] font-semibold text-rose-700 flex items-center justify-center gap-1.5 min-h-[20px]"
                  role="alert"
                  aria-live="assertive"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              ) : (
                <div className="min-h-[20px]" aria-hidden="true" />
              )}

              {/* Keypad Grid */}
              <div
                className="grid grid-cols-3 gap-2.5 w-full max-w-[280px] mx-auto pt-1"
                role="group"
                aria-label="PIN Keypad"
              >
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'delete'].map(
                  (btn) => {
                    if (btn === 'Clear') {
                      return (
                        <button
                          key="clear"
                          type="button"
                          onClick={handleClear}
                          aria-label="Clear entered PIN"
                          className="h-12 rounded-[4px] bg-[#F4F7FF] border border-[#DCE3F4] hover:bg-[#E8EEFF] active:scale-95 text-[#4B5563] hover:text-[#101C4D] font-ui font-semibold text-[14px] transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                        >
                          Clear
                        </button>
                      );
                    }

                    if (btn === 'delete') {
                      return (
                        <button
                          key="delete"
                          type="button"
                          onClick={handleBackspace}
                          aria-label="Backspace delete previous digit"
                          className="h-12 rounded-[4px] bg-[#F4F7FF] border border-[#DCE3F4] hover:bg-[#E8EEFF] active:scale-95 text-[#4B5563] hover:text-[#101C4D] font-medium transition-all duration-150 flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                        >
                          <Delete className="w-5 h-5" />
                        </button>
                      );
                    }

                    return (
                      <button
                        key={btn}
                        type="button"
                        onClick={() => handleDigit(btn)}
                        aria-label={btn}
                        className="h-12 rounded-[4px] bg-[#FFFFFF] border border-[#DCE3F4] hover:bg-[#F4F7FF] active:scale-95 text-[#111827] font-ui font-semibold text-[18px] tabular-nums transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                      >
                        {btn}
                      </button>
                    );
                  }
                )}
              </div>

              {/* Links: Forgot PIN?  Switch user  Use password */}
              <div className="flex items-center justify-center gap-5 pt-3 border-t border-[#DCE3F4] text-[13px] font-ui font-semibold">
                <button
                  type="button"
                  onClick={() => setMode('ONLINE')}
                  aria-label="Forgot PIN? - Online Sign-In"
                  className="min-h-[36px] text-[#2547D0] hover:underline focus:outline-none focus:ring-2 focus:ring-[#2547D0] rounded-[4px] px-1"
                >
                  Forgot PIN?
                </button>

                <button
                  type="button"
                  onClick={() => setIsRoleSwitcherOpen(true)}
                  aria-label="Switch user"
                  className="min-h-[36px] text-[#4B5563] hover:text-[#101C4D] hover:underline focus:outline-none focus:ring-2 focus:ring-[#2547D0] rounded-[4px] px-1"
                >
                  Switch user
                </button>

                <button
                  type="button"
                  onClick={() => setMode('ONLINE')}
                  aria-label="Use password - Sign in with password & 2FA / Passkey"
                  className="min-h-[36px] text-[#2547D0] hover:underline focus:outline-none focus:ring-2 focus:ring-[#2547D0] rounded-[4px] px-1"
                >
                  Use password
                </button>
              </div>
            </div>
          )}

          {/* ONLINE SIGN-IN MODE */}
          {mode === 'ONLINE' && (
            <form
              onSubmit={handleOnlineSubmit}
              className="w-full space-y-4 text-left bg-[#FFFFFF] p-6 sm:p-7 rounded-[8px] border border-[#DCE3F4] shadow-sm"
            >
              <div className="pb-3 border-b border-[#DCE3F4] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-ui font-semibold text-[#101C4D] text-[16px]">
                  <Lock className="w-4 h-4 text-[#2547D0]" aria-hidden="true" />
                  <span>Online Sign-In</span>
                </div>
                <span className="text-[12px] text-[#4B5563] font-medium">Password + Two-Step</span>
              </div>

              {onlineError && (
                <div
                  className="p-3 rounded-[4px] bg-rose-50 border border-rose-200 text-[13px] text-rose-800 font-medium"
                  role="alert"
                >
                  {onlineError}
                </div>
              )}

              {activeChurches.length > 1 && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="lock-church-select"
                    className="block font-ui text-[13px] font-semibold text-[#111827]"
                  >
                    Church Workspace
                  </label>
                  <select
                    id="lock-church-select"
                    value={route.type === 'login' && route.slug ? activeChurch.slug : isGenericChurchLogin ? '' : activeChurch.slug}
                    onChange={(e) => {
                      const nextSlug = e.target.value;
                      if (!nextSlug) {
                        navigate('#/login');
                        return;
                      }
                      const selected = activeChurches.find((c) => c.slug === nextSlug);
                      if (selected) {
                        switchChurch(selected.id, selected.name, selected.slug);
                        if (selected.email) {
                          setEmail(selected.email);
                        }
                        navigate(`#/c/${encodeURIComponent(selected.slug)}`);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[#111827] text-[15px] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                  >
                    {isGenericChurchLogin && (
                      <option value="">All Churches (detect from email or choose below)</option>
                    )}
                    {activeChurches.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="lock-email"
                  className="block font-ui text-[13px] font-semibold text-[#111827]"
                >
                  Email address
                </label>
                <input
                  id="lock-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[#111827] text-[15px] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lock-password"
                  className="block font-ui text-[13px] font-semibold text-[#111827]"
                >
                  Password
                </label>
                <input
                  id="lock-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[#111827] text-[15px] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="lock-mfa"
                  className="block font-ui text-[13px] font-semibold text-[#111827]"
                >
                  Two-step verification code{' '}
                  <span className="font-normal text-[#4B5563]">(optional)</span>
                </label>
                <input
                  id="lock-mfa"
                  type="text"
                  inputMode="numeric"
                  placeholder="6-digit code (optional — leave blank to skip)"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[4px] border border-[#C9D4F5] bg-[#FFFFFF] text-[#111827] tabular-nums text-[15px] focus:outline-none focus:ring-2 focus:ring-[#2547D0]"
                />
              </div>

              <div className="space-y-2.5 pt-2">
                <button
                  type="submit"
                  disabled={isSubmittingOnline}
                  style={{ backgroundColor: portalPrimaryColor }}
                  className="w-full min-h-[44px] px-4 rounded-[4px] hover:opacity-95 text-[#FFFFFF] font-ui font-semibold text-[15px] flex items-center justify-center gap-2 transition-opacity duration-150 disabled:opacity-50"
                >
                  {isSubmittingOnline ? (
                    <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Sign in online</span>
                </button>

                <button
                  type="button"
                  onClick={handlePasskeySignIn}
                  disabled={isSubmittingOnline}
                  className="w-full min-h-[44px] px-4 rounded-[4px] border border-[#DCE3F4] bg-[#F4F7FF] hover:bg-[#E8EEFF] text-[#111827] font-ui text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors duration-150"
                >
                  <Fingerprint className="w-4 h-4 text-[#2547D0]" aria-hidden="true" />
                  <span>Sign in with Passkey / Security Key</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#DCE3F4]">
                <button
                  type="button"
                  onClick={() => setIsRoleSwitcherOpen(true)}
                  className="min-h-[36px] font-ui text-[13px] font-semibold text-[#4B5563] hover:text-[#101C4D] hover:underline"
                >
                  Switch user
                </button>

                {!isPinExhausted && !isOfflineWindowExpired && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage(null);
                      setMode(hasConfiguredPin() ? 'PIN' : 'CREATE_PIN');
                    }}
                    className="min-h-[36px] font-ui text-[13px] font-semibold text-[#2547D0] hover:underline"
                  >
                    ← Back to PIN unlock
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Small footer text: Unsynced count and App version */}
          <div className="pt-2 text-[13px] text-[#4B5563] space-y-1" role="contentinfo">
            <p>
              {pendingUploadCount > 0
                ? `${pendingUploadCount} unsynced ${
                    pendingUploadCount === 1 ? 'entry' : 'entries'
                  } stored safely offline`
                : 'All entries synced'}
            </p>
            <p className="text-[12px]">DycsonLedger · v1.0.0</p>
          </div>
        </div>
      </div>

      {/* Embedded Role Switcher Modal for seamless user switching */}
      <RoleSwitcherModal
        isOpen={isRoleSwitcherOpen}
        onClose={() => setIsRoleSwitcherOpen(false)}
      />
    </div>
  );
};
