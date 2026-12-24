import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { registerBackHandler } from '../utils/backNavigation';
import { useLanguage } from '../utils/i18n';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { t } = useLanguage();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    return registerBackHandler(() => {
      setShowGuide(false);
      return true;
    });
  }, [showGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'min-h-[44px] px-3.5 text-xs' : 'min-h-[46px] px-4 text-sm w-full'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t('ফোনে অ্যাপ ইনস্টল করুন', 'Install App on Phone')}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--paid-border)] text-[var(--accent-text)] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
          compact ? 'min-h-[44px] px-3.5 text-xs' : 'min-h-[46px] px-4 text-sm w-full'
        }`}
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>
          {compact
            ? t('ইনস্টল', 'Install')
            : t('হোম স্ক্রিনে ইনস্টল নির্দেশনা', 'Install to Home Screen Guide')}
        </span>
      </button>

      {showGuide && (
        <div
          className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="modal-enter w-full max-w-sm bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-main)]">
                {t('ফোনে অ্যাপ হিসেবে ইনস্টল', 'Install as Phone App')}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t('বন্ধ করুন', 'Close')}
                className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-[var(--text-body)] leading-relaxed">
                {t('১. Safari ব্রাউজারের নিচের ', '1. Tap the ')}
                <strong className="text-[var(--text-main)]">Share</strong>
                {t(' বাটনে চাপ দিন।', ' button at the bottom of Safari.')}
                <br />
                {t('২. নিচে স্ক্রল করে ', '2. Scroll down and select ')}
                <strong className="text-[var(--text-main)]">Add to Home Screen</strong>
                {t(' নির্বাচন করুন।', '.')}
              </p>
            ) : (
              <p className="text-xs text-[var(--text-body)] leading-relaxed">
                {t('১. Chrome ব্রাউজারের উপরের ডানদিকে ', '1. Tap the ')}
                <strong className="text-[var(--text-main)]">{t('৩ ডট (⋮)', '3-dot (⋮) menu')}</strong>
                {t(' মেনুতে চাপ দিন।', ' at the top-right in Chrome.')}
                <br />
                {t('২. ', '2. Tap ')}
                <strong className="text-[var(--text-main)]">Install app</strong>
                {t(' অথবা ', ' or ')}
                <strong className="text-[var(--text-main)]">Add to Home screen</strong>
                {t(
                  ' চাপলেই ফোনে অ্যাপ আইকন তৈরি হবে।',
                  ' to create the app icon on your phone.'
                )}
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm cursor-pointer transition-colors"
            >
              {t('বুঝেছি', 'Got It')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { t } = useLanguage();
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="mb-4 p-3 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn-border)] flex items-center gap-2.5 text-xs text-[var(--warn-text)]">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>
        {t(
          'অফলাইন মোড চালু — আপনার হিসাব ডিভাইসে সংরক্ষিত হচ্ছে, ইন্টারনেট এলে ক্লাউডে সিঙ্ক হবে।',
          'Offline mode active — your records are saved on this device and will sync to cloud once online.'
        )}
      </span>
    </div>
  );
};
