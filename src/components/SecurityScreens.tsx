import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Delete,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { CloudUserProfile } from '../types/cloud';
import { AppSettings } from '../types/ledger';
import {
  authenticateBiometricCredential,
  generateRecoveryCode,
  generateSalt,
  hashSecret,
  verifySecret,
} from '../utils/crypto';
import { formatDigits } from '../utils/formatters';
import { registerBackHandler } from '../utils/backNavigation';
import { playKeypadClick, playPinError } from '../utils/feedbackEffects';
import { getCurrentLanguage, useLanguage } from '../utils/i18n';
import { CustomerAvatar } from './CustomerAvatar';

interface PinSetupProps {
  onComplete: (settings: AppSettings) => Promise<void>;
}

export const PinSetupScreen: React.FC<PinSetupProps> = ({ onComplete }) => {
  const { t } = useLanguage();
  const [step, setStep] = useState<'create' | 'confirm' | 'recovery'>('create');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [shopName, setShopName] = useState(() =>
    getCurrentLanguage() === 'en' ? 'HisabBondhu' : 'হিসাব বন্ধু'
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [pendingSettings, setPendingSettings] = useState<AppSettings | null>(null);
  const [recoveryPlain, setRecoveryPlain] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (step !== 'confirm') return;
    return registerBackHandler(() => {
      setError('');
      setConfirmPin('');
      setStep('create');
      return true;
    });
  }, [step]);

  const handleDigit = (digit: string) => {
    setError('');
    if (step === 'create') {
      if (pin.length < 4) {
        playKeypadClick();
        setPin((p) => p + digit);
      }
    } else if (step === 'confirm') {
      if (confirmPin.length < 4) {
        playKeypadClick();
        setConfirmPin((p) => p + digit);
      }
    }
  };

  const handleBackspace = () => {
    setError('');
    if (step === 'create') {
      setPin((p) => p.slice(0, -1));
    } else if (step === 'confirm') {
      setConfirmPin((p) => p.slice(0, -1));
    }
  };

  const handleNextFromCreate = () => {
    if (pin.length !== 4) {
      setError(t('PIN অবশ্যই ৪ ডিজিটের হতে হবে।', 'PIN must be exactly 4 digits.'));
      return;
    }
    setError('');
    setConfirmPin('');
    setStep('confirm');
  };

  const handleConfirmSetup = async () => {
    if (confirmPin !== pin) {
      playPinError();
      setError(
        t('PIN মেলেনি। আবার একই ৪ ডিজিটের PIN দিন।', 'PINs do not match. Re-enter the same 4-digit PIN.')
      );
      setConfirmPin('');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const pinSalt = generateSalt();
      const pinHash = await hashSecret(pin, pinSalt);
      const recoveryPlainCode = generateRecoveryCode();
      const recoverySalt = generateSalt();
      const recoveryHash = await hashSecret(recoveryPlainCode, recoverySalt);

      const settings: AppSettings = {
        id: 'primary',
        schemaVersion: 1,
        pinHash,
        pinSalt,
        pinLength: 4,
        biometricEnabled: false,
        biometricCredentialId: undefined,
        requirePinOnLaunch: true,
        autoLockMinutes: 5,
        recoveryCodeHash: recoveryHash,
        recoveryCodeSalt: recoverySalt,
        shopName: shopName.trim() || 'হিসাব বন্ধু',
        ownerName: t('ব্যবসা মালিক', 'Business Owner'),
        language: getCurrentLanguage(),
        lastBackupDate: null,
        failedAttempts: 0,
        lockoutUntil: null,
      };

      setPendingSettings(settings);
      setRecoveryPlain(recoveryPlainCode);
      setStep('recovery');
    } catch {
      setError(t('PIN সংরক্ষণে সমস্যা হয়েছে। আবার চেষ্টা করুন।', 'Failed to save PIN. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRecovery = async () => {
    try {
      await navigator.clipboard.writeText(recoveryPlain);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard might be restricted; user can read it on screen
    }
  };

  const handleFinish = async () => {
    if (!pendingSettings) return;
    setBusy(true);
    try {
      await onComplete(pendingSettings);
    } finally {
      setBusy(false);
    }
  };

  const activeValue = step === 'create' ? pin : confirmPin;

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/app-logo.png"
            alt={t('হিসাব বন্ধু', 'HisabBondhu')}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover shadow-lg border border-[var(--paid-border)] mb-4"
          />
          <h1 className="text-2xl font-bold text-[var(--text-main)] tracking-tight">
            {t('হিসাব বন্ধু', 'HisabBondhu')}
          </h1>
          <p className="text-sm text-[var(--text-body)] mt-1">
            {step === 'create' &&
              t('নিরাপদ ব্যবহারের জন্য ৪ ডিজিটের PIN তৈরি করুন', 'Create a 4-digit PIN for security')}
            {step === 'confirm' &&
              t('নিশ্চিত করতে একই ৪ ডিজিটের PIN পুনরায় দিন', 'Re-enter the same 4-digit PIN to confirm')}
            {step === 'recovery' &&
              t('গুরুত্বপূর্ণ: আপনার Recovery Key সংরক্ষণ করুন', 'Important: Save your Recovery Key')}
          </p>
        </div>

        {step !== 'recovery' ? (
          <>
            {step === 'create' && (
              <div className="mb-5">
                <label className="block text-xs text-[var(--text-muted)] mb-1.5">
                  {t('দোকান বা ব্যবসার নাম (ঐচ্ছিক)', 'Shop or Business Name (Optional)')}
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder={t('যেমন: মদিনা জেনারেল স্টোর', 'e.g. Madina General Store')}
                    className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#00D084]"
                  />
                </div>
              </div>
            )}

            {/* 4-Digit PIN Dots */}
            <div className="flex items-center justify-center gap-3.5 my-5">
              {Array.from({ length: 4 }).map((_, idx) => {
                const filled = idx < activeValue.length;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full transition-colors border ${
                      filled
                        ? 'bg-[var(--paid-bg)] border-[var(--paid-bg)]'
                        : 'bg-[var(--surface-sub)] border-[var(--border-subtle)]'
                    }`}
                  />
                );
              })}
            </div>

            <div className="text-center mb-4">
              <span className="text-xs text-[var(--text-muted)]">
                {step === 'create'
                  ? t(
                      `ডিজিট: ${formatDigits(pin.length)} / ৪`,
                      `Digits: ${formatDigits(pin.length)} / 4`
                    )
                  : t(
                      `নিশ্চিত করুন (${formatDigits(confirmPin.length)} / ৪)`,
                      `Confirm (${formatDigits(confirmPin.length)} / 4)`
                    )}
              </span>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)] text-center">
                {error}
              </div>
            )}

            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2.5 mb-5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigit(d)}
                  className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] active:scale-95 border border-[var(--border-subtle)] text-xl font-semibold text-[var(--text-main)] transition-transform cursor-pointer tabular-nums"
                >
                  {formatDigits(d)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  if (step === 'confirm') {
                    setStep('create');
                    setConfirmPin('');
                  } else {
                    setPin('');
                  }
                }}
                className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-body)] cursor-pointer"
              >
                {step === 'confirm' ? t('পিছনে', 'Back') : t('মুছুন', 'Clear')}
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] active:scale-95 border border-[var(--border-subtle)] text-xl font-semibold text-[var(--text-main)] transition-transform cursor-pointer tabular-nums"
              >
                {formatDigits('0')}
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                aria-label={t('মুছুন', 'Backspace')}
                className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-body)] cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {step === 'create' ? (
              <button
                type="button"
                onClick={handleNextFromCreate}
                disabled={pin.length !== 4}
                className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--paid-on-bg)] font-bold text-base transition-colors cursor-pointer"
              >
                {t('পরবর্তী ধাপ', 'Next Step')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleConfirmSetup}
                disabled={busy || confirmPin.length !== 4}
                className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed text-[var(--paid-on-bg)] font-bold text-base transition-colors cursor-pointer"
              >
                {busy ? t('সংরক্ষণ হচ্ছে...', 'Saving...') : t('PIN নিশ্চিত করুন', 'Confirm PIN')}
              </button>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--surface-sub)] border border-[var(--paid-border)] text-center">
              <div className="text-xs text-[var(--text-body)] mb-2">
                {t('আপনার নিরাপদ PIN Recovery Key', 'Your Secure PIN Recovery Key')}
              </div>
              <div className="font-mono-num text-xl font-bold text-[var(--accent-text)] tracking-wider select-all">
                {recoveryPlain}
              </div>
              <button
                type="button"
                onClick={handleCopyRecovery}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-main)] hover:border-[#00D084] cursor-pointer"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--paid-text)]" /> {t('কপি হয়েছে', 'Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[var(--paid-text)]" /> {t('কপি করুন', 'Copy')}
                  </>
                )}
              </button>
            </div>
            <p className="text-xs text-[var(--text-body)] leading-relaxed">
              {t(
                'ভবিষ্যতে কখনো PIN ভুলে গেলে এই Recovery Key দিয়ে আপনার হিসাব অক্ষত রেখে নতুন PIN সেট করতে পারবেন। এটি নিরাপদ জায়গায় লিখে রাখুন।',
                'If you ever forget your PIN, you can reset it using this Recovery Key without losing any records. Keep it in a safe place.'
              )}
            </p>
            <button
              type="button"
              onClick={handleFinish}
              disabled={busy}
              className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-base transition-colors cursor-pointer"
            >
              {busy ? t('শুরু হচ্ছে...', 'Starting...') : t('সংরক্ষণ করেছি, প্রবেশ করুন', 'Saved, Enter App')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

interface LockScreenProps {
  settings: AppSettings;
  userProfile?: CloudUserProfile | null;
  isAdmin?: boolean;
  onUnlock: (target?: 'home' | 'admin') => void;
  onUpdateSettings: (updated: AppSettings) => Promise<void>;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  settings,
  userProfile,
  isAdmin = false,
  onUnlock,
  onUpdateSettings,
}) => {
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adminMode, setAdminMode] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinShakeKey, setPinShakeKey] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());

  const lockedUntil = settings.lockoutUntil ?? 0;
  const remainingSec = Math.max(0, Math.ceil((lockedUntil - nowMs) / 1000));
  const isTemporarilyLocked = remainingSec > 0;

  useEffect(() => {
    if (!isTemporarilyLocked) return;
    const timer = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(timer);
  }, [isTemporarilyLocked]);

  useEffect(() => {
    if (!recoveryMode) return;
    return registerBackHandler(() => {
      setRecoveryMode(false);
      setError('');
      return true;
    });
  }, [recoveryMode]);

  const expectedPinLength = settings.pinLength === 6 || settings.pinLength === 5 ? settings.pinLength : 4;

  const handleDigit = (d: string) => {
    if (isTemporarilyLocked || busy) return;
    setError('');
    if (pin.length < expectedPinLength) {
      if (settings.soundEffectsEnabled !== false) playKeypadClick();
      setPin((p) => p + d);
    }
  };

  const handleSubmitPin = async () => {
    if (isTemporarilyLocked) return;
    if (pin.length < 4) {
      setError(t('অন্তত ৪ ডিজিটের PIN দিন।', 'Enter at least a 4-digit PIN.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await verifySecret(pin, settings.pinSalt, settings.pinHash);
      if (ok) {
        if (settings.failedAttempts > 0 || settings.lockoutUntil) {
          await onUpdateSettings({
            ...settings,
            failedAttempts: 0,
            lockoutUntil: null,
          });
        }
        onUnlock(isAdmin && adminMode ? 'admin' : 'home');
      } else {
        const nextFailed = (settings.failedAttempts || 0) + 1;
        const shouldLock = nextFailed >= 5;
        const lockoutUntil = shouldLock ? Date.now() + 30000 : null;
        await onUpdateSettings({
          ...settings,
          failedAttempts: shouldLock ? 0 : nextFailed,
          lockoutUntil,
        });
        if (settings.soundEffectsEnabled !== false) playPinError();
        setPinShakeKey((k) => k + 1);
        setPin('');
        setError(
          shouldLock
            ? t(
                'বারবার ভুল PIN দেওয়ার কারণে ৩০ সেকেন্ডের জন্য সাময়িক লক করা হয়েছে।',
                'Temporarily locked for 30 seconds due to multiple incorrect PIN attempts.'
              )
            : t(
                `ভুল PIN! আরও ${formatDigits(5 - nextFailed)} বার চেষ্টা বাকি আছে।`,
                `Incorrect PIN! ${formatDigits(5 - nextFailed)} attempts remaining.`
              )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (!settings.biometricEnabled || !settings.biometricCredentialId) return;
    setBusy(true);
    setError('');
    try {
      const res = await authenticateBiometricCredential(settings.biometricCredentialId);
      if (res.ok) {
        onUnlock(isAdmin && adminMode ? 'admin' : 'home');
      } else {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!recoveryInput.trim()) {
      setError(t('Recovery Key লিখুন।', 'Enter your Recovery Key.'));
      return;
    }
    if (!/^\d{4}$/.test(newPin)) {
      setError(t('নতুন PIN অবশ্যই ৪ ডিজিটের সংখ্যা হতে হবে।', 'New PIN must be 4 digits.'));
      return;
    }
    if (newPin !== confirmNewPin) {
      setError(t('নতুন PIN দুটি মেলেনি।', 'New PINs do not match.'));
      return;
    }

    setBusy(true);
    try {
      const valid = await verifySecret(
        recoveryInput.trim().toUpperCase(),
        settings.recoveryCodeSalt,
        settings.recoveryCodeHash
      );
      if (!valid) {
        setError(t('Recovery Key সঠিক নয়।', 'Invalid Recovery Key.'));
        return;
      }
      const newSalt = generateSalt();
      const newHash = await hashSecret(newPin, newSalt);
      await onUpdateSettings({
        ...settings,
        pinHash: newHash,
        pinSalt: newSalt,
        pinLength: 4,
        failedAttempts: 0,
        lockoutUntil: null,
      });
      setRecoveryMode(false);
      onUnlock(isAdmin && adminMode ? 'admin' : 'home');
    } finally {
      setBusy(false);
    }
  };

  const shopName = settings.shopName || userProfile?.shopName || t('হিসাব বন্ধু', 'HisabBondhu');
  const ownerName = settings.ownerName || userProfile?.displayName || t('ব্যবসা মালিক', 'Business Owner');
  const ownerPhone = settings.ownerPhone || userProfile?.phone || '';
  const ownerPhoto = settings.ownerPhotoDataUrl || userProfile?.photoDataUrl || '';
  const ownerEmail = userProfile?.email || '';

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-4 sm:p-6">
      <div className="relative w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 sm:p-8 shadow-2xl">
        {isAdmin && !recoveryMode && (
          <button
            type="button"
            onClick={() => {
              setAdminMode((prev) => !prev);
              setError('');
            }}
            aria-pressed={adminMode}
            title={t('অ্যাডমিন প্যানেল', 'Admin Panel')}
            className={`absolute top-5 right-5 min-h-[38px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              adminMode
                ? 'bg-[var(--paid-bg)] text-[var(--paid-on-bg)] border-[var(--paid-bg)] shadow-lg'
                : 'bg-[var(--surface-sub)] text-[var(--text-body)] border-[var(--border-subtle)] hover:border-[var(--paid-border)] hover:text-[var(--text-main)]'
            }`}
          >
            <ShieldCheck className={`w-4 h-4 ${adminMode ? 'text-[var(--paid-on-bg)]' : 'text-[var(--paid-text)]'}`} />
            <span>{t('অ্যাডমিন', 'Admin')}</span>
          </button>
        )}

        <div className="flex flex-col items-center text-center mb-5">
          <div className="relative mb-3">
            {ownerPhoto ? (
              <CustomerAvatar
                name={ownerName || shopName}
                photoUrl={ownerPhoto}
                size="lg"
              />
            ) : (
              <img
                src="/app-logo.png"
                alt={shopName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover border border-[var(--paid-border)] shadow-md"
              />
            )}
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-[var(--surface-card)] border border-[var(--paid-border)] flex items-center justify-center shadow">
              <Lock className="w-3.5 h-3.5 text-[var(--paid-text)]" />
            </div>
          </div>

          <h1 className="text-xl font-bold text-[var(--text-main)] truncate max-w-full">
            {shopName}
          </h1>

          {/* User Profile Card */}
          <div className="w-full mt-2.5 px-3.5 py-2.5 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs space-y-1">
            <div className="font-semibold text-[var(--text-main)] truncate">{ownerName}</div>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-body)]">
              {ownerPhone && (
                <span className="inline-flex items-center gap-1 text-[var(--accent-text)] font-mono-num">
                  <Phone className="w-3 h-3" />
                  {ownerPhone}
                </span>
              )}
              {ownerEmail && (
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)] truncate max-w-[230px]">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span className="truncate">{ownerEmail}</span>
                </span>
              )}
            </div>
          </div>

          <p className={`text-xs mt-3 ${adminMode ? 'text-[var(--accent-text)] font-semibold' : 'text-[var(--text-body)]'}`}>
            {recoveryMode
              ? t('Recovery Key দিয়ে নতুন ৪ ডিজিটের PIN সেট করুন', 'Set a new 4-digit PIN using Recovery Key')
              : adminMode
              ? t(
                  `অ্যাডমিন প্যানেলে ঢুকতে ${formatDigits(expectedPinLength)} ডিজিটের PIN দিন`,
                  `Enter your ${formatDigits(expectedPinLength)}-digit PIN for Admin Panel`
                )
              : t(
                  `প্রবেশ করতে আপনার ${formatDigits(expectedPinLength)} ডিজিটের PIN দিন`,
                  `Enter your ${formatDigits(expectedPinLength)}-digit PIN to unlock`
                )}
          </p>
        </div>

        {!recoveryMode ? (
          <>
            <div
              key={`pin-row-${pinShakeKey}`}
              className={`flex items-center justify-center gap-3.5 my-5 ${
                pinShakeKey > 0 ? 'hb-pin-shake' : ''
              }`}
            >
              {Array.from({ length: expectedPinLength }).map((_, idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={`${idx}-${filled ? 'on' : 'off'}`}
                    className={`w-4 h-4 rounded-full border transition-colors ${
                      filled
                        ? 'hb-pin-dot-fill bg-[var(--paid-bg)] border-[var(--paid-bg)] shadow-[0_0_10px_rgba(0,208,132,0.55)]'
                        : 'bg-[var(--surface-sub)] border-[var(--border-subtle)]'
                    }`}
                  />
                );
              })}
            </div>
            {expectedPinLength > 4 && (
              <p className="text-[11px] text-[var(--text-muted)] text-center -mt-2 mb-3">
                {t(
                  'ঢোকার পর সেটিংস থেকে ৪ ডিজিটের PIN সেট করতে পারবেন',
                  'You can switch to a 4-digit PIN in Settings after unlocking'
                )}
              </p>
            )}

            {isTemporarilyLocked && (
              <div className="mb-4 p-3 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn-text)] text-center">
                {t(
                  `সাময়িক লক: ${formatDigits(remainingSec)} সেকেন্ড অপেক্ষা করুন`,
                  `Temporarily locked: wait ${formatDigits(remainingSec)}s`
                )}
              </div>
            )}

            {error && !isTemporarilyLocked && (
              <div className="mb-4 p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)] text-center">
                {error}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5 mb-5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigit(d)}
                  disabled={isTemporarilyLocked || busy}
                  className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] active:scale-95 disabled:opacity-40 border border-[var(--border-subtle)] text-xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer"
                >
                  {formatDigits(d)}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPin('');
                  setError('');
                }}
                className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-body)] cursor-pointer"
              >
                {t('মুছুন', 'Clear')}
              </button>
              <button
                type="button"
                onClick={() => handleDigit('0')}
                disabled={isTemporarilyLocked || busy}
                className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] active:scale-95 disabled:opacity-40 border border-[var(--border-subtle)] text-xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer"
              >
                {formatDigits('0')}
              </button>
              <button
                type="button"
                onClick={() => setPin((p) => p.slice(0, -1))}
                aria-label={t('পিছনে', 'Backspace')}
                className="h-13 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-body)] cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleSubmitPin}
                disabled={busy || isTemporarilyLocked || pin.length < 4}
                className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] disabled:opacity-40 text-[var(--paid-on-bg)] font-bold text-base transition-colors cursor-pointer"
              >
                {busy
                  ? t('যাচাই হচ্ছে...', 'Verifying...')
                  : adminMode
                  ? t('অ্যাডমিন প্যানেলে প্রবেশ করুন', 'Enter Admin Panel')
                  : t('প্রবেশ করুন', 'Unlock')}
              </button>

              {settings.biometricEnabled && settings.biometricCredentialId && (
                <button
                  type="button"
                  onClick={handleBiometricUnlock}
                  disabled={busy}
                  className="w-full h-12 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-main)] font-medium text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Fingerprint className="w-5 h-5 text-[var(--paid-text)]" />
                  {t('Fingerprint দিয়ে প্রবেশ করুন', 'Unlock with Fingerprint')}
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(true);
                  setError('');
                }}
                className="w-full py-2.5 text-xs text-[var(--text-muted)] hover:text-[var(--accent-text)] transition-colors cursor-pointer"
              >
                {t('PIN ভুলে গেছেন? Recovery Key দিয়ে খুলুন', 'Forgot PIN? Unlock with Recovery Key')}
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleRecoverPin} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
                {error}
              </div>
            )}
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">Recovery Key</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value)}
                  placeholder="HB-XXXX-XXXX"
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-sm font-mono-num text-[var(--text-main)] uppercase focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('নতুন ৪ ডিজিটের PIN', 'New 4-Digit PIN')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('নতুন PIN নিশ্চিত করুন', 'Confirm New PIN')}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={confirmNewPin}
                onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, ''))}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(false);
                  setError('');
                }}
                className="flex-1 h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-body)] cursor-pointer"
              >
                {t('বাতিল', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-sm font-bold cursor-pointer"
              >
                {t('PIN রিসেট করুন', 'Reset PIN')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface PinConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  settings: AppSettings;
  onCancel: () => void;
  onVerified: () => void | Promise<void>;
}

export const PinConfirmModal: React.FC<PinConfirmModalProps> = ({
  open,
  title,
  description,
  settings,
  onCancel,
  onVerified,
}) => {
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    return registerBackHandler(() => {
      setPin('');
      setError('');
      onCancel();
      return true;
    });
  }, [open, onCancel]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin) {
      setError(t('PIN দিন।', 'Enter PIN.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ok = await verifySecret(pin, settings.pinSalt, settings.pinHash);
      if (!ok) {
        if (settings.soundEffectsEnabled !== false) playPinError();
        setError(t('ভুল PIN! সঠিক PIN দিন।', 'Incorrect PIN! Please enter the right PIN.'));
        return;
      }
      setPin('');
      await onVerified();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="backdrop-enter fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="modal-enter w-full max-w-sm bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn-border)] flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5 text-[var(--warn-text)]" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--text-main)]">{title}</h3>
            <p className="text-xs text-[var(--text-body)]">{description}</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          {error && (
            <div className="p-2.5 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1.5">
              {t('আপনার PIN লিখুন', 'Enter your PIN')}
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-3 text-center text-lg tracking-[0.5em] text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError('');
                onCancel();
              }}
              className="flex-1 h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-body)] cursor-pointer"
            >
              {t('বাতিল', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="flex-1 h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] disabled:opacity-40 text-[var(--paid-on-bg)] text-sm font-bold cursor-pointer"
            >
              {busy ? t('যাচাই...', 'Verifying...') : t('নিশ্চিত করুন', 'Confirm')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
