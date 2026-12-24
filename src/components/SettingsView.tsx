import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Cloud,
  Crown,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CloudUserProfile } from '../types/cloud';
import { AppLanguage, AppSettings } from '../types/ledger';
import { getEffectiveAppVersion } from '../utils/appVersion';
import { registerBackHandler } from '../utils/backNavigation';
import {
  generateRecoveryCode,
  generateSalt,
  hashSecret,
  verifySecret,
} from '../utils/crypto';
import { unlockAndTestSound } from '../utils/feedbackEffects';
import { useLanguage } from '../utils/i18n';
import { CustomerAvatar } from './CustomerAvatar';
import { PinConfirmModal } from './SecurityScreens';

interface SettingsViewProps {
  settings: AppSettings;
  cloudProfile: CloudUserProfile;
  isAdmin: boolean;
  onBack?: () => void;
  onUpdateSettings: (updated: AppSettings) => Promise<void>;
  onLockNow: () => void;
  onCloudSyncNow: () => Promise<void>;
  onOpenUpgrade: () => void;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  cloudProfile,
  isAdmin,
  onBack,
  onUpdateSettings,
  onLockNow,
  onCloudSyncNow,
  onOpenUpgrade,
  onLogout,
  onNotify,
}) => {
  const { lang, setLang, t } = useLanguage();

  const [showPinChange, setShowPinChange] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [pinError, setPinError] = useState('');

  const [pendingPinAction, setPendingPinAction] = useState<
    null | 'regen_recovery' | 'disable_app_lock'
  >(null);
  const [newRecoveryPlain, setNewRecoveryPlain] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingPinAction && !showPinChange) return;
    return registerBackHandler(() => {
      if (pendingPinAction) {
        setPendingPinAction(null);
        return true;
      }
      if (showPinChange) {
        setShowPinChange(false);
        return true;
      }
      return false;
    });
  }, [pendingPinAction, showPinChange]);

  const currentTheme = settings.theme ?? 'dark';
  const currentLang: AppLanguage = settings.language ?? lang;
  const appLockEnabled = settings.requirePinOnLaunch !== false;

  const handleThemeChange = async (theme: 'dark' | 'light') => {
    if (currentTheme === theme) return;
    await onUpdateSettings({ ...settings, theme });
    onNotify(
      'success',
      theme === 'light'
        ? t('লাইট মোড (দিনের আলো) চালু করা হয়েছে।', 'Light mode enabled.')
        : t('ডার্ক মোড চালু করা হয়েছে।', 'Dark mode enabled.')
    );
  };

  const handleLanguageChange = async (nextLang: AppLanguage) => {
    if (currentLang === nextLang) return;
    setLang(nextLang);
    await onUpdateSettings({ ...settings, language: nextLang });
    onNotify(
      'success',
      nextLang === 'en'
        ? 'App language switched to English.'
        : 'অ্যাপের ভাষা বাংলায় পরিবর্তন করা হয়েছে।'
    );
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    const validOld = await verifySecret(oldPin, settings.pinSalt, settings.pinHash);
    if (!validOld) {
      setPinError(t('বর্তমান PIN সঠিক নয়।', 'Current PIN is incorrect.'));
      return;
    }
    if (!/^\d{4}$/.test(newPin)) {
      setPinError(
        t('নতুন PIN অবশ্যই ৪ ডিজিটের সংখ্যা হতে হবে।', 'New PIN must be exactly 4 digits.')
      );
      return;
    }
    if (newPin !== confirmNewPin) {
      setPinError(t('নতুন PIN দুটি মেলেনি।', 'New PINs do not match.'));
      return;
    }
    const salt = generateSalt();
    const hash = await hashSecret(newPin, salt);
    await onUpdateSettings({
      ...settings,
      pinHash: hash,
      pinSalt: salt,
      pinLength: 4,
    });
    setOldPin('');
    setNewPin('');
    setConfirmNewPin('');
    setShowPinChange(false);
    onNotify(
      'success',
      t('নতুন ৪ ডিজিটের PIN সফলভাবে সেট করা হয়েছে।', 'New 4-digit PIN set successfully.')
    );
  };

  const handlePinVerifiedAction = async () => {
    const action = pendingPinAction;
    setPendingPinAction(null);
    if (!action) return;

    if (action === 'disable_app_lock') {
      await onUpdateSettings({
        ...settings,
        requirePinOnLaunch: false,
      });
      onNotify(
        'success',
        t(
          'অ্যাপ ওপেন লক বন্ধ করা হয়েছে। এখন থেকে সরাসরি অ্যাপে প্রবেশ করবে।',
          'App Open Lock disabled. The app will now open directly.'
        )
      );
      return;
    }

    if (action === 'regen_recovery') {
      const code = generateRecoveryCode();
      const salt = generateSalt();
      const hash = await hashSecret(code, salt);
      await onUpdateSettings({
        ...settings,
        recoveryCodeSalt: salt,
        recoveryCodeHash: hash,
      });
      setNewRecoveryPlain(code);
      onNotify(
        'success',
        t(
          'নতুন Recovery Key তৈরি হয়েছে। নিরাপদ স্থানে সংরক্ষণ করুন।',
          'New Recovery Key generated. Keep it in a safe place.'
        )
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label={t('হোমে ফিরুন', 'Back to Home')}
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-main)] shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-main)]">
            {t('সেটিংস ও নিরাপত্তা', 'Settings & Security')}
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {t(
              'দোকানের প্রোফাইল, ভাষা, থিম, নিরাপত্তা ও ক্লাউড সিঙ্ক',
              'Shop profile, language, theme, security & cloud sync'
            )}
          </p>
        </div>
      </div>

      {/* Cloud Account & Subscription */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
            <Cloud className="w-5 h-5 text-[#00D084]" />
            {t('ক্লাউড অ্যাকাউন্ট ও সাবস্ক্রিপশন', 'Cloud Account & Subscription')}
          </div>
          <span
            className={`text-xs font-bold ${
              isAdmin || cloudProfile.subscriptionStatus === 'lifetime'
                ? 'text-[var(--accent-text)]'
                : 'text-[#FFB74D]'
            }`}
          >
            {isAdmin
              ? t('অ্যাডমিন (আজীবন ফ্রি ও বিজ্ঞাপনমুক্ত)', 'Admin (Lifetime Free & Ad-Free)')
              : cloudProfile.subscriptionStatus === 'lifetime'
              ? t('লাইফটাইম সক্রিয় (বিজ্ঞাপনমুক্ত)', 'Lifetime Active (Ad-Free)')
              : t('ফ্রি প্ল্যান', 'Free Plan')}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center gap-3">
          <CustomerAvatar
            name={settings.ownerName || settings.shopName || cloudProfile.displayName}
            photoUrl={settings.ownerPhotoDataUrl || cloudProfile.photoDataUrl}
            size="md"
          />
          <div className="min-w-0 flex-1 text-xs space-y-0.5">
            <div className="text-[var(--text-main)] font-semibold truncate">
              {settings.ownerName || cloudProfile.displayName}
            </div>
            <div className="text-[var(--text-body)] truncate">{cloudProfile.email}</div>
            {(settings.ownerPhone || cloudProfile.phone) && (
              <div className="text-[var(--accent-text)] font-mono-num">
                {settings.ownerPhone || cloudProfile.phone}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onCloudSyncNow}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-[#00D084]" />
            {t('ক্লাউড সিঙ্ক করুন', 'Sync Cloud Now')}
          </button>

          {!isAdmin && cloudProfile.subscriptionStatus !== 'lifetime' && (
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="min-h-[44px] px-4 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-[#080B0A] text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              {t('লাইফটাইম আপগ্রেড করুন', 'Upgrade to Lifetime')}
            </button>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[#FF5252]/40 text-xs font-semibold text-[#FF5252] flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" /> {t('লগআউট', 'Logout')}
          </button>
        </div>
      </div>

      {/* App Language Selector (Bangla / English) */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
          <Languages className="w-5 h-5 text-[#00D084]" />
          {t('অ্যাপের ভাষা (Language)', 'App Language')}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          {t(
            'অ্যাপটি বাংলা বা ইংরেজি ভাষায় ব্যবহার করতে পছন্দের ভাষা নির্বাচন করুন।',
            'Choose your preferred language for menus, reports, and receipts.'
          )}
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleLanguageChange('bn')}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              currentLang === 'bn'
                ? 'bg-[#00D084] text-[#080B0A] border-[#00D084]'
                : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            বাংলা (Bengali)
          </button>
          <button
            type="button"
            onClick={() => handleLanguageChange('en')}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              currentLang === 'en'
                ? 'bg-[#00D084] text-[#080B0A] border-[#00D084]'
                : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            English
          </button>
        </div>
      </div>

      {/* Theme Appearance Switch */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
          {currentTheme === 'light' ? (
            <Sun className="w-5 h-5 text-[#FFB74D]" />
          ) : (
            <Moon className="w-5 h-5 text-[#00D084]" />
          )}
          {t('অ্যাপের থিম (ডার্ক / লাইট মোড)', 'App Theme (Dark / Light Mode)')}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          {t(
            'দোকানে দিনের আলোতে বা রাতে আরামদায়কভাবে ব্যবহারের জন্য পছন্দের মোড বেছে নিন।',
            'Choose dark or light appearance for comfortable viewing in any lighting.'
          )}
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleThemeChange('dark')}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              currentTheme === 'dark'
                ? 'bg-[#00D084] text-[#080B0A] border-[#00D084]'
                : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            <Moon className="w-4 h-4" /> {t('ডার্ক মোড', 'Dark Mode')}
          </button>
          <button
            type="button"
            onClick={() => handleThemeChange('light')}
            className={`min-h-[46px] px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              currentTheme === 'light'
                ? 'bg-[#00D084] text-[#080B0A] border-[#00D084]'
                : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            <Sun className="w-4 h-4" /> {t('লাইট মোড (দিনের আলো)', 'Light Mode')}
          </button>
        </div>
      </div>

      {/* Sound & Celebration Effects Toggle */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
            {settings.soundEffectsEnabled !== false ? (
              <Volume2 className="w-5 h-5 text-[#00D084]" />
            ) : (
              <VolumeX className="w-5 h-5 text-[var(--text-muted)]" />
            )}
            {t('সাউন্ড ও ভাইব্রেশন ইফেক্ট', 'Sound & Vibration Effects')}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {t(
              'জমা, বাকি শোধ, নতুন কাস্টমার, কিপ্যাড ও ভুল PIN-এ হালকা সাউন্ড ও ভাইব্রেশন',
              'Subtle sound and haptic feedback for payments, new customers, keypad taps, and wrong PIN'
            )}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.soundEffectsEnabled !== false}
          onClick={async () => {
            const nextVal = settings.soundEffectsEnabled === false;
            if (nextVal) {
              unlockAndTestSound();
            }
            await onUpdateSettings({ ...settings, soundEffectsEnabled: nextVal });
            onNotify(
              'success',
              nextVal
                ? t('সাউন্ড ও ভাইব্রেশন চালু করা হয়েছে।', 'Sound & vibration enabled.')
                : t('সাউন্ড ও ভাইব্রেশন বন্ধ করা হয়েছে।', 'Sound & vibration muted.')
            );
          }}
          className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold shrink-0 cursor-pointer transition-colors ${
            settings.soundEffectsEnabled !== false
              ? 'bg-[#00D084] text-[#080B0A] border-[#00D084]'
              : 'bg-[var(--surface-sub)] text-[var(--text-body)] border-[var(--border-subtle)]'
          }`}
        >
          {settings.soundEffectsEnabled !== false ? t('চালু', 'On') : t('বন্ধ', 'Off')}
        </button>
      </div>

      {/* Security Section */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
          <Shield className="w-5 h-5 text-[#00D084]" />
          {t('নিরাপত্তা (Security)', 'Security')}
        </div>

        {/* App Open PIN Lock Toggle */}
        <div className="p-3.5 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-main)]">
              {appLockEnabled ? (
                <Lock className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
              ) : (
                <Unlock className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              )}
              {t('অ্যাপ ওপেন লক (PIN)', 'App Open Lock (PIN)')}
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              {appLockEnabled
                ? t(
                    'প্রতিবার অ্যাপ ওপেন করার সময় PIN দিয়ে প্রবেশ করতে হবে',
                    'Require PIN every time you open the app'
                  )
                : t(
                    'বন্ধ আছে — সরাসরি এনিমেশনসহ অ্যাপে প্রবেশ করবে',
                    'Off — enters the app directly with entrance animations'
                  )}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={appLockEnabled}
            data-ripple={appLockEnabled ? 'paid' : 'soft'}
            onClick={async () => {
              if (appLockEnabled) {
                setPendingPinAction('disable_app_lock');
                return;
              }
              await onUpdateSettings({ ...settings, requirePinOnLaunch: true });
              onNotify(
                'success',
                t(
                  'অ্যাপ ওপেন লক চালু করা হয়েছে। পরের বার অ্যাপ খুললে PIN লাগবে।',
                  'App Open Lock enabled. PIN will be required next time you open the app.'
                )
              );
            }}
            className={`press-btn min-h-[44px] px-4 rounded-xl border text-xs font-bold shrink-0 cursor-pointer transition-colors ${
              appLockEnabled
                ? 'bg-[#00D084] text-[#080B0A] border-[#00D084]'
                : 'bg-[var(--surface-card)] text-[var(--text-body)] border-[var(--border-subtle)]'
            }`}
          >
            {appLockEnabled ? t('চালু', 'On') : t('বন্ধ', 'Off')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setShowPinChange((s) => !s)}
            className="min-h-[48px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-main)] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#00D084]" />
              {t('PIN পরিবর্তন করুন', 'Change PIN')}
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              {showPinChange ? t('বন্ধ', 'Close') : t('খুলুন', 'Open')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPendingPinAction('regen_recovery')}
            className="min-h-[48px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-main)] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#FFB74D]" />
              {t('নতুন Recovery Key তৈরি', 'New Recovery Key')}
            </span>
          </button>

          <button
            type="button"
            onClick={onLockNow}
            className="sm:col-span-2 min-h-[48px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[#00D084]/40 text-sm font-semibold text-[var(--accent-text)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" /> {t('এখনই অ্যাপ লক করুন', 'Lock App Now')}
          </button>
        </div>

        {/* Auto Lock Setting */}
        <div
          className={`pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] transition-opacity ${
            appLockEnabled ? '' : 'opacity-50'
          }`}
        >
          <div>
            <div className="text-sm font-medium text-[var(--text-main)]">
              {t('Auto Lock সময়সীমা', 'Auto-Lock Timeout')}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {appLockEnabled
                ? t(
                    'ব্যবহার না করলে স্বয়ংক্রিয়ভাবে লক হবে',
                    'Automatically locks after inactivity'
                  )
                : t(
                    'অ্যাপ ওপেন লক বন্ধ থাকায় অটো-লক নিষ্ক্রিয় আছে',
                    'Paused while App Open Lock is off'
                  )}
            </div>
          </div>
          <select
            value={settings.autoLockMinutes}
            disabled={!appLockEnabled}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                autoLockMinutes: Number(e.target.value) as 0 | 1 | 5 | 15,
              })
            }
            className="bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[#00D084] disabled:cursor-not-allowed"
          >
            <option value={1}>{t('১ মিনিট', '1 minute')}</option>
            <option value={5}>{t('৫ মিনিট', '5 minutes')}</option>
            <option value={15}>{t('১৫ মিনিট', '15 minutes')}</option>
            <option value={0}>{t('বন্ধ', 'Off')}</option>
          </select>
        </div>

        {newRecoveryPlain && (
          <div className="p-4 rounded-xl bg-[var(--surface-sub)] border border-[#00D084]/50">
            <div className="text-xs text-[var(--text-body)]">
              {t(
                'আপনার নতুন Recovery Key (নোট করে রাখুন):',
                'Your new Recovery Key (save this safely):'
              )}
            </div>
            <div className="font-mono-num text-lg font-bold text-[var(--accent-text)] mt-1 select-all">
              {newRecoveryPlain}
            </div>
          </div>
        )}

        {showPinChange && (
          <form
            onSubmit={handleChangePinSubmit}
            className="p-4 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] space-y-3"
          >
            <h3 className="text-sm font-bold text-[var(--text-main)]">
              {t('PIN পরিবর্তন ফর্ম', 'Change PIN Form')}
            </h3>
            {pinError && (
              <div className="p-2.5 rounded-xl bg-[#FF5252]/10 border border-[#FF5252]/40 text-xs text-[#FF5252]">
                {pinError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder={t('বর্তমান PIN', 'Current PIN')}
                value={oldPin}
                onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ''))}
                className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder={t('নতুন ৪ ডিজিটের PIN', 'New 4-digit PIN')}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                placeholder={t('নিশ্চিত করুন (৪ ডিজিট)', 'Confirm (4 digits)')}
                value={confirmNewPin}
                onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, ''))}
                className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-[#080B0A] text-sm font-bold cursor-pointer"
            >
              {t('PIN আপডেট করুন', 'Update PIN')}
            </button>
          </form>
        )}
      </div>

      <PinConfirmModal
        open={pendingPinAction !== null}
        title={
          pendingPinAction === 'disable_app_lock'
            ? t('অ্যাপ ওপেন লক বন্ধ করবেন?', 'Disable App Open Lock?')
            : t('নিরাপত্তা নিশ্চিতকরণ', 'Security Confirmation')
        }
        description={
          pendingPinAction === 'disable_app_lock'
            ? t(
                'অ্যাপ ওপেন লক বন্ধ করতে আপনার বর্তমান PIN দিন।',
                'Enter your current PIN to turn off App Open Lock.'
              )
            : t(
                'এই গুরুত্বপূর্ণ পরিবর্তনের জন্য আপনার বর্তমান PIN দিন।',
                'Enter your current PIN to confirm this change.'
              )
        }
        settings={settings}
        onCancel={() => setPendingPinAction(null)}
        onVerified={handlePinVerifiedAction}
      />

      <div className="text-center text-[11px] text-[var(--text-muted)] pt-2">
        {t('হিসাব বন্ধু', 'HisabBondhu')} ·{' '}
        <span className="font-mono-num">v{getEffectiveAppVersion()}</span>
      </div>
    </div>
  );
};
