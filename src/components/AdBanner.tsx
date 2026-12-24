import React, { useState } from 'react';
import { Crown, ExternalLink, X } from 'lucide-react';
import { GlobalAppConfig } from '../types/cloud';
import { useLanguage } from '../utils/i18n';
import { isSafeExternalUrl } from '../utils/imageUpload';

interface AdBannerProps {
  appConfig: GlobalAppConfig;
  isAdFree: boolean;
  onUpgradeClick: () => void;
}

const DISMISS_COOLDOWN_MS = 15 * 60 * 1000;
const DISMISS_KEY = 'mbk_ad_dismissed_until';

function isCurrentlyDismissed(): boolean {
  try {
    const raw = sessionStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    return Date.now() < Number(raw);
  } catch {
    return false;
  }
}

export const AdBanner: React.FC<AdBannerProps> = ({
  appConfig,
  isAdFree,
  onUpgradeClick,
}) => {
  const { t } = useLanguage();
  const [dismissed, setDismissed] = useState<boolean>(() => isCurrentlyDismissed());

  // Never show ads to Owner/Admin or Lifetime Subscribers
  if (isAdFree || !appConfig.adsEnabled || dismissed) return null;

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
    } catch {
      // Ignore storage failures
    }
    setDismissed(true);
  };

  return (
    <div className="relative bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-3.5 pr-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={t('বিজ্ঞাপন বন্ধ করুন', 'Close ad')}
        title={t('সাময়িকভাবে সরান', 'Hide temporarily')}
        className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center justify-center cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      <div className="min-w-0 flex-1">
        <div className="text-[10px] text-[var(--text-muted)] mb-0.5">
          {t('স্পনসর বিজ্ঞাপন', 'Sponsored Ad')}
        </div>
        <div className="text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
          {appConfig.adTitle || t('বিজ্ঞাপন', 'Advertisement')}
        </div>
        {appConfig.adDescription && (
          <p className="text-[11px] text-[var(--text-body)] mt-0.5 line-clamp-2">
            {appConfig.adDescription}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isSafeExternalUrl(appConfig.adTargetUrl) && (
          <a
            href={appConfig.adTargetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5"
          >
            <span>{t('বিস্তারিত', 'Details')}</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#42A5F5]" />
          </a>
        )}
        <button
          type="button"
          onClick={onUpgradeClick}
          className="min-h-[36px] px-3 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-[#080B0A] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>{appConfig.adCtaText || t('বিজ্ঞাপন বন্ধ করুন', 'Remove Ads')}</span>
        </button>
      </div>
    </div>
  );
};
