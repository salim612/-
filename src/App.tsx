import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  BarChart3,
  Calculator,
  Crown,
  Home,
  Lock,
  Plus,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AdBanner } from './components/AdBanner';
import { AdminPanelView } from './components/AdminPanelView';
import { AppUpdateModal } from './components/AppUpdateModal';
import { AuthGateView } from './components/AuthGateView';
import { CalculatorView } from './components/CalculatorView';
import { CelebrationInfo, CelebrationOverlay } from './components/CelebrationOverlay';
import { CustomerAvatar } from './components/CustomerAvatar';
import { CustomerDetailView } from './components/CustomerDetailView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ReportsView } from './components/ReportsView';
import { LockScreen, PinSetupScreen } from './components/SecurityScreens';
import { SettingsView } from './components/SettingsView';
import { SubscriptionUpgradeModal } from './components/SubscriptionUpgradeModal';
import { ToastBanner, ToastMessage } from './components/ToastBanner';
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { TransactionEntryModal } from './components/TransactionEntryModal';
import {
  addLedgerTransaction,
  cancelTransactionWithAudit,
  createCustomerWithOptionalInitialBaki,
  deleteCustomerCompletely,
  editTransactionWithAudit,
  loadAllData,
  mergeCloudLedgerIntoLocal,
  saveSettings,
  setCustomerArchived,
  updateCustomerInfo,
} from './db/indexedDb';
import {
  deleteCustomerCompletelyFromCloud,
  ensureCloudBootstrap,
  fetchCloudLedger,
  pushCustomerToCloud,
  pushTransactionToCloud,
  syncLocalBatchToCloud,
  updateCustomerInCloud,
  updateTransactionAndAuditInCloud,
  updateUserProfileShopName,
} from './firebase/cloudService';
import { auth } from './firebase/config';
import {
  CloudUserProfile,
  DEFAULT_APP_CONFIG,
  GlobalAppConfig,
} from './types/cloud';
import {
  AppSettings,
  AuditEntry,
  Customer,
  Transaction,
  TransactionType,
} from './types/ledger';
import { getEffectiveAppVersion, isUpdateAvailable } from './utils/appVersion';
import {
  runRegisteredBackHandlers,
  subscribeBackHandlerAdded,
} from './utils/backNavigation';
import {
  initAudioUnlock,
  playBakiTap,
  playCashChime,
  playCelebrationFanfare,
  playCustomerAdded,
} from './utils/feedbackEffects';
import { generateUniqueId, getTodayYmd } from './utils/formatters';
import { getCurrentLanguage, LanguageProvider, useLanguage } from './utils/i18n';
import { initGlobalTouchRipple } from './utils/rippleEffect';
import {
  computeAllCustomerBalances,
  computeDashboardMetrics,
} from './utils/ledgerEngine';

type NavTab = 'home' | 'customers' | 'calculator' | 'reports' | 'settings' | 'admin';

const BrandSplashScreen: React.FC = () => {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex flex-col items-center justify-center px-6">
      <div className="flex flex-col items-center text-center gap-3.5">
        <div className="relative">
          <img
            src="/app-logo.png"
            alt={t('হিসাব বন্ধু', 'HisabBondhu')}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover border border-[var(--paid-border)] shadow-lg"
          />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-main)]">
            {t('হিসাব বন্ধু', 'HisabBondhu')}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {t('সহজ হিসাব, বিশ্বস্ত সঙ্গী', 'Simple Ledger, Trusted Companion')}
          </p>
        </div>
        <div className="mt-2 w-12 h-1 rounded-full bg-[var(--surface-sub)] overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-[var(--paid-bg)] animate-pulse mx-auto" />
        </div>
      </div>
    </div>
  );
};

function readPendingCustomerDeletes(uid: string): string[] {
  try {
    const raw = localStorage.getItem(`mbk_pending_deletes_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writePendingCustomerDeletes(uid: string, ids: string[]): void {
  try {
    if (ids.length === 0) {
      localStorage.removeItem(`mbk_pending_deletes_${uid}`);
    } else {
      localStorage.setItem(`mbk_pending_deletes_${uid}`, JSON.stringify(ids));
    }
  } catch {
    // Ignore storage errors
  }
}

function addPendingCustomerDelete(uid: string, customerId: string): void {
  const existing = readPendingCustomerDeletes(uid);
  if (!existing.includes(customerId)) {
    writePendingCustomerDeletes(uid, [...existing, customerId]);
  }
}

function removePendingCustomerDelete(uid: string, customerId: string): void {
  const existing = readPendingCustomerDeletes(uid);
  writePendingCustomerDeletes(
    uid,
    existing.filter((id) => id !== customerId)
  );
}

function readInitialSessionCache(): {
  uid: string;
  cloudProfile: CloudUserProfile;
  isAdmin: boolean;
  appConfig: GlobalAppConfig;
  settings: AppSettings | null;
} | null {
  try {
    const uid = localStorage.getItem('mbk_last_uid');
    if (!uid) return null;
    const rawCloud = localStorage.getItem(`mbk_cloud_cache_${uid}`);
    if (!rawCloud) return null;
    const parsedCloud = JSON.parse(rawCloud) as {
      profile?: CloudUserProfile;
      isAdmin?: boolean;
      appConfig?: GlobalAppConfig;
    };
    if (!parsedCloud?.profile || parsedCloud.profile.uid !== uid) return null;

    let cachedSettings: AppSettings | null = null;
    const rawSettings = localStorage.getItem(`mbk_settings_cache_${uid}`);
    if (rawSettings) {
      const parsedSettings = JSON.parse(rawSettings) as AppSettings;
      if (parsedSettings && parsedSettings.pinHash && parsedSettings.pinSalt) {
        cachedSettings = parsedSettings;
      }
    }

    return {
      uid,
      cloudProfile: parsedCloud.profile,
      isAdmin: Boolean(parsedCloud.isAdmin),
      appConfig: parsedCloud.appConfig ?? DEFAULT_APP_CONFIG,
      settings: cachedSettings,
    };
  } catch {
    return null;
  }
}

function cacheLocalSettings(uid: string | undefined | null, settings: AppSettings | null): void {
  if (!uid || !settings) return;
  try {
    localStorage.setItem(`mbk_settings_cache_${uid}`, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

function AppContent() {
  const { t, setLang } = useLanguage();
  const [initialCache] = useState(() => readInitialSessionCache());
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudProfile, setCloudProfile] = useState<CloudUserProfile | null>(
    () => initialCache?.cloudProfile ?? null
  );
  const [isAdmin, setIsAdmin] = useState<boolean>(() => initialCache?.isAdmin ?? false);
  const [appConfig, setAppConfig] = useState<GlobalAppConfig>(
    () => initialCache?.appConfig ?? DEFAULT_APP_CONFIG
  );
  const [cloudSyncing, setCloudSyncing] = useState(false);

  const [loadingLocal, setLoadingLocal] = useState(true);
  const [settings, setSettings] = useState<AppSettings | null>(
    () => initialCache?.settings ?? null
  );
  const [unlocked, setUnlocked] = useState(
    () => initialCache?.settings?.requirePinOnLaunch === false
  );
  const manuallyLockedRef = useRef(false);

  useEffect(() => {
    if (settings?.language) {
      setLang(settings.language);
    }
  }, [settings?.language, setLang]);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [auditHistory, setAuditHistory] = useState<AuditEntry[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [customersFilter, setCustomersFilter] = useState<'all' | 'due'>('all');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const navHistoryRef = useRef<Array<{ tab: NavTab; customerId: string | null }>>([]);
  const activeTabRef = useRef<NavTab>(activeTab);
  activeTabRef.current = activeTab;
  const selectedCustomerIdRef = useRef<string | null>(selectedCustomerId);
  selectedCustomerIdRef.current = selectedCustomerId;

  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [txnModalState, setTxnModalState] = useState<{
    open: boolean;
    type: TransactionType;
    customerId?: string;
    amountPoisha?: number;
    description?: string;
  }>({ open: false, type: 'BAKI' });
  const [inspectingTxnId, setInspectingTxnId] = useState<string | null>(null);
  const [celebrationInfo, setCelebrationInfo] = useState<CelebrationInfo | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (type: 'success' | 'error' | 'warning', text: string) => {
      const id = generateUniqueId('MSG');
      setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    []
  );

  const refreshLocalData = useCallback(async () => {
    const data = await loadAllData();
    setCustomers(data.customers);
    setTransactions(data.transactions);
    setAuditHistory(data.auditHistory);
    setSettings(data.settings);
    if (
      data.settings &&
      data.settings.requirePinOnLaunch === false &&
      !manuallyLockedRef.current
    ) {
      setUnlocked(true);
    }
    const activeUid = auth.currentUser?.uid || initialCache?.uid;
    if (data.settings && activeUid) {
      cacheLocalSettings(activeUid, data.settings);
    }
    return data;
  }, [initialCache?.uid]);

  const syncWithCloud = useCallback(
    async (user: User, showSuccessToast = false) => {
      if (!user.emailVerified) return;
      const cacheKey = `mbk_cloud_cache_${user.uid}`;
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw && !cloudProfile) {
          const parsed = JSON.parse(cachedRaw) as {
            profile: CloudUserProfile;
            isAdmin: boolean;
            appConfig: GlobalAppConfig;
          };
          if (parsed?.profile?.uid === user.uid) {
            setCloudProfile((prev) => prev ?? parsed.profile);
            setIsAdmin((prev) => prev || Boolean(parsed.isAdmin));
            if (parsed.appConfig) setAppConfig(parsed.appConfig);
          }
        }
      } catch {
        // Ignore corrupt local cache
      }

      setCloudSyncing(true);
      try {
        const tokenRes = await user.getIdTokenResult();
        if (!tokenRes.claims.email_verified) {
          await user.getIdToken(true);
        }

        const localBefore = await loadAllData();
        const boot = await ensureCloudBootstrap(
          user,
          localBefore.settings?.shopName || user.displayName || 'হিসাব বন্ধু'
        );
        setCloudProfile(boot.profile);
        setIsAdmin(boot.isAdmin);
        setAppConfig(boot.appConfig);
        try {
          localStorage.setItem(
            cacheKey,
            JSON.stringify({
              profile: boot.profile,
              isAdmin: boot.isAdmin,
              appConfig: boot.appConfig,
            })
          );
        } catch {
          // Ignore storage quota errors
        }

        if (boot.profile.accountStatus === 'active') {
          const pendingDeletes = readPendingCustomerDeletes(user.uid);
          const remainingDeletes: string[] = [];
          for (const cid of pendingDeletes) {
            try {
              await deleteCustomerCompletelyFromCloud(user.uid, cid);
            } catch {
              remainingDeletes.push(cid);
            }
          }
          writePendingCustomerDeletes(user.uid, remainingDeletes);

          const cloudLedger = await fetchCloudLedger(user.uid);
          const blockedDeleteSet = new Set(remainingDeletes);
          const effectiveCloudLedger =
            blockedDeleteSet.size > 0
              ? {
                  customers: cloudLedger.customers.filter((c) => !blockedDeleteSet.has(c.id)),
                  transactions: cloudLedger.transactions.filter(
                    (t) => !blockedDeleteSet.has(t.customerId)
                  ),
                  auditHistory: cloudLedger.auditHistory.filter(
                    (a) => !blockedDeleteSet.has(a.customerId)
                  ),
                }
              : cloudLedger;
          const { unsyncedCustomers, unsyncedTransactions, unsyncedAudits } =
            await mergeCloudLedgerIntoLocal(effectiveCloudLedger);

          if (
            unsyncedCustomers.length > 0 ||
            unsyncedTransactions.length > 0 ||
            unsyncedAudits.length > 0
          ) {
            await syncLocalBatchToCloud(
              user.uid,
              unsyncedCustomers,
              unsyncedTransactions,
              unsyncedAudits
            );
          }

          const localAfter = await refreshLocalData();
          if (localAfter.settings) {
            const nextSettings: AppSettings = {
              ...localAfter.settings,
              shopName:
                localAfter.settings.shopName !== 'আমার বাকি খাতা' &&
                localAfter.settings.shopName !== 'হিসাব বন্ধু'
                  ? localAfter.settings.shopName
                  : boot.profile.shopName || localAfter.settings.shopName,
              ownerName:
                localAfter.settings.ownerName || boot.profile.displayName || 'ব্যবসা মালিক',
              ownerPhone:
                localAfter.settings.ownerPhone || boot.profile.phone || '',
              ownerPhotoDataUrl:
                localAfter.settings.ownerPhotoDataUrl || boot.profile.photoDataUrl || '',
            };
            if (
              nextSettings.shopName !== localAfter.settings.shopName ||
              nextSettings.ownerName !== localAfter.settings.ownerName ||
              nextSettings.ownerPhone !== (localAfter.settings.ownerPhone || '') ||
              nextSettings.ownerPhotoDataUrl !== (localAfter.settings.ownerPhotoDataUrl || '')
            ) {
              await saveSettings(nextSettings);
              setSettings(nextSettings);
              cacheLocalSettings(user.uid, nextSettings);
            }
          }
          if (showSuccessToast) {
            notify(
              'success',
              getCurrentLanguage() === 'en'
                ? 'Cloud data synced successfully.'
                : 'ক্লাউড ডাটা সফলভাবে সিঙ্ক হয়েছে।'
            );
          }
        }
      } catch {
        notify(
          'warning',
          getCurrentLanguage() === 'en'
            ? 'Temporary cloud sync issue; offline data is active.'
            : 'ক্লাউড সিঙ্কে সাময়িক সমস্যা হয়েছে; অফলাইন ডাটা চালু আছে।'
        );
      } finally {
        setCloudSyncing(false);
      }
    },
    [notify, refreshLocalData]
  );

  useEffect(() => {
    refreshLocalData()
      .catch(() => {
        notify(
          'error',
          getCurrentLanguage() === 'en'
            ? 'Failed to load local database.'
            : 'ডাটাবেস লোড করতে সমস্যা হয়েছে।'
        );
      })
      .finally(() => setLoadingLocal(false));
  }, [refreshLocalData, notify]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        try {
          localStorage.setItem('mbk_last_uid', user.uid);
        } catch {
          // Ignore storage errors
        }
        void syncWithCloud(user, false);
      } else {
        if (!user) {
          try {
            localStorage.removeItem('mbk_last_uid');
          } catch {
            // Ignore storage errors
          }
        }
        setCloudProfile(null);
        setIsAdmin(false);
      }
    });
    return unsub;
  }, [syncWithCloud]);

  // Automatically sync pending offline edits to cloud when internet reconnects
  useEffect(() => {
    const handleOnline = () => {
      if (firebaseUser?.emailVerified) {
        syncWithCloud(firebaseUser, true);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [firebaseUser, syncWithCloud]);

  // Keep browser/PWA window title & theme mode synchronized with user settings
  useEffect(() => {
    const customName = settings?.shopName?.trim();
    document.title = customName ? customName : 'হিসাব বন্ধু – HisabBondhu';
  }, [settings?.shopName]);

  useEffect(() => {
    const isDark = (settings?.theme ?? 'dark') !== 'light';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#070C0A' : '#F1F7F4');
    }
    const bridge = (
      window as unknown as {
        AndroidBridge?: { setThemeMode?: (dark: boolean) => void };
      }
    ).AndroidBridge;
    if (bridge && typeof bridge.setThemeMode === 'function') {
      bridge.setThemeMode(isDark);
    }
  }, [settings?.theme]);

  // Auto-Lock on inactivity
  useEffect(() => {
    if (
      !unlocked ||
      !settings ||
      settings.requirePinOnLaunch === false ||
      settings.autoLockMinutes === 0
    ) {
      return;
    }
    const timeoutMs = settings.autoLockMinutes * 60 * 1000;
    let timer = setTimeout(() => {
      setUnlocked(false);
    }, timeoutMs);

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setUnlocked(false);
      }, timeoutMs);
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [unlocked, settings]);

  const customersMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const balancesMap = useMemo(
    () => computeAllCustomerBalances(customers, transactions),
    [customers, transactions]
  );

  const dashboardMetrics = useMemo(
    () => computeDashboardMetrics(customers, transactions, getTodayYmd()),
    [customers, transactions]
  );

  const inspectingTxn = useMemo(
    () => transactions.find((t) => t.id === inspectingTxnId) ?? null,
    [transactions, inspectingTxnId]
  );

  const selectedCustomer = selectedCustomerId
    ? customersMap.get(selectedCustomerId) ?? null
    : null;

  const isAdFree = isAdmin || cloudProfile?.subscriptionStatus === 'lifetime';
  const isBlockedByPaywall =
    Boolean(cloudProfile) &&
    !isAdmin &&
    appConfig.requireSubscriptionForUse &&
    cloudProfile?.subscriptionStatus !== 'lifetime';

  useEffect(() => {
    const bridge = (
      window as unknown as {
        AndroidBridge?: { configureBannerAd?: (enabled: boolean, unitId: string) => void };
      }
    ).AndroidBridge;
    if (!bridge || typeof bridge.configureBannerAd !== 'function') return;

    const shouldShow =
      unlocked &&
      Boolean(firebaseUser?.emailVerified) &&
      Boolean(cloudProfile) &&
      !isAdFree &&
      !isBlockedByPaywall &&
      appConfig.adsEnabled &&
      Boolean(appConfig.adMobBannerId?.trim());

    bridge.configureBannerAd(shouldShow, appConfig.adMobBannerId?.trim() || '');
  }, [
    unlocked,
    firebaseUser?.emailVerified,
    cloudProfile,
    isAdFree,
    isBlockedByPaywall,
    appConfig.adsEnabled,
    appConfig.adMobBannerId,
  ]);

  const installedVersion = getEffectiveAppVersion();
  const hasAppUpdate = isUpdateAvailable(appConfig.latestAppVersion, installedVersion);
  const showAppUpdateModal =
    Boolean(unlocked && cloudProfile && !isBlockedByPaywall && hasAppUpdate) &&
    (Boolean(appConfig.forceUpdate && !isAdmin) ||
      dismissedUpdateVersion !== appConfig.latestAppVersion.trim());

  const lastBackPressRef = useRef<number>(0);
  const allowExitBackRef = useRef<boolean>(false);
  const exitToastTimerRef = useRef<number | null>(null);
  const handleAppBackRef = useRef<() => boolean>(() => false);
  const tRef = useRef(t);
  tRef.current = t;

  const pushBrowserGuardEntry = useCallback(() => {
    const win = window as unknown as { AndroidBridge?: unknown };
    if (win.AndroidBridge) return;
    const curIdx =
      typeof window.history.state?.hisabIdx === 'number'
        ? window.history.state.hisabIdx
        : 0;
    window.history.pushState({ hisabGuard: true, hisabIdx: curIdx + 1 }, '');
  }, []);

  const navigateTo = useCallback(
    (
      nextTab: NavTab,
      nextCustomerId: string | null,
      opts?: { resetToRoot?: boolean }
    ) => {
      const curTab = activeTabRef.current;
      const curCust = selectedCustomerIdRef.current;
      if (opts?.resetToRoot) {
        navHistoryRef.current = [];
      } else if (nextTab !== curTab || nextCustomerId !== curCust) {
        const top = navHistoryRef.current[navHistoryRef.current.length - 1];
        if (!top || top.tab !== curTab || top.customerId !== curCust) {
          navHistoryRef.current = [
            ...navHistoryRef.current.slice(-29),
            { tab: curTab, customerId: curCust },
          ];
        }
        pushBrowserGuardEntry();
      }
      lastBackPressRef.current = 0;
      setActiveTab(nextTab);
      setSelectedCustomerId(nextCustomerId);
    },
    [pushBrowserGuardEntry]
  );

  const handleNavClick = useCallback(
    (tab: NavTab) => {
      if (tab === 'home') {
        navigateTo('home', null, { resetToRoot: true });
      } else {
        navigateTo(tab, null);
      }
    },
    [navigateTo]
  );

  const handleAppBack = useCallback((): boolean => {
    if (runRegisteredBackHandlers()) {
      return true;
    }
    if (!unlocked || !cloudProfile || !settings || isBlockedByPaywall) {
      return false;
    }
    if (inspectingTxnId !== null) {
      setInspectingTxnId(null);
      return true;
    }
    if (txnModalState.open) {
      setTxnModalState((s) => ({ ...s, open: false }));
      return true;
    }
    if (showAddCustomerModal) {
      setShowAddCustomerModal(false);
      return true;
    }
    if (showUpgradeModal) {
      setShowUpgradeModal(false);
      return true;
    }
    if (showAppUpdateModal && (!appConfig.forceUpdate || isAdmin)) {
      setDismissedUpdateVersion(appConfig.latestAppVersion.trim() || installedVersion);
      return true;
    }
    if (navHistoryRef.current.length > 0) {
      const prev = navHistoryRef.current[navHistoryRef.current.length - 1];
      navHistoryRef.current = navHistoryRef.current.slice(0, -1);
      setActiveTab(prev.tab);
      setSelectedCustomerId(prev.customerId);
      return true;
    }
    if (selectedCustomerId !== null) {
      setSelectedCustomerId(null);
      return true;
    }
    if (activeTab !== 'home') {
      setActiveTab('home');
      return true;
    }
    return false;
  }, [
    unlocked,
    cloudProfile,
    settings,
    isBlockedByPaywall,
    inspectingTxnId,
    txnModalState.open,
    showAddCustomerModal,
    showUpgradeModal,
    showAppUpdateModal,
    appConfig.forceUpdate,
    appConfig.latestAppVersion,
    isAdmin,
    installedVersion,
    selectedCustomerId,
    activeTab,
  ]);

  const handleUiBack = useCallback(() => {
    handleAppBack();
  }, [handleAppBack]);

  handleAppBackRef.current = handleAppBack;

  useEffect(() => {
    const win = window as unknown as {
      __hisabHandleBack?: () => boolean;
      AndroidBridge?: unknown;
    };
    win.__hisabHandleBack = handleAppBack;
    return () => {
      if (win.__hisabHandleBack === handleAppBack) {
        delete win.__hisabHandleBack;
      }
    };
  }, [handleAppBack]);

  useEffect(() => {
    const cleanupRipple = initGlobalTouchRipple();
    const cleanupAudio = initAudioUnlock();
    return () => {
      cleanupRipple();
      cleanupAudio();
      if (exitToastTimerRef.current !== null) {
        window.clearTimeout(exitToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const win = window as unknown as { AndroidBridge?: unknown };
    if (win.AndroidBridge) return;
    if (isBlockedByPaywall) return;

    const ensureGuardWithGesture = () => {
      if (!window.history.state?.hisabGuard) {
        pushBrowserGuardEntry();
      }
    };

    const unsubModalHandler = subscribeBackHandlerAdded(() => {
      pushBrowserGuardEntry();
    });

    const showExitWarning = () => {
      const id = 'EXIT_BACK_WARN';
      const text = tRef.current(
        'অ্যাপ বন্ধ করতে আবার Back চাপুন',
        'Press Back again to exit'
      );
      setToasts((prev) => [
        ...prev.filter((item) => item.id !== id),
        { id, type: 'warning', text },
      ]);
      if (exitToastTimerRef.current !== null) {
        window.clearTimeout(exitToastTimerRef.current);
      }
      exitToastTimerRef.current = window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        exitToastTimerRef.current = null;
      }, 2000);
    };

    const onPopState = () => {
      if (allowExitBackRef.current) {
        allowExitBackRef.current = false;
        return;
      }

      const handled = handleAppBackRef.current();
      if (handled) {
        lastBackPressRef.current = 0;
        if (!window.history.state?.hisabGuard) {
          pushBrowserGuardEntry();
        }
        return;
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        lastBackPressRef.current = 0;
        if (exitToastTimerRef.current !== null) {
          window.clearTimeout(exitToastTimerRef.current);
          exitToastTimerRef.current = null;
        }
        setToasts((prev) => prev.filter((item) => item.id !== 'EXIT_BACK_WARN'));
        allowExitBackRef.current = true;
        const curIdx =
          typeof window.history.state?.hisabIdx === 'number'
            ? window.history.state.hisabIdx
            : 0;
        window.history.go(-(curIdx + 1));
        window.setTimeout(() => {
          allowExitBackRef.current = false;
        }, 400);
      } else {
        lastBackPressRef.current = now;
        showExitWarning();
        if (!window.history.state?.hisabGuard) {
          pushBrowserGuardEntry();
        }
      }
    };

    window.addEventListener('pointerdown', ensureGuardWithGesture, { capture: true, passive: true });
    window.addEventListener('keydown', ensureGuardWithGesture, { capture: true, passive: true });
    window.addEventListener('popstate', onPopState);
    return () => {
      unsubModalHandler();
      window.removeEventListener('pointerdown', ensureGuardWithGesture, { capture: true });
      window.removeEventListener('keydown', ensureGuardWithGesture, { capture: true });
      window.removeEventListener('popstate', onPopState);
    };
  }, [isBlockedByPaywall, pushBrowserGuardEntry]);

  useEffect(() => {
    const win = window as unknown as { AndroidBridge?: unknown };
    if (win.AndroidBridge) return;
    if (!unlocked || isBlockedByPaywall) return;

    const hasModalOpen =
      inspectingTxnId !== null ||
      txnModalState.open ||
      showAddCustomerModal ||
      showUpgradeModal;

    if (hasModalOpen) {
      lastBackPressRef.current = 0;
      pushBrowserGuardEntry();
    }
  }, [
    unlocked,
    isBlockedByPaywall,
    inspectingTxnId,
    txnModalState.open,
    showAddCustomerModal,
    showUpgradeModal,
    pushBrowserGuardEntry,
  ]);

  const handleUpdateSettings = async (updated: AppSettings) => {
    await saveSettings(updated);
    setSettings(updated);
    cacheLocalSettings(firebaseUser?.uid || cloudProfile?.uid, updated);
    if (cloudProfile) {
      const nextDisplayName = updated.ownerName || cloudProfile.displayName;
      setCloudProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: nextDisplayName,
              shopName: updated.shopName,
              phone: updated.ownerPhone ?? prev.phone ?? '',
              photoDataUrl: updated.ownerPhotoDataUrl ?? prev.photoDataUrl ?? '',
            }
          : prev
      );
      if (firebaseUser?.emailVerified) {
        updateUserProfileShopName(
          firebaseUser.uid,
          nextDisplayName,
          updated.shopName,
          updated.ownerPhone ?? '',
          updated.ownerPhotoDataUrl ?? ''
        ).catch(() => {});
      }
    }
  };

  const handleCreateCustomer = async (input: {
    name: string;
    phone: string;
    address: string;
    photoDataUrl?: string;
    dueDate?: string;
    initialBakiPoisha: number;
    initialDescription: string;
    initialDate: string;
  }) => {
    const created = await createCustomerWithOptionalInitialBaki(input);
    await refreshLocalData();
    if (settings?.soundEffectsEnabled !== false) {
      playCustomerAdded();
    }
    let synced = false;
    if (firebaseUser?.emailVerified && navigator.onLine) {
      try {
        await pushCustomerToCloud(firebaseUser.uid, created.customer);
        if (created.initialTransaction) {
          await pushTransactionToCloud(firebaseUser.uid, created.initialTransaction);
        }
        synced = true;
      } catch {
        synced = false;
      }
    }
    notify(
      'success',
      synced
        ? t(
            `কাস্টমার "${input.name}" সংরক্ষিত ও ক্লাউডে সিঙ্ক হয়েছে।`,
            `Customer "${input.name}" saved and synced to cloud.`
          )
        : t(
            `কাস্টমার "${input.name}" অফলাইনে সংরক্ষিত হয়েছে (অনলাইন হলে ক্লাউডে সিঙ্ক হবে)।`,
            `Customer "${input.name}" saved offline (will sync once online).`
          )
    );
  };

  const handleDeleteCustomer = async (customerId: string) => {
    try {
      await deleteCustomerCompletely(customerId);
      if (selectedCustomerId === customerId) {
        setSelectedCustomerId(null);
      }
      if (firebaseUser?.uid) {
        addPendingCustomerDelete(firebaseUser.uid, customerId);
      }
      await refreshLocalData();
      if (firebaseUser?.emailVerified && navigator.onLine) {
        try {
          await deleteCustomerCompletelyFromCloud(firebaseUser.uid, customerId);
          removePendingCustomerDelete(firebaseUser.uid, customerId);
        } catch {
          // Will be retried automatically on next cloud sync
        }
      }
      notify(
        'success',
        t(
          'কাস্টমার এবং তার সকল তথ্য স্থায়ীভাবে ডিলিট করা হয়েছে।',
          'Customer and all their data permanently deleted.'
        )
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error
          ? err.message
          : t('কাস্টমার ডিলিট করা সম্ভব হয়নি।', 'Failed to delete customer.')
      );
    }
  };

  const handleAddTransaction = async (input: {
    customerId: string;
    type: TransactionType;
    amountPoisha: number;
    transactionDate: string;
    description: string;
  }) => {
    const prevBaki = balancesMap.get(input.customerId)?.bakiPoisha ?? 0;
    const customerName =
      customersMap.get(input.customerId)?.name || t('কাস্টমার', 'Customer');
    const newTxn = await addLedgerTransaction(input);
    await refreshLocalData();

    const soundEnabled = settings?.soundEffectsEnabled !== false;
    const clearedFullDue =
      input.type === 'JOMA' && prevBaki > 0 && input.amountPoisha >= prevBaki;

    if (clearedFullDue) {
      if (soundEnabled) playCelebrationFanfare();
      setCelebrationInfo({
        customerName,
        paidPoisha: input.amountPoisha,
        advancePoisha: Math.max(0, input.amountPoisha - prevBaki),
      });
    } else if (soundEnabled) {
      if (input.type === 'JOMA') playCashChime();
      else playBakiTap();
    }

    let synced = false;
    if (firebaseUser?.emailVerified && navigator.onLine) {
      try {
        await pushTransactionToCloud(firebaseUser.uid, newTxn);
        synced = true;
      } catch {
        synced = false;
      }
    }
    notify(
      'success',
      synced
        ? input.type === 'BAKI'
          ? t('নতুন বাকি সংরক্ষিত ও ক্লাউডে সিঙ্ক হয়েছে।', 'New due saved and synced to cloud.')
          : t('নতুন জমা সংরক্ষিত ও ক্লাউডে সিঙ্ক হয়েছে।', 'New payment saved and synced to cloud.')
        : input.type === 'BAKI'
        ? t(
            'নতুন বাকি অফলাইনে সংরক্ষিত হয়েছে (ইন্টারনেট এলে সিঙ্ক হবে)।',
            'New due saved offline (will sync when online).'
          )
        : t(
            'নতুন জমা অফলাইনে সংরক্ষিত হয়েছে (ইন্টারনেট এলে সিঙ্ক হবে)।',
            'New payment saved offline (will sync when online).'
          )
    );
  };

  const handleEditTransaction = async (input: {
    transactionId: string;
    newAmountPoisha: number;
    newDate: string;
    newDescription: string;
    reason: string;
  }) => {
    const res = await editTransactionWithAudit({
      ...input,
      changedBy: cloudProfile?.email || settings?.ownerName || t('অ্যাপ মালিক', 'Owner'),
    });
    await refreshLocalData();
    if (firebaseUser?.emailVerified && navigator.onLine) {
      try {
        await updateTransactionAndAuditInCloud(
          firebaseUser.uid,
          res.transaction,
          res.audit
        );
      } catch {
        // Will auto-sync on next reconnect via updatedTimestamp check
      }
    }
    notify(
      'success',
      t(
        'লেনদেন সংশোধন ও অডিট ইতিহাস সংরক্ষিত হয়েছে।',
        'Transaction updated and audit log saved.'
      )
    );
  };

  const handleCancelTransaction = async (input: {
    transactionId: string;
    reason: string;
  }) => {
    const res = await cancelTransactionWithAudit({
      ...input,
      changedBy: cloudProfile?.email || settings?.ownerName || t('অ্যাপ মালিক', 'Owner'),
    });
    await refreshLocalData();
    if (firebaseUser?.emailVerified && navigator.onLine) {
      try {
        await updateTransactionAndAuditInCloud(
          firebaseUser.uid,
          res.transaction,
          res.audit
        );
      } catch {
        // Will auto-sync on next reconnect via updatedTimestamp check
      }
    }
    notify(
      'warning',
      t(
        'লেনদেন বাতিল করা হয়েছে এবং অডিট ইতিহাসে সংরক্ষিত আছে।',
        'Transaction cancelled and recorded in audit history.'
      )
    );
  };

  const handleLogout = async () => {
    try {
      localStorage.removeItem('mbk_last_uid');
    } catch {
      // Ignore storage errors
    }
    await signOut(auth);
    manuallyLockedRef.current = false;
    setUnlocked(false);
    setSelectedCustomerId(null);
    setActiveTab('home');
  };

  const handleLockNow = () => {
    manuallyLockedRef.current = true;
    setUnlocked(false);
  };

  const hasCachedActiveSession = Boolean(
    cloudProfile && cloudProfile.accountStatus === 'active'
  );
  const hasVerifiedActiveSession = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      cloudProfile &&
      cloudProfile.accountStatus === 'active'
  );

  if (!hasCachedActiveSession && (!authReady || loadingLocal)) {
    return <BrandSplashScreen />;
  }

  // Gate 1: Cloud Auth + Email Verification + Active Account Check
  if (
    (!authReady && !hasCachedActiveSession) ||
    (authReady && !hasVerifiedActiveSession)
  ) {
    return (
      <>
        <ToastBanner
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
        <AuthGateView
          currentUser={firebaseUser}
          accountBlocked={cloudProfile?.accountStatus === 'blocked'}
          syncingProfile={cloudSyncing}
          onVerifiedRefresh={async () => {
            if (auth.currentUser) {
              await syncWithCloud(auth.currentUser, true);
            }
          }}
        />
      </>
    );
  }

  if (!cloudProfile) {
    return <BrandSplashScreen />;
  }

  // Gate 2: Local PIN Setup on first device launch
  if (!settings) {
    if (loadingLocal) {
      return <BrandSplashScreen />;
    }
    return (
      <>
        <ToastBanner
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
        <PinSetupScreen
          onComplete={async (newSettings) => {
            const mergedSettings: AppSettings = {
              ...newSettings,
              language: newSettings.language ?? getCurrentLanguage(),
              shopName:
                newSettings.shopName !== 'আমার বাকি খাতা' &&
                newSettings.shopName !== 'MyBakiKhata' &&
                newSettings.shopName !== 'হিসাব বন্ধু' &&
                newSettings.shopName !== 'HisabBondhu'
                  ? newSettings.shopName
                  : cloudProfile?.shopName || newSettings.shopName,
              ownerName: cloudProfile?.displayName || newSettings.ownerName,
              ownerPhone: cloudProfile?.phone || '',
              ownerPhotoDataUrl: cloudProfile?.photoDataUrl || '',
            };
            await saveSettings(mergedSettings);
            setSettings(mergedSettings);
            cacheLocalSettings(firebaseUser?.uid || cloudProfile?.uid, mergedSettings);
            manuallyLockedRef.current = false;
            setUnlocked(true);
            notify(
              'success',
              t('স্বাগতম! আপনার হিসাব বন্ধু খাতা প্রস্তুত।', 'Welcome! Your HisabBondhu ledger is ready.')
            );
          }}
        />
      </>
    );
  }

  // Gate 3: Local PIN Lock Screen
  if (!unlocked) {
    return (
      <>
        <ToastBanner
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((item) => item.id !== id))}
        />
        <LockScreen
          settings={settings}
          userProfile={cloudProfile}
          isAdmin={isAdmin}
          onUnlock={(target) => {
            navHistoryRef.current = [];
            setSelectedCustomerId(null);
            setActiveTab(target === 'admin' && isAdmin ? 'admin' : 'home');
            manuallyLockedRef.current = false;
            setUnlocked(true);
            pushBrowserGuardEntry();
          }}
          onUpdateSettings={handleUpdateSettings}
        />
      </>
    );
  }

  // Gate 4: Subscription Paywall (Only if Admin enabled requireSubscriptionForUse and user is free)
  if (isBlockedByPaywall && cloudProfile) {
    return (
      <>
        <ToastBanner
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((item) => item.id !== id))}
        />
        <SubscriptionUpgradeModal
          open={true}
          blockingMode={true}
          profile={cloudProfile}
          appConfig={appConfig}
          onClose={() => {}}
          onUpgraded={async () => {
            if (firebaseUser) {
              await syncWithCloud(firebaseUser, false);
            }
          }}
          onNotify={notify}
          onLogout={handleLogout}
        />
      </>
    );
  }

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: t('হোম', 'Home'), icon: Home },
    { id: 'customers', label: t('কাস্টমার', 'Customers'), icon: Users },
    { id: 'calculator', label: t('ক্যালকুলেটর', 'Calculator'), icon: Calculator },
    { id: 'reports', label: t('রিপোর্ট', 'Reports'), icon: BarChart3 },
    { id: 'settings', label: t('সেটিংস', 'Settings'), icon: Settings },
    ...(isAdmin ? [{ id: 'admin' as const, label: t('অ্যাডমিন', 'Admin'), icon: ShieldCheck }] : []),
  ];

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex flex-col lg:flex-row">
      <ToastBanner
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((item) => item.id !== id))}
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[var(--surface-card)] border-r border-[var(--border-subtle)] p-5 justify-between">
        <div>
          <div className="flex items-center gap-3 pb-6 border-b border-[var(--border-subtle)]">
            {settings.ownerPhotoDataUrl || cloudProfile.photoDataUrl ? (
              <CustomerAvatar
                name={settings.shopName || t('হিসাব বন্ধু', 'HisabBondhu')}
                photoUrl={settings.ownerPhotoDataUrl || cloudProfile.photoDataUrl}
                size="sm"
              />
            ) : (
              <img
                src="/app-logo.png"
                alt={t('হিসাব বন্ধু', 'HisabBondhu')}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-[#00D084]/40 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold text-[var(--text-main)] truncate">
                {settings.shopName || t('হিসাব বন্ধু', 'HisabBondhu')}
              </div>
              <div className="text-[11px] text-[var(--accent-text)] truncate">
                {isAdmin
                  ? t('অ্যাডমিন · আজীবন ফ্রি', 'Admin · Lifetime Free')
                  : cloudProfile.subscriptionStatus === 'lifetime'
                  ? t('লাইফটাইম সক্রিয়', 'Lifetime Active')
                  : t('ফ্রি প্ল্যান', 'Free Plan')}
              </div>
            </div>
          </div>

          <nav className="mt-6 space-y-1.5" aria-label={t('প্রধান মেনু', 'Main Menu')}>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-ripple="paid"
                  onClick={() => handleNavClick(item.id)}
                  className={`press-btn relative w-full min-h-[46px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-semibold cursor-pointer ${
                    isActive
                      ? 'bg-[var(--surface-sub)] text-[var(--accent-text)] border border-[var(--paid-border)] shadow-[inset_3px_0_0_0_var(--paid-bg)]'
                      : 'text-[var(--text-body)] hover:text-[var(--text-main)] hover:bg-[var(--surface-sub)]/60 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2">
          <PWAInstallButton compact />
          {!isAdFree && (
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#00D084] hover:bg-[#35E6A0] text-xs font-bold text-[#080B0A] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Crown className="w-4 h-4" /> {t('লাইফটাইম আপগ্রেড', 'Upgrade to Lifetime')}
            </button>
          )}
          <button
            type="button"
            onClick={handleLockNow}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-body)] hover:text-[var(--text-main)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4 text-[#00D084]" /> {t('অ্যাপ লক করুন', 'Lock App')}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-20 lg:pb-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-safe pb-3 lg:py-6 space-y-4">
          <OfflineIndicator />
          <div
            key={selectedCustomer ? `customer-${selectedCustomer.id}` : activeTab}
            className="view-enter space-y-4"
          >
          {selectedCustomer ? (
            <CustomerDetailView
              shopName={settings.shopName}
              ownerPhone={settings.ownerPhone || cloudProfile.phone}
              ownerPhotoUrl={settings.ownerPhotoDataUrl || cloudProfile.photoDataUrl}
              customer={selectedCustomer}
              balance={
                balancesMap.get(selectedCustomer.id) ?? {
                  customerId: selectedCustomer.id,
                  bakiPoisha: 0,
                  advancePoisha: 0,
                  totalBakiPoisha: 0,
                  totalJomaPoisha: 0,
                  bakiCount: 0,
                  jomaCount: 0,
                  lastTransactionDate: null,
                  lastTransactionTimestamp: null,
                }
              }
              transactions={transactions.filter(
                (t) => t.customerId === selectedCustomer.id
              )}
              onBack={handleUiBack}
              onAddBaki={() =>
                setTxnModalState({
                  open: true,
                  type: 'BAKI',
                  customerId: selectedCustomer.id,
                })
              }
              onAddJoma={() =>
                setTxnModalState({
                  open: true,
                  type: 'JOMA',
                  customerId: selectedCustomer.id,
                })
              }
              onSelectTransaction={(txn) => setInspectingTxnId(txn.id)}
              onUpdateCustomer={async (updates) => {
                const updated = await updateCustomerInfo(selectedCustomer.id, updates);
                await refreshLocalData();
                if (firebaseUser?.emailVerified && navigator.onLine) {
                  updateCustomerInCloud(firebaseUser.uid, updated).catch(() => {});
                }
                notify('success', t('কাস্টমারের তথ্য আপডেট করা হয়েছে।', 'Customer info updated.'));
              }}
              onToggleArchive={async (archived) => {
                const updated = await setCustomerArchived(selectedCustomer.id, archived);
                await refreshLocalData();
                if (firebaseUser?.emailVerified && navigator.onLine) {
                  updateCustomerInCloud(firebaseUser.uid, updated).catch(() => {});
                }
                notify(
                  'success',
                  archived
                    ? t('কাস্টমার আর্কাইভ করা হয়েছে।', 'Customer archived.')
                    : t('কাস্টমার পুনরুদ্ধার করা হয়েছে।', 'Customer restored.')
                );
              }}
              onDeleteCustomer={() => handleDeleteCustomer(selectedCustomer.id)}
              onNotify={notify}
            />
          ) : activeTab === 'home' ? (
            <>
              <DashboardView
                shopName={settings.shopName}
                ownerName={settings.ownerName || cloudProfile.displayName}
                ownerPhone={settings.ownerPhone || cloudProfile.phone}
                ownerPhotoUrl={settings.ownerPhotoDataUrl || cloudProfile.photoDataUrl}
                metrics={dashboardMetrics}
                allTransactions={transactions}
                customersMap={customersMap}
                balancesMap={balancesMap}
                onOpenCustomers={() => {
                  setCustomersFilter('all');
                  handleNavClick('customers');
                }}
                onOpenDueCustomers={() => {
                  setCustomersFilter('due');
                  handleNavClick('customers');
                }}
                onOpenCustomer={(cid) => {
                  setCustomersFilter('all');
                  navigateTo('customers', cid);
                }}
                onSelectTransaction={(txn) => setInspectingTxnId(txn.id)}
                onSaveProfile={async (profile) => {
                  await handleUpdateSettings({
                    ...settings,
                    shopName: profile.shopName,
                    ownerName: profile.ownerName,
                    ownerPhone: profile.ownerPhone,
                    ownerPhotoDataUrl: profile.ownerPhotoDataUrl,
                  });
                }}
                onNotify={notify}
              />
              <AdBanner
                appConfig={appConfig}
                isAdFree={isAdFree}
                onUpgradeClick={() => setShowUpgradeModal(true)}
              />
            </>
          ) : activeTab === 'customers' ? (
            <CustomersView
              customers={customers}
              balancesMap={balancesMap}
              initialFilter={customersFilter}
              onBack={handleUiBack}
              onSelectCustomer={(cid) => navigateTo('customers', cid)}
              onCreateCustomer={handleCreateCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              showAddModal={showAddCustomerModal}
              onOpenAddModal={() => setShowAddCustomerModal(true)}
              onCloseAddModal={() => setShowAddCustomerModal(false)}
            />
          ) : activeTab === 'calculator' ? (
            <CalculatorView
              soundEnabled={settings.soundEffectsEnabled !== false}
              onBack={handleUiBack}
              onSendToLedger={(type, amountPoisha, note) =>
                setTxnModalState({
                  open: true,
                  type,
                  amountPoisha,
                  description: note,
                })
              }
              onNotify={notify}
            />
          ) : activeTab === 'reports' ? (
            <>
              <ReportsView
                shopName={settings.shopName}
                ownerPhone={settings.ownerPhone || cloudProfile.phone}
                ownerPhotoDataUrl={settings.ownerPhotoDataUrl || cloudProfile.photoDataUrl}
                customersMap={customersMap}
                balancesMap={balancesMap}
                transactions={transactions}
                initialMode="weekly"
                onBack={handleUiBack}
                onSelectTransaction={(txn) => setInspectingTxnId(txn.id)}
                onNotify={notify}
              />
              <AdBanner
                appConfig={appConfig}
                isAdFree={isAdFree}
                onUpgradeClick={() => setShowUpgradeModal(true)}
              />
            </>
          ) : activeTab === 'admin' && isAdmin && (firebaseUser || cloudProfile) ? (
            <AdminPanelView
              adminUid={firebaseUser?.uid || cloudProfile!.uid}
              appConfig={appConfig}
              onBack={handleUiBack}
              onConfigSaved={setAppConfig}
              onNotify={notify}
            />
          ) : (
            <SettingsView
              settings={settings}
              cloudProfile={cloudProfile!}
              isAdmin={isAdmin}
              onBack={handleUiBack}
              onUpdateSettings={handleUpdateSettings}
              onLockNow={handleLockNow}
              onCloudSyncNow={async () => {
                if (firebaseUser) {
                  await syncWithCloud(firebaseUser, true);
                }
              }}
              onOpenUpgrade={() => setShowUpgradeModal(true)}
              onLogout={handleLogout}
              onNotify={notify}
            />
          )}
          </div>
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label={t('নিচের মেনু', 'Bottom Navigation')}
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface-card)]/95 backdrop-blur-xl border-t border-[var(--border-subtle)] shadow-[0_-10px_28px_-14px_rgba(0,208,132,0.2)] pb-safe"
      >
        <div className="max-w-lg mx-auto h-16 px-1.5 grid grid-cols-5 items-center gap-0.5">
          {(() => {
            const isHome = activeTab === 'home' && !selectedCustomer;
            return (
              <button
                type="button"
                data-no-ripple="true"
                onClick={() => handleNavClick('home')}
                className={`nav-tab-btn relative min-h-[50px] flex items-center justify-center cursor-pointer focus:outline-none ${
                  isHome
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {isHome && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[var(--paid-bg)] shadow-[0_0_8px_rgba(0,208,132,0.7)]"
                  />
                )}
                <span className="nav-tab-content flex flex-col items-center justify-center gap-1">
                  <Home
                    key={isHome ? 'home-on' : 'home-off'}
                    className={`w-5 h-5 ${isHome ? 'nav-icon-pop' : ''}`}
                  />
                  <span
                    key={isHome ? 'home-lbl-on' : 'home-lbl-off'}
                    className={`text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap ${
                      isHome ? 'nav-label-pop' : ''
                    }`}
                  >
                    {t('হোম', 'Home')}
                  </span>
                </span>
              </button>
            );
          })()}

          {(() => {
            const isCalc = activeTab === 'calculator' && !selectedCustomer;
            return (
              <button
                type="button"
                data-no-ripple="true"
                onClick={() => handleNavClick('calculator')}
                className={`nav-tab-btn relative min-h-[50px] flex items-center justify-center cursor-pointer focus:outline-none ${
                  isCalc
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {isCalc && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[var(--paid-bg)] shadow-[0_0_8px_rgba(0,208,132,0.7)]"
                  />
                )}
                <span className="nav-tab-content flex flex-col items-center justify-center gap-1">
                  <Calculator
                    key={isCalc ? 'calc-on' : 'calc-off'}
                    className={`w-5 h-5 ${isCalc ? 'nav-icon-pop' : ''}`}
                  />
                  <span
                    key={isCalc ? 'calc-lbl-on' : 'calc-lbl-off'}
                    className={`text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap ${
                      isCalc ? 'nav-label-pop' : ''
                    }`}
                  >
                    {t('ক্যালকুলেটর', 'Calc')}
                  </span>
                </span>
              </button>
            );
          })()}

          <div className="flex items-center justify-center">
            <button
              type="button"
              data-ripple="soft"
              onClick={() =>
                setTxnModalState({
                  open: true,
                  type: 'BAKI',
                  customerId: selectedCustomerId ?? undefined,
                })
              }
              aria-label={t('নতুন হিসাব যোগ করুন', 'Add New Entry')}
              className="press-btn hb-plus-glow w-12 h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          {(() => {
            const isReports = activeTab === 'reports' && !selectedCustomer;
            return (
              <button
                type="button"
                data-no-ripple="true"
                onClick={() => handleNavClick('reports')}
                className={`nav-tab-btn relative min-h-[50px] flex items-center justify-center cursor-pointer focus:outline-none ${
                  isReports
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {isReports && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[var(--paid-bg)] shadow-[0_0_8px_rgba(0,208,132,0.7)]"
                  />
                )}
                <span className="nav-tab-content flex flex-col items-center justify-center gap-1">
                  <BarChart3
                    key={isReports ? 'rep-on' : 'rep-off'}
                    className={`w-5 h-5 ${isReports ? 'nav-icon-pop' : ''}`}
                  />
                  <span
                    key={isReports ? 'rep-lbl-on' : 'rep-lbl-off'}
                    className={`text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap ${
                      isReports ? 'nav-label-pop' : ''
                    }`}
                  >
                    {t('রিপোর্ট', 'Reports')}
                  </span>
                </span>
              </button>
            );
          })()}

          {(() => {
            const isSettings = (activeTab === 'settings' || activeTab === 'admin') && !selectedCustomer;
            return (
              <button
                type="button"
                data-no-ripple="true"
                onClick={() => handleNavClick('settings')}
                className={`nav-tab-btn relative min-h-[50px] flex items-center justify-center cursor-pointer focus:outline-none ${
                  isSettings
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {isSettings && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[var(--paid-bg)] shadow-[0_0_8px_rgba(0,208,132,0.7)]"
                  />
                )}
                <span className="nav-tab-content flex flex-col items-center justify-center gap-1">
                  <Settings
                    key={isSettings ? 'set-on' : 'set-off'}
                    className={`w-5 h-5 ${isSettings ? 'nav-icon-pop' : ''}`}
                  />
                  <span
                    key={isSettings ? 'set-lbl-on' : 'set-lbl-off'}
                    className={`text-[10px] font-semibold leading-none tracking-tight whitespace-nowrap ${
                      isSettings ? 'nav-label-pop' : ''
                    }`}
                  >
                    {t('সেটিংস', 'Settings')}
                  </span>
                </span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* Transaction Entry Modal (+ Baki / + Joma) */}
      <TransactionEntryModal
        open={txnModalState.open}
        initialType={txnModalState.type}
        preselectedCustomerId={txnModalState.customerId}
        initialAmountPoisha={txnModalState.amountPoisha}
        initialDescription={txnModalState.description}
        customers={customers}
        balancesMap={balancesMap}
        onClose={() => setTxnModalState((s) => ({ ...s, open: false, amountPoisha: undefined, description: undefined }))}
        onSave={handleAddTransaction}
      />

      {/* Transaction Detail & Audit Modal */}
      <TransactionDetailModal
        transaction={inspectingTxn}
        customer={inspectingTxn ? customersMap.get(inspectingTxn.customerId) : undefined}
        auditEntries={auditHistory}
        settings={settings}
        onClose={() => setInspectingTxnId(null)}
        onEditTransaction={handleEditTransaction}
        onCancelTransaction={handleCancelTransaction}
      />

      {/* Lifetime Subscription Upgrade Modal */}
      <SubscriptionUpgradeModal
        open={showUpgradeModal}
        blockingMode={false}
        profile={cloudProfile!}
        appConfig={appConfig}
        onClose={() => setShowUpgradeModal(false)}
        onUpgraded={async () => {
          if (firebaseUser) {
            await syncWithCloud(firebaseUser, false);
          }
        }}
        onNotify={notify}
        onLogout={handleLogout}
      />

      {/* In-App Update Notification Modal */}
      <AppUpdateModal
        open={showAppUpdateModal}
        appConfig={appConfig}
        isAdmin={isAdmin}
        onDismiss={() =>
          setDismissedUpdateVersion(appConfig.latestAppVersion.trim() || installedVersion)
        }
      />

      {/* Full Due Settlement Celebration Overlay */}
      <CelebrationOverlay
        info={celebrationInfo}
        onClose={() => setCelebrationInfo(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}
