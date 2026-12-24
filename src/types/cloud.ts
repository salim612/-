import { CURRENT_APP_VERSION } from '../utils/appVersion';

export const ADMIN_OWNER_EMAIL = 'lxsalimchowdury@gmail.com';

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  shopName: string;
  phone?: string;
  photoDataUrl?: string;
  subscriptionStatus: 'free' | 'lifetime';
  accountStatus: 'active' | 'blocked';
  activatedByCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GlobalAppConfig {
  requireSubscriptionForUse: boolean;
  lifetimePriceText: string;
  paymentInstructions: string;
  adsEnabled: boolean;
  adTitle: string;
  adDescription: string;
  adCtaText: string;
  adTargetUrl: string;
  adMobBannerId: string;
  adMobInterstitialId: string;
  latestAppVersion: string;
  updateDownloadUrl: string;
  updateReleaseNotes: string;
  forceUpdate: boolean;
  updatedAt?: unknown;
}

export const DEFAULT_APP_CONFIG: GlobalAppConfig = {
  requireSubscriptionForUse: false,
  lifetimePriceText: '৳৪৯৯ (একবার / লাইফটাইম)',
  paymentInstructions:
    'bKash বা Nagad (Personal): 01XXXXXXXXX নম্বরে সেন্ড মানি করে আপনার নম্বর ও Transaction ID নিচে জমা দিন অথবা Admin থেকে Activation Key নিয়ে সক্রিয় করুন।',
  adsEnabled: true,
  adTitle: 'ব্যবসার হিসাব রাখুন আরও স্মার্টভাবে',
  adDescription:
    'ফ্রি সংস্করণে স্পনসর বিজ্ঞাপন দেখানো হচ্ছে। একবার লাইফটাইম সাবস্ক্রিপশন নিলেই সব বিজ্ঞাপন চিরতরে বন্ধ হবে।',
  adCtaText: 'লাইফটাইম আপগ্রেড',
  adTargetUrl: '',
  adMobBannerId: 'ca-app-pub-3940256099942544/6300978111',
  adMobInterstitialId: 'ca-app-pub-3940256099942544/1033173712',
  latestAppVersion: CURRENT_APP_VERSION,
  updateDownloadUrl: '',
  updateReleaseNotes: '',
  forceUpdate: false,
};

export interface ActivationCodeDoc {
  code: string;
  used: boolean;
  usedByUid: string;
  usedByEmail: string;
  createdByUid: string;
  note: string;
  createdAt?: unknown;
  usedAt?: unknown;
}

export interface SubscriptionRequestDoc {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  paymentMethod: 'bKash' | 'Nagad' | 'Rocket' | 'Bank' | 'Other';
  senderPhone: string;
  trxId: string;
  amountText: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
