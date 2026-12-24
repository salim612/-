import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Copy,
  Crown,
  Download,
  KeyRound,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  adminApproveSubscriptionRequest,
  adminDeleteActivationCode,
  adminFetchActivationCodes,
  adminFetchAllUsers,
  adminFetchSubscriptionRequests,
  adminGenerateActivationCode,
  adminRejectSubscriptionRequest,
  adminSaveAppConfig,
  adminUpdateUserAccess,
} from '../firebase/cloudService';
import {
  ActivationCodeDoc,
  ADMIN_OWNER_EMAIL,
  CloudUserProfile,
  GlobalAppConfig,
  SubscriptionRequestDoc,
} from '../types/cloud';
import {
  ANDROID_APK_WORKFLOW_YAML,
  generateAndroidProjectZip,
  getDefaultAndroidAppUrl,
} from '../utils/androidProjectExporter';
import {
  CURRENT_APP_VERSION,
  isUpdateAvailable,
  SEMVER_PATTERN,
} from '../utils/appVersion';
import { formatDigits } from '../utils/formatters';
import { useLanguage } from '../utils/i18n';
import { isSafeExternalUrl } from '../utils/imageUpload';

interface AdminPanelViewProps {
  adminUid: string;
  appConfig: GlobalAppConfig;
  onBack?: () => void;
  onConfigSaved: (newConfig: GlobalAppConfig) => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
}

type AdminTab = 'requests' | 'codes' | 'users' | 'ads' | 'updates';

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  adminUid,
  appConfig,
  onBack,
  onConfigSaved,
  onNotify,
}) => {
  const { t } = useLanguage();
  const [tab, setTab] = useState<AdminTab>('requests');
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<CloudUserProfile[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequestDoc[]>([]);
  const [codes, setCodes] = useState<ActivationCodeDoc[]>([]);

  const [codeNote, setCodeNote] = useState('');
  const [cfg, setCfg] = useState<GlobalAppConfig>(appConfig);
  const [savingCfg, setSavingCfg] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [androidExportMode, setAndroidExportMode] = useState<'offline-bundle' | 'remote-url'>(
    'offline-bundle'
  );
  const [androidAppUrl, setAndroidAppUrl] = useState(() => getDefaultAndroidAppUrl());
  const [adMobAppId, setAdMobAppId] = useState('');
  const [githubRepoInput, setGithubRepoInput] = useState('');

  const handleApplyGithubRepoOta = () => {
    const raw = githubRepoInput
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = raw.split('/').filter(Boolean);
    if (parts.length < 2) {
      onNotify(
        'warning',
        t(
          'সঠিক GitHub Repo লিখুন (যেমন: username/HisabBondhu)।',
          'Enter a valid GitHub repo (e.g. username/HisabBondhu).'
        )
      );
      return;
    }
    const repoPath = `${parts[0]}/${parts[1]}`;
    const otaUrl = `https://github.com/${repoPath}/releases/latest/download/HisabBondhu-OTA.zip`;
    setCfg((prev) => ({
      ...prev,
      latestAppVersion: CURRENT_APP_VERSION,
      updateDownloadUrl: otaUrl,
    }));
    onNotify(
      'success',
      t(
        `v${CURRENT_APP_VERSION} এবং OTA ডাউনলোড লিংক বসেছে! এবার "আপডেট প্রকাশ করুন" চাপুন।`,
        `Filled v${CURRENT_APP_VERSION} and OTA download URL! Now click Publish Update.`
      )
    );
  };

  useEffect(() => {
    setCfg(appConfig);
  }, [appConfig]);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [u, r, c] = await Promise.all([
        adminFetchAllUsers(),
        adminFetchSubscriptionRequests(),
        adminFetchActivationCodes(),
      ]);
      setUsers(u);
      setRequests(r);
      setCodes(c);
    } catch {
      onNotify(
        'error',
        t('অ্যাডমিন ডাটা লোড করতে সমস্যা হয়েছে।', 'Failed to load admin data.')
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify, t]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const lifetimeCount = users.filter((u) => u.subscriptionStatus === 'lifetime').length;

  const handleDownloadAndroidZip = async () => {
    const trimmedUrl = androidAppUrl.trim();
    if (
      androidExportMode === 'remote-url' &&
      !trimmedUrl.startsWith('https://') &&
      !trimmedUrl.startsWith('http://')
    ) {
      onNotify(
        'error',
        t(
          'সঠিক অ্যাপ URL দিন (https:// দিয়ে শুরু হতে হবে)।',
          'Enter a valid app URL starting with https://.'
        )
      );
      return;
    }
    setDownloadingZip(true);
    try {
      const trimmedAdMobAppId = adMobAppId.trim();
      if (trimmedAdMobAppId && !/^ca-app-pub-[0-9]+~[0-9]+$/.test(trimmedAdMobAppId)) {
        onNotify(
          'error',
          t(
            'সঠিক AdMob App ID দিন (যেমন: ca-app-pub-123456~789012) অথবা ফাঁকা রাখুন।',
            'Enter a valid AdMob App ID (e.g. ca-app-pub-123456~789012) or leave blank.'
          )
        );
        setDownloadingZip(false);
        return;
      }
      const blob = await generateAndroidProjectZip({
        mode: androidExportMode,
        appUrl: trimmedUrl,
        adMobAppId: trimmedAdMobAppId,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'HisabBondhu-v2-Android-Source.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      onNotify(
        'success',
        androidExportMode === 'offline-bundle'
          ? t(
              'অফলাইন বিল্ট-ইন অ্যাপসহ Android Source ZIP ডাউনলোড শুরু হয়েছে।',
              'Android Source ZIP (Offline Bundle) download started.'
            )
          : t(
              'কাস্টম URL সহ Android Source ZIP ডাউনলোড শুরু হয়েছে।',
              'Android Source ZIP (Remote URL) download started.'
            )
      );
    } catch {
      onNotify(
        'error',
        t('Android ZIP তৈরি করতে সমস্যা হয়েছে।', 'Failed to generate Android ZIP.')
      );
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminGenerateActivationCode(adminUid, codeNote);
      setCodeNote('');
      await loadAdminData();
      onNotify(
        'success',
        t('নতুন লাইফটাইম Activation Key তৈরি হয়েছে।', 'New lifetime Activation Key generated.')
      );
    } catch {
      onNotify('error', t('কোড তৈরি করা যায়নি।', 'Failed to generate code.'));
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify('success', t(`কোড কপি হয়েছে: ${code}`, `Code copied: ${code}`));
    } catch {
      onNotify('warning', t(`কোড: ${code}`, `Code: ${code}`));
    }
  };

  const handleApproveRequest = async (req: SubscriptionRequestDoc) => {
    try {
      await adminApproveSubscriptionRequest(req.id, req.uid);
      await loadAdminData();
      onNotify(
        'success',
        t(
          `${req.displayName}-কে লাইফটাইম সাবস্ক্রিপশন দেওয়া হয়েছে।`,
          `Lifetime subscription granted to ${req.displayName}.`
        )
      );
    } catch {
      onNotify('error', t('অনুমোদন করা যায়নি।', 'Failed to approve request.'));
    }
  };

  const handleRejectRequest = async (req: SubscriptionRequestDoc) => {
    try {
      await adminRejectSubscriptionRequest(
        req.id,
        t('পেমেন্ট তথ্য যাচাইয়ে মেলেনি', 'Payment info could not be verified')
      );
      await loadAdminData();
      onNotify('warning', t('রিকোয়েস্ট বাতিল করা হয়েছে।', 'Request rejected.'));
    } catch {
      onNotify('error', t('বাতিল করা যায়নি।', 'Failed to reject request.'));
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanVersion = cfg.latestAppVersion.trim();
    if (!SEMVER_PATTERN.test(cleanVersion)) {
      onNotify(
        'error',
        t(
          'সঠিক ভার্সন নম্বর লিখুন (যেমন: 2.1.0)।',
          'Enter a valid version number in X.Y.Z format (e.g. 2.1.0).'
        )
      );
      return;
    }

    const cleanDownloadUrl = cfg.updateDownloadUrl.trim();
    if (cleanDownloadUrl && !isSafeExternalUrl(cleanDownloadUrl)) {
      onNotify(
        'error',
        t(
          'সঠিক ডাউনলোড লিংক দিন (https:// বা http:// দিয়ে শুরু হতে হবে)।',
          'Enter a valid download URL starting with https:// or http://.'
        )
      );
      return;
    }

    if (
      cleanDownloadUrl &&
      /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+\/(actions|blob|tree|commit|releases\/tag)\b/i.test(
        cleanDownloadUrl
      )
    ) {
      onNotify(
        'error',
        t(
          'এটি সরাসরি .zip ডাউনলোড লিংক নয় (GitHub পেজের লিংক)। উপরের বক্সে username/repo লিখে "v' +
            CURRENT_APP_VERSION +
            ' ও লিংক বসাও" চাপুন।',
          'This is a GitHub webpage URL, not a direct .zip download link. Use the Quick GitHub OTA Link Builder above.'
        )
      );
      return;
    }

    const nextCfg: GlobalAppConfig = {
      ...cfg,
      latestAppVersion: cleanVersion.slice(0, 24),
      updateDownloadUrl: cleanDownloadUrl.slice(0, 500),
      updateReleaseNotes: cfg.updateReleaseNotes.trim().slice(0, 500),
    };

    setSavingCfg(true);
    try {
      await adminSaveAppConfig(nextCfg);
      setCfg(nextCfg);
      onConfigSaved(nextCfg);
      onNotify(
        'success',
        tab === 'updates'
          ? t(
              'নতুন অ্যাপ আপডেট তথ্য প্রকাশিত হয়েছে!',
              'App update settings published successfully!'
            )
          : t(
              'বিজ্ঞাপন ও সাবস্ক্রিপশন সেটিংস সংরক্ষিত হয়েছে।',
              'Ads and subscription settings saved.'
            )
      );
    } catch {
      onNotify('error', t('সেটিংস সংরক্ষণ ব্যর্থ হয়েছে।', 'Failed to save settings.'));
    } finally {
      setSavingCfg(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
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
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-[#00D084] shrink-0" />
              <h1 className="text-2xl font-bold text-[var(--text-main)] truncate">
                {t('অ্যাডমিন কন্ট্রোল প্যানেল', 'Admin Control Panel')}
              </h1>
            </div>
            <p className="text-xs text-[var(--accent-text)] mt-0.5 truncate">
              {t(
                'আপনার নিজের অ্যাকাউন্ট আজীবন ফ্রি ও বিজ্ঞাপনমুক্ত',
                'Your owner account is lifetime free and ad-free'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadAdminData}
          disabled={loading}
          className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 text-[#00D084] ${loading ? 'animate-spin' : ''}`} />
          {t('রিফ্রেশ', 'Refresh')}
        </button>
      </div>

      {/* Admin KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4">
          <div className="text-xs text-[var(--text-body)]">{t('মোট ইউজার', 'Total Users')}</div>
          <div className="text-xl font-bold text-[var(--text-main)] tabular-nums mt-1">
            {t(`${formatDigits(users.length)} জন`, `${formatDigits(users.length)}`)}
          </div>
        </div>
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4">
          <div className="text-xs text-[var(--text-body)]">
            {t('লাইফটাইম গ্রাহক', 'Lifetime Users')}
          </div>
          <div className="text-xl font-bold text-[var(--accent-text)] tabular-nums mt-1">
            {t(`${formatDigits(lifetimeCount)} জন`, `${formatDigits(lifetimeCount)}`)}
          </div>
        </div>
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4">
          <div className="text-xs text-[var(--text-body)]">
            {t('অপেক্ষমাণ পেমেন্ট', 'Pending Payments')}
          </div>
          <div className="text-xl font-bold text-[#FFB74D] tabular-nums mt-1">
            {t(`${formatDigits(pendingRequests.length)}টি`, `${formatDigits(pendingRequests.length)}`)}
          </div>
        </div>
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4">
          <div className="text-xs text-[var(--text-body)]">{t('বিজ্ঞাপন অবস্থা', 'Ad Status')}</div>
          <div
            className={`text-xl font-bold mt-1 ${
              cfg.adsEnabled ? 'text-[#42A5F5]' : 'text-[var(--text-muted)]'
            }`}
          >
            {cfg.adsEnabled ? t('চালু', 'Active') : t('বন্ধ', 'Off')}
          </div>
        </div>
      </div>

      {/* Admin-Only Android APK Source Export */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-[var(--text-main)]">
              {t(
                `হিসাব বন্ধু Android APK প্রজেক্ট এক্সপোর্ট v${CURRENT_APP_VERSION} (শুধুমাত্র অ্যাডমিন)`,
                `HisabBondhu Android APK Project Export v${CURRENT_APP_VERSION} (Admin Only)`
              )}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5">
              Package ID:{' '}
              <span className="font-mono-num text-[var(--accent-text)]">com.hisabbondhu</span> ·{' '}
              {t(
                'নতুন লোগো, ফাইল আপলোড, PNG রসিদ ও PDF প্রিন্টসহ',
                'New logo, file upload, PNG receipt export & PDF print'
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadAndroidZip}
              disabled={downloadingZip}
              className="min-h-[42px] px-4 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-[#080B0A] text-xs font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              {downloadingZip
                ? t('ZIP তৈরি হচ্ছে...', 'Generating ZIP...')
                : t('Android Source Code ZIP ডাউনলোড', 'Download Android Source ZIP')}
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(ANDROID_APK_WORKFLOW_YAML);
                  onNotify(
                    'success',
                    t(
                      'Workflow YAML কপি হয়েছে! GitHub-এ .github/workflows/android-apk.yml ফাইলে পেস্ট করুন।',
                      'Workflow YAML copied! Paste into .github/workflows/android-apk.yml on GitHub.'
                    )
                  );
                } catch {
                  onNotify('warning', t('কপি করা যায়নি।', 'Could not copy to clipboard.'));
                }
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5 text-[#00D084]" />
              {t('মোবাইল Workflow কোড কপি', 'Copy Mobile Workflow YAML')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setAndroidExportMode('offline-bundle')}
            className={`px-3 py-2 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
              androidExportMode === 'offline-bundle'
                ? 'bg-[#00D084]/15 border-[#00D084] text-[var(--text-main)] font-semibold'
                : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-body)]'
            }`}
          >
            {t('অফলাইন বিল্ট-ইন APK (সুপারিশকৃত)', 'Offline Built-in APK (Recommended)')}
            <span className="block text-[10px] text-[var(--text-muted)] font-normal mt-0.5">
              {t(
                'সার্ভার ছাড়াই অ্যাপের ভেতরে সব কোড থাকবে',
                'All app code bundled directly inside the APK'
              )}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setAndroidExportMode('remote-url')}
            className={`px-3 py-2 rounded-xl border text-left text-xs cursor-pointer transition-colors ${
              androidExportMode === 'remote-url'
                ? 'bg-[#00D084]/15 border-[#00D084] text-[var(--text-main)] font-semibold'
                : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-body)]'
            }`}
          >
            {t('কাস্টম লাইভ ডোমেইন URL', 'Custom Live Domain URL')}
            <span className="block text-[10px] text-[var(--text-muted)] font-normal mt-0.5">
              {t('নিজস্ব ওয়েব হোস্টিং থাকলে URL দিন', 'Use your own hosted web URL')}
            </span>
          </button>
        </div>

        {androidExportMode === 'remote-url' ? (
          <div>
            <label className="block text-[11px] text-[var(--text-body)] mb-1">
              {t(
                'আপনার পাবলিক ওয়েবসাইট URL (যেমন: https://mybakikhata.web.app)',
                'Your public website URL (e.g. https://mybakikhata.web.app)'
              )}
            </label>
            <input
              type="url"
              value={androidAppUrl}
              onChange={(e) => setAndroidAppUrl(e.target.value)}
              placeholder="https://your-public-domain.web.app"
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-xs font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
            />
          </div>
        ) : (
          <p className="text-[11px] text-[var(--text-muted)] bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 leading-relaxed">
            {t(
              `এই মোডে সম্পূর্ণ অ্যাপটি সরাসরি APK-এর ভেতরে থাকবে (v${CURRENT_APP_VERSION} ক্লিন বিল্ড)। GitHub-এ নতুন খালি Public রিপোজিটরি খুলে ZIP ফাইলটি আপলোড করলে GitHub Actions স্বয়ংক্রিয়ভাবে আনজিপ করে নতুন হিসাব বন্ধু APK ও OTA.zip তৈরি করবে।`,
              `Bundles the complete web app directly inside the APK (v${CURRENT_APP_VERSION} clean build). Upload the ZIP to a fresh public GitHub repository and GitHub Actions will auto-extract and build the APK and OTA.zip.`
            )}
          </p>
        )}

        <div>
          <label className="block text-[11px] text-[var(--text-body)] mb-1">
            {t(
              'Google AdMob App ID (ঐচ্ছিক — ফাঁকা রাখলে নিরাপদ Pure WebView APK তৈরি হবে)',
              'Google AdMob App ID (Optional — leave blank for a pure, crash-free WebView APK)'
            )}
          </label>
          <input
            type="text"
            value={adMobAppId}
            onChange={(e) => setAdMobAppId(e.target.value)}
            placeholder="ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy"
            className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-xs font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
          />
          <p className="text-[10px] text-[var(--text-muted)] mt-1">
            {t('অ্যাপের ভেতরের বিজ্ঞাপন ও মূল্য নিচের ', 'Manage in-app ads and pricing from the ')}
            <strong>{t('বিজ্ঞাপন ও মূল্য', 'Ads & Pricing')}</strong>
            {t(' ট্যাব থেকেই যেকোনো সময় বদলাতে পারবেন।', ' tab below.')}
          </p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 p-1 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
        {(
          [
            {
              id: 'requests',
              label: t(
                `রিকোয়েস্ট (${formatDigits(pendingRequests.length)})`,
                `Requests (${formatDigits(pendingRequests.length)})`
              ),
              icon: Crown,
            },
            { id: 'codes', label: 'Activation Key', icon: KeyRound },
            { id: 'users', label: t('ইউজার তালিকা', 'Users'), icon: Users },
            { id: 'ads', label: t('বিজ্ঞাপন ও মূল্য', 'Ads & Pricing'), icon: Megaphone },
            { id: 'updates', label: t('অ্যাপ আপডেট', 'App Updates'), icon: Sparkles },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--surface-sub)] text-[var(--accent-text)] border border-[var(--paid-border)]'
                  : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Payment Requests */}
      {tab === 'requests' && (
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--text-main)]">
            {t('লাইফটাইম পেমেন্ট রিকোয়েস্ট', 'Lifetime Payment Requests')}
          </h2>
          {requests.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-6 text-center">
              {t('এখনো কোনো পেমেন্ট রিকোয়েস্ট আসেনি।', 'No payment requests yet.')}
            </p>
          ) : (
            <div className="space-y-3">
              {requests.map((req) => (
                <div
                  key={req.id}
                  className="p-4 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-[var(--text-main)]">
                      {req.displayName}{' '}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        ({req.email})
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-body)]">
                      {t('মাধ্যম:', 'Method:')}{' '}
                      <span className="text-[var(--text-main)]">{req.paymentMethod}</span> ·{' '}
                      {t('নম্বর:', 'Phone:')}{' '}
                      <span className="font-mono-num text-[var(--text-main)]">{req.senderPhone}</span> · TrxID:{' '}
                      <span className="font-mono-num text-[var(--accent-text)]">{req.trxId}</span>
                    </div>
                  </div>

                  {req.status === 'pending' ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApproveRequest(req)}
                        className="h-10 px-3.5 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" /> {t('অনুমোদন', 'Approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectRequest(req)}
                        className="h-10 px-3.5 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-[var(--due-text)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" /> {t('বাতিল', 'Reject')}
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`text-xs font-bold ${
                        req.status === 'approved' ? 'text-[var(--paid-text)]' : 'text-[var(--due-text)]'
                      }`}
                    >
                      {req.status === 'approved'
                        ? t('অনুমোদিত', 'Approved')
                        : t('বাতিলকৃত', 'Rejected')}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Activation Keys */}
      {tab === 'codes' && (
        <div className="space-y-4">
          <form
            onSubmit={handleGenerateCode}
            className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={codeNote}
              onChange={(e) => setCodeNote(e.target.value)}
              placeholder={t(
                'ক্রেতার নাম বা নোট (ঐচ্ছিক, যেমন: করিম স্টোর)',
                'Buyer name or note (optional, e.g. Karim Store)'
              )}
              className="flex-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
            <button
              type="submit"
              className="h-11 px-5 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> {t('নতুন লাইফটাইম কোড তৈরি', 'Generate Lifetime Key')}
            </button>
          </form>

          <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-2.5">
            {codes.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] text-center py-6">
                {t('এখনো কোনো Activation Key তৈরি করা হয়নি।', 'No Activation Keys generated yet.')}
              </p>
            ) : (
              codes.map((c) => (
                <div
                  key={c.code}
                  className="p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-mono-num text-sm font-bold text-[var(--accent-text)]">
                      {c.code}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {c.note ? `${c.note} · ` : ''}
                      {c.used
                        ? t(`ব্যবহৃত (${c.usedByEmail})`, `Used (${c.usedByEmail})`)
                        : t('অব্যবহৃত (শেয়ারযোগ্য)', 'Unused (Shareable)')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!c.used && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(c.code)}
                          className="h-9 px-3 rounded-lg bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5 text-[var(--paid-text)]" /> {t('কপি', 'Copy')}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminDeleteActivationCode(c.code);
                            await loadAdminData();
                            onNotify('warning', t('কোড মুছে ফেলা হয়েছে।', 'Code deleted.'));
                          }}
                          aria-label={t('মুছুন', 'Delete')}
                          className="h-9 w-9 rounded-lg bg-[var(--due-soft)] border border-[var(--due-border)] text-[var(--due-text)] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Users Management */}
      {tab === 'users' && (
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--text-main)]">
            {t('নিবন্ধিত ব্যবহারকারী', 'Registered Users')}
          </h2>
          {users.map((u) => {
            const isOwner = u.email.toLowerCase() === ADMIN_OWNER_EMAIL.toLowerCase();
            return (
              <div
                key={u.uid}
                className="p-4 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-bold text-[var(--text-main)]">
                    {u.displayName} {isOwner && <span className="text-[var(--paid-text)]">(Owner)</span>}
                  </div>
                  <div className="text-xs text-[var(--text-body)]">{u.email}</div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    {t('দোকান:', 'Shop:')} {u.shopName} · {t('প্ল্যান:', 'Plan:')}{' '}
                    <span
                      className={
                        u.subscriptionStatus === 'lifetime'
                          ? 'text-[var(--paid-text)] font-semibold'
                          : 'text-[var(--warn-text)]'
                      }
                    >
                      {u.subscriptionStatus === 'lifetime'
                        ? t('লাইফটাইম', 'Lifetime')
                        : t('ফ্রি', 'Free')}
                    </span>{' '}
                    · {t('অবস্থা:', 'Status:')}{' '}
                    <span
                      className={
                        u.accountStatus === 'active' ? 'text-[var(--paid-text)]' : 'text-[var(--due-text)]'
                      }
                    >
                      {u.accountStatus === 'active' ? t('সক্রিয়', 'Active') : t('ব্লকড', 'Blocked')}
                    </span>
                  </div>
                </div>

                {!isOwner && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const next =
                          u.subscriptionStatus === 'lifetime' ? 'free' : 'lifetime';
                        await adminUpdateUserAccess(u.uid, { subscriptionStatus: next });
                        await loadAdminData();
                        onNotify(
                          'success',
                          next === 'lifetime'
                            ? t(
                                'লাইফটাইম সাবস্ক্রিপশন চালু করা হয়েছে।',
                                'Lifetime subscription activated.'
                              )
                            : t('ফ্রি প্ল্যানে ফিরিয়ে আনা হয়েছে।', 'Reverted to Free plan.')
                        );
                      }}
                      className="h-9 px-3 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--paid-border)] text-xs font-semibold text-[var(--paid-text)] cursor-pointer"
                    >
                      {u.subscriptionStatus === 'lifetime'
                        ? t('ফ্রি করুন', 'Make Free')
                        : t('লাইফটাইম দিন', 'Grant Lifetime')}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const next = u.accountStatus === 'active' ? 'blocked' : 'active';
                        await adminUpdateUserAccess(u.uid, { accountStatus: next });
                        await loadAdminData();
                        onNotify(
                          'warning',
                          next === 'blocked'
                            ? t('ইউজার ব্লক করা হয়েছে।', 'User blocked.')
                            : t('ইউজার আনব্লক হয়েছে।', 'User unblocked.')
                        );
                      }}
                      className="h-9 px-3 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--due-border)] text-xs font-semibold text-[var(--due-text)] flex items-center gap-1 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      {u.accountStatus === 'active' ? t('ব্লক', 'Block') : t('আনব্লক', 'Unblock')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 4: Ads & Monetization Settings */}
      {tab === 'ads' && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4"
        >
          <h2 className="text-base font-bold text-[var(--text-main)]">
            {t('বিজ্ঞাপন ও সাবস্ক্রিপশন নিয়ন্ত্রণ', 'Ads & Subscription Controls')}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-[var(--text-main)]">
                  {t('ফ্রি ইউজারদের বিজ্ঞাপন (Ads)', 'Ads for Free Users')}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {t('চালু থাকলে ফ্রি ইউজার Ads দেখবে', 'Shows ads to free users when enabled')}
                </div>
              </div>
              <input
                type="checkbox"
                checked={cfg.adsEnabled}
                onChange={(e) => setCfg({ ...cfg, adsEnabled: e.target.checked })}
                className="w-5 h-5 accent-[var(--paid-bg)]"
              />
            </label>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-[var(--text-main)]">
                  {t('সাবস্ক্রিপশন বাধ্যতামূলক', 'Require Subscription')}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {t(
                    'চালু করলে লাইফটাইম ছাড়া ঢোকা যাবে না',
                    'Blocks app access without lifetime plan'
                  )}
                </div>
              </div>
              <input
                type="checkbox"
                checked={cfg.requireSubscriptionForUse}
                onChange={(e) =>
                  setCfg({ ...cfg, requireSubscriptionForUse: e.target.checked })
                }
                className="w-5 h-5 accent-[var(--paid-bg)]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('লাইফটাইম মূল্য লেখা', 'Lifetime Price Text')}
              </label>
              <input
                type="text"
                value={cfg.lifetimePriceText}
                onChange={(e) => setCfg({ ...cfg, lifetimePriceText: e.target.value })}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('বিজ্ঞাপন বাটন লেখা', 'Ad CTA Button Text')}
              </label>
              <input
                type="text"
                value={cfg.adCtaText}
                onChange={(e) => setCfg({ ...cfg, adCtaText: e.target.value })}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t('পেমেন্ট নির্দেশনা (bKash / Nagad নম্বর)', 'Payment Instructions (bKash / Nagad)')}
            </label>
            <textarea
              rows={2}
              value={cfg.paymentInstructions}
              onChange={(e) => setCfg({ ...cfg, paymentInstructions: e.target.value })}
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t('স্পনসর বিজ্ঞাপন শিরোনাম', 'Sponsored Ad Title')}
            </label>
            <input
              type="text"
              value={cfg.adTitle}
              onChange={(e) => setCfg({ ...cfg, adTitle: e.target.value })}
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t('স্পনসর বিজ্ঞাপন বিবরণ', 'Sponsored Ad Description')}
            </label>
            <textarea
              rows={2}
              value={cfg.adDescription}
              onChange={(e) => setCfg({ ...cfg, adDescription: e.target.value })}
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t('বিজ্ঞাপন লিংক URL (ঐচ্ছিক, https://...)', 'Ad Target URL (Optional, https://...)')}
            </label>
            <input
              type="url"
              value={cfg.adTargetUrl}
              onChange={(e) => setCfg({ ...cfg, adTargetUrl: e.target.value })}
              placeholder="https://example.com"
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                Android AdMob Banner Unit ID
              </label>
              <input
                type="text"
                value={cfg.adMobBannerId}
                onChange={(e) => setCfg({ ...cfg, adMobBannerId: e.target.value })}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-xs font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                Android AdMob Interstitial Unit ID
              </label>
              <input
                type="text"
                value={cfg.adMobInterstitialId}
                onChange={(e) => setCfg({ ...cfg, adMobInterstitialId: e.target.value })}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-xs font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingCfg}
            className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm cursor-pointer"
          >
            {savingCfg
              ? t('সংরক্ষণ হচ্ছে...', 'Saving...')
              : t('সেটিংস সংরক্ষণ করুন', 'Save Settings')}
          </button>
        </form>
      )}

      {/* Tab 5: App Update Control */}
      {tab === 'updates' && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--paid-text)]" />
                {t('অ্যাপ আপডেট ও ভার্সন কন্ট্রোল', 'App Update & Version Control')}
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {t(
                  'এখান থেকে নতুন ভার্সন প্রকাশ করলে পুরনো অ্যাপের সব ইউজার ঢোকার সাথে সাথে সরাসরি ভেতর থেকে আপডেট করতে পারবেন।',
                  'Publish a new version here so existing users can update directly inside the app.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-[var(--text-body)] font-mono-num">
                {t('বর্তমান বিল্ড:', 'Current Build:')} v{CURRENT_APP_VERSION}
              </span>
              {isUpdateAvailable(cfg.latestAppVersion) && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--paid-soft)] border border-[var(--paid-border)] text-[var(--accent-text)] font-semibold">
                  {t('আপডেট চালু', 'Update Active')}
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] space-y-2">
            <label className="block text-xs font-semibold text-[var(--text-main)]">
              {t(
                'দ্রুত GitHub OTA লিংক তৈরি করুন (ঐচ্ছিক — এক ক্লিকে লিংক ও ভার্সন বসবে)',
                'Quick GitHub OTA Link Builder (Optional — auto-fills link & version)'
              )}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={githubRepoInput}
                onChange={(e) => setGithubRepoInput(e.target.value)}
                placeholder="username/HisabBondhu অথবা https://github.com/username/HisabBondhu"
                className="flex-1 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-xs font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
              />
              <button
                type="button"
                onClick={handleApplyGithubRepoOta}
                className="min-h-[38px] px-4 rounded-xl bg-[#00D084]/15 hover:bg-[#00D084]/25 border border-[#00D084]/40 text-xs font-bold text-[var(--accent-text)] whitespace-nowrap cursor-pointer"
              >
                {t(`v${CURRENT_APP_VERSION} ও লিংক বসাও`, `Fill v${CURRENT_APP_VERSION} & URL`)}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs text-[var(--text-body)]">
                  {t(`সর্বশেষ অ্যাপ ভার্সন (যেমন: ${CURRENT_APP_VERSION})`, `Latest App Version (e.g. ${CURRENT_APP_VERSION})`)}
                </label>
                {cfg.latestAppVersion.trim() !== CURRENT_APP_VERSION && (
                  <button
                    type="button"
                    onClick={() => setCfg({ ...cfg, latestAppVersion: CURRENT_APP_VERSION })}
                    className="text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    {t(`v${CURRENT_APP_VERSION} বসাও`, `Use v${CURRENT_APP_VERSION}`)}
                  </button>
                )}
              </div>
              <input
                type="text"
                value={cfg.latestAppVersion}
                onChange={(e) => setCfg({ ...cfg, latestAppVersion: e.target.value })}
                placeholder={CURRENT_APP_VERSION}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
              />
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] cursor-pointer">
              <div className="pr-3">
                <div className="text-sm font-semibold text-[var(--text-main)]">
                  {t('বাধ্যতামূলক আপডেট (Force Update)', 'Force Update')}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {t(
                    'চালু থাকলে আপডেট ছাড়া ইউজার ভেতরে ঢুকতে পারবেন না',
                    'Requires users to update before using the app'
                  )}
                </div>
              </div>
              <input
                type="checkbox"
                checked={cfg.forceUpdate}
                onChange={(e) => setCfg({ ...cfg, forceUpdate: e.target.checked })}
                className="w-5 h-5 accent-[var(--paid-bg)] shrink-0"
              />
            </label>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t(
                'সরাসরি আপডেট লিংক (.zip দিলে বাড়তি অ্যাপ ছাড়াই সরাসরি ভেতর থেকে আপডেট হবে)',
                'Direct Update URL (.zip updates directly inside app without installing another app)'
              )}
            </label>
            <input
              type="url"
              value={cfg.updateDownloadUrl}
              onChange={(e) => setCfg({ ...cfg, updateDownloadUrl: e.target.value })}
              placeholder="https://github.com/your-username/HisabBondhu/releases/latest/download/HisabBondhu-OTA.zip"
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm font-mono-num text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t('নতুন ফিচার / আপডেট বিবরণ (Release Notes)', 'What is New (Release Notes)')}
            </label>
            <textarea
              rows={3}
              value={cfg.updateReleaseNotes}
              onChange={(e) => setCfg({ ...cfg, updateReleaseNotes: e.target.value })}
              placeholder={t(
                'যেমন: ক্যালকুলেটর ও হোম স্ক্রিন আরও সুন্দর ও দ্রুত করা হয়েছে।',
                'e.g. Calculator layout, home screen chart, and transaction form improved.'
              )}
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
            />
          </div>

          <button
            type="submit"
            disabled={savingCfg}
            className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm cursor-pointer"
          >
            {savingCfg
              ? t('প্রকাশ হচ্ছে...', 'Publishing...')
              : t('আপডেট প্রকাশ করুন', 'Publish Update')}
          </button>

          <div className="p-4 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs text-[var(--text-body)] space-y-1.5 leading-relaxed">
            <div className="font-bold text-[var(--text-main)]">
              {t(
                'অ্যাপ নতুন করে ইনস্টল না করে সরাসরি ভেতর থেকে আপডেট পাঠানোর নিয়ম:',
                'How to deliver direct in-app updates without reinstalling the APK:'
              )}
            </div>
            <div>
              {t(
                '১. Google AI Studio-এর GitHub বাটন দিয়ে আপনার Public GitHub রিপোজিটরিতে কোড পুশ করুন (অথবা নতুন Android ZIP আপলোড করুন)। GitHub Actions নিজে থেকেই Releases পাতায় HisabBondhu-OTA.zip বানিয়ে দেবে।',
                '1. Push this project to your Public GitHub repo via AI Studio GitHub button. GitHub Actions automatically publishes HisabBondhu-OTA.zip under Releases.'
              )}
            </div>
            <div>
              {t(
                `২. ওপরে GitHub Repo বক্সে আপনার username/repo লিখে "v${CURRENT_APP_VERSION} ও লিংক বসাও" চাপুন, তারপর "আপডেট প্রকাশ করুন" চাপুন।`,
                `2. Enter username/repo above, tap "Fill v${CURRENT_APP_VERSION} & URL", then click Publish Update.`
              )}
            </div>
            <div>
              {t(
                '৩. ব্যস! পুরনো APK অ্যাপের ভেতরে ঢুকলেই আপডেট পপ-আপ আসবে এবং "এখনই সরাসরি আপডেট করুন" চাপলে কোনো APK ইনস্টল ছাড়াই ভেতর থেকে নতুন ভার্সন চালু হয়ে যাবে।',
                '3. Existing APK installs will immediately show the update popup on launch and update cleanly inside the app without reinstalling.'
              )}
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
