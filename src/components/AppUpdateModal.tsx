import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { GlobalAppConfig } from '../types/cloud';
import {
  getEffectiveAppVersion,
  isApkDownloadUrl,
  isOtaZipUrl,
} from '../utils/appVersion';
import { useLanguage } from '../utils/i18n';
import { isSafeExternalUrl } from '../utils/imageUpload';

interface AppUpdateModalProps {
  open: boolean;
  appConfig: GlobalAppConfig;
  isAdmin: boolean;
  onDismiss: () => void;
}

type OtaStage = 'idle' | 'downloading' | 'installing' | 'done' | 'error';

interface OtaAndroidBridge {
  installOtaUpdate?: (zipUrl: string, targetVersion: string) => void;
  getOtaVersion?: () => string;
}

declare global {
  interface Window {
    __hisabOtaCallback?: (stage: string, percent: number, message: string) => void;
  }
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  open,
  appConfig,
  isAdmin,
  onDismiss,
}) => {
  const { t } = useLanguage();
  const [otaStage, setOtaStage] = useState<OtaStage>('idle');
  const [otaPercent, setOtaPercent] = useState<number>(0);
  const [otaMessage, setOtaMessage] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    window.__hisabOtaCallback = (stage, percent, message) => {
      const normalized: OtaStage =
        stage === 'downloading' ||
        stage === 'installing' ||
        stage === 'done' ||
        stage === 'error'
          ? stage
          : 'downloading';
      setOtaStage(normalized);
      setOtaPercent(Math.max(0, Math.min(100, Number(percent) || 0)));
      setOtaMessage(message || '');
    };
    return () => {
      delete window.__hisabOtaCallback;
    };
  }, [open]);

  if (!open) return null;

  const installedVersion = getEffectiveAppVersion();
  const latestVersion = appConfig.latestAppVersion?.trim() || installedVersion;
  const safeDownloadUrl = isSafeExternalUrl(appConfig.updateDownloadUrl)
    ? appConfig.updateDownloadUrl.trim()
    : '';
  const isMandatory = Boolean(appConfig.forceUpdate) && !isAdmin;

  const bridge =
    typeof window !== 'undefined'
      ? (window as unknown as { AndroidBridge?: OtaAndroidBridge }).AndroidBridge
      : undefined;
  const isAndroidWebView = Boolean(bridge);
  const canDirectInAppOta =
    Boolean(bridge && typeof bridge.installOtaUpdate === 'function') &&
    isOtaZipUrl(safeDownloadUrl);
  const isWebSelfReload =
    !isAndroidWebView && (!safeDownloadUrl || (!isOtaZipUrl(safeDownloadUrl) && !isApkDownloadUrl(safeDownloadUrl)));
  const isBusy = otaStage === 'downloading' || otaStage === 'installing' || otaStage === 'done';

  const handleDirectOtaStart = () => {
    if (!bridge?.installOtaUpdate || !safeDownloadUrl || isBusy) return;
    setOtaStage('downloading');
    setOtaPercent(5);
    setOtaMessage(t('আপডেট শুরু হচ্ছে...', 'Starting update...'));
    bridge.installOtaUpdate(safeDownloadUrl, latestVersion);
  };

  const handleWebReloadUpdate = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update()));
      }
    } catch {
      // Ignore cache/SW errors
    }
    window.location.reload();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-update-modal-title"
      className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="modal-enter w-full max-w-md bg-[var(--surface-card)] border border-[#00D084]/40 rounded-3xl p-6 shadow-2xl space-y-4 relative">
        {!isMandatory && !isBusy && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('বন্ধ করুন', 'Close')}
            className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-start gap-3 pr-8">
          <div className="w-12 h-12 rounded-2xl bg-[#00D084]/15 border border-[#00D084]/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-6 h-6 text-[#00D084]" />
          </div>
          <div>
            <h2
              id="app-update-modal-title"
              className="text-lg font-bold text-[var(--text-main)] leading-snug"
            >
              {t('হিসাব বন্ধু-এর নতুন আপডেট এসেছে!', 'New Update Available for HisabBondhu!')}
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
              <span className="px-2 py-0.5 rounded-lg bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-[var(--text-muted)] font-mono-num">
                v{installedVersion}
              </span>
              <span className="text-[var(--text-muted)]">→</span>
              <span className="px-2 py-0.5 rounded-lg bg-[#00D084]/15 border border-[#00D084]/40 text-[var(--accent-text)] font-bold font-mono-num">
                v{latestVersion}
              </span>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] space-y-1.5">
          <div className="text-xs font-semibold text-[var(--text-main)]">
            {t('নতুন ভার্সনে যা থাকছে:', "What's New:")}
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-body)] whitespace-pre-line leading-relaxed">
            {appConfig.updateReleaseNotes?.trim() ||
              t(
                'নতুন ফিচার, উন্নত নিরাপত্তা ও আরও দ্রুত হিসাব ব্যবস্থাপনার জন্য অ্যাপটি আপডেট করুন।',
                'Update now for new features, improved security, and smoother performance.'
              )}
          </p>
        </div>

        {/* Live In-App OTA Progress */}
        {otaStage !== 'idle' && (
          <div
            className={`p-3.5 rounded-2xl border space-y-2 ${
              otaStage === 'error'
                ? 'bg-[var(--due-soft)] border-[var(--due-border)]'
                : 'bg-[var(--surface-sub)] border-[var(--paid-border)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span
                className={`flex items-center gap-1.5 ${
                  otaStage === 'error' ? 'text-[var(--due-text)]' : 'text-[var(--text-main)]'
                }`}
              >
                {otaStage === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : otaStage === 'done' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#00D084] shrink-0" />
                ) : (
                  <Loader2 className="w-4 h-4 text-[#00D084] animate-spin shrink-0" />
                )}
                <span>{otaMessage}</span>
              </span>
              {otaStage !== 'error' && (
                <span className="font-mono-num text-[var(--accent-text)]">{otaPercent}%</span>
              )}
            </div>

            {otaStage !== 'error' && (
              <div className="w-full h-2 rounded-full bg-[var(--surface-canvas)] border border-[var(--border-subtle)] overflow-hidden">
                <div
                  className="h-full bg-[var(--paid-bg)] transition-all duration-300"
                  style={{ width: `${otaPercent}%` }}
                />
              </div>
            )}
          </div>
        )}

        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#00D084]/10 border border-[#00D084]/25 text-xs text-[var(--accent-text)]">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {canDirectInAppOta
              ? t(
                  'বাড়তি কোনো অ্যাপ ছাড়াই সরাসরি ভেতর থেকে আপডেট হবে এবং আপনার সব হিসাব অটুট থাকবে।',
                  'Updates directly inside this app without installing any separate app. All your ledger data stays intact.'
                )
              : t(
                  'আপডেট করলে আপনার সংরক্ষিত কোনো হিসাব বা কাস্টমারের তথ্য মুছবে না।',
                  'Updating keeps all your saved customers and ledger records completely safe.'
                )}
          </span>
        </div>

        {isAdmin && appConfig.forceUpdate && (
          <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#00D084] shrink-0" />
            <span>
              {t(
                'অ্যাডমিন হিসেবে আপনি চাইলে পরেও আপডেট করতে পারবেন।',
                'As Admin, you can dismiss this prompt anytime.'
              )}
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          {canDirectInAppOta ? (
            <button
              type="button"
              onClick={handleDirectOtaStart}
              disabled={isBusy}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] disabled:opacity-60 text-[#080B0A] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {isBusy
                  ? t('আপডেট হচ্ছে...', 'Updating...')
                  : otaStage === 'error'
                  ? t('আবার চেষ্টা করুন', 'Retry Update')
                  : t('এখনই সরাসরি আপডেট করুন', 'Update Directly Now')}
              </span>
            </button>
          ) : isWebSelfReload ? (
            <button
              type="button"
              onClick={handleWebReloadUpdate}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-[#080B0A] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{t('এখনই আপডেট করুন', 'Update Now')}</span>
            </button>
          ) : safeDownloadUrl ? (
            <a
              href={safeDownloadUrl}
              {...(isAndroidWebView ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-[#080B0A] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>{t('এখনই আপডেট করুন', 'Update Now')}</span>
            </a>
          ) : (
            <div className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs text-[var(--text-body)] text-center">
              {t(
                'ডাউনলোড লিংক এখনো যুক্ত করা হয়নি।',
                'Download link has not been added yet.'
              )}
            </div>
          )}

          {!isMandatory && !isBusy && (
            <button
              type="button"
              onClick={onDismiss}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-main)] cursor-pointer"
            >
              {t('পরে করবো', 'Later')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
