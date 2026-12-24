import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  ArrowLeft,
  BookOpenCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { auth, googleProvider } from '../firebase/config';
import { useLanguage } from '../utils/i18n';

interface AuthGateViewProps {
  currentUser: User | null;
  accountBlocked?: boolean;
  syncingProfile?: boolean;
  onVerifiedRefresh: () => Promise<void>;
}

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  currentUser,
  accountBlocked,
  syncingProfile = false,
  onVerifiedRefresh,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // If user is signed in but account is blocked by Admin
  if (currentUser && accountBlocked) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--surface-card)] border border-[var(--due-border)] rounded-3xl p-7 text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-[var(--due-soft)] border border-[var(--due-border)] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7 text-[var(--due-text)]" />
          </div>
          <h1 className="text-xl font-bold text-[var(--text-main)]">
            {t('অ্যাকাউন্ট স্থগিত করা হয়েছে', 'Account Suspended')}
          </h1>
          <p className="text-sm text-[var(--text-body)] leading-relaxed">
            {t(
              `আপনার অ্যাকাউন্ট (${currentUser.email}) বর্তমানে অ্যাডমিন কর্তৃক স্থগিত রয়েছে। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।`,
              `Your account (${currentUser.email}) is currently suspended by the admin. Please contact support.`
            )}
          </p>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full h-12 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-main)] flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" /> {t('লগআউট করুন', 'Log Out')}
          </button>
        </div>
      </div>
    );
  }

  // If user signed up with Email/Password and hasn't verified email yet
  if (currentUser && !currentUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-7 text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn-border)] flex items-center justify-center mx-auto">
            <Mail className="w-7 h-7 text-[var(--warn-text)]" />
          </div>
          <h1 className="text-xl font-bold text-[var(--text-main)]">
            {t('ইমেইল ভেরিফাই করুন', 'Verify Your Email')}
          </h1>
          <p className="text-sm text-[var(--text-body)] leading-relaxed">
            {t('আপনার ', 'A verification link has been sent to ')}
            <span className="text-[var(--text-main)] font-semibold">{currentUser.email}</span>
            {t(
              ' ঠিকানায় একটি ভেরিফিকেশন লিংক পাঠানো হয়েছে। লিংকে ক্লিক করে নিচের বাটনে চাপ দিন।',
              '. Click the link in your email and tap the button below.'
            )}
          </p>
          {infoMsg && (
            <div className="p-3 rounded-xl bg-[var(--paid-soft)] border border-[var(--paid-border)] text-xs text-[var(--paid-text)]">
              {infoMsg}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
              {error}
            </div>
          )}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await currentUser.reload();
                  const refreshedUser = auth.currentUser;
                  if (refreshedUser?.emailVerified) {
                    await refreshedUser.getIdToken(true);
                    await onVerifiedRefresh();
                  } else {
                    setError(
                      t(
                        'এখনো ভেরিফিকেশন সম্পন্ন হয়নি। Gmail-এর Inbox বা Spam ফোল্ডারে আসা লিংকে ক্লিক করে তারপর এই বাটনে চাপুন।',
                        'Not verified yet. Open the link in your Inbox or Spam folder and tap this button again.'
                      )
                    );
                  }
                } catch {
                  setError(
                    t(
                      'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
                      'Check your internet connection and try again.'
                    )
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" />{' '}
              {t('ভেরিফাই করেছি, প্রবেশ করুন', 'I Have Verified, Continue')}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await sendEmailVerification(currentUser);
                  setInfoMsg(
                    t('পুনরায় ভেরিফিকেশন ইমেইল পাঠানো হয়েছে।', 'Verification email sent again.')
                  );
                } catch {
                  setError(
                    t(
                      'ইমেইল পাঠাতে কিছুক্ষণ পর আবার চেষ্টা করুন।',
                      'Please wait a moment before requesting another email.'
                    )
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full h-11 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-body)] hover:text-[var(--text-main)] cursor-pointer transition-colors"
            >
              {t('আবার ভেরিফিকেশন লিংক পাঠান', 'Resend Verification Link')}
            </button>

            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              {t('অন্য অ্যাকাউন্ট দিয়ে লগইন করুন', 'Sign in with another account')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // If user IS signed in and verified, wait quietly while profile syncs on first login,
  // or show retry button only if sync failed/offline.
  if (currentUser && currentUser.emailVerified) {
    if (syncingProfile) {
      return <div className="min-h-screen bg-[var(--surface-canvas)]" />;
    }
    return (
      <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-7 text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-[var(--paid-soft)] border border-[var(--paid-border)] flex items-center justify-center mx-auto">
            <RefreshCw className="w-7 h-7 text-[var(--paid-text)]" />
          </div>
          <h1 className="text-xl font-bold text-[var(--text-main)]">
            {t('ক্লাউড প্রোফাইল সংযোগ প্রয়োজন', 'Cloud Profile Sync Required')}
          </h1>
          <p className="text-sm text-[var(--text-body)] leading-relaxed">
            {t('আপনার ', 'Your account ')}
            <span className="text-[var(--text-main)] font-semibold">{currentUser.email}</span>
            {t(
              ' অ্যাকাউন্ট লগইন আছে। প্রথমবার তথ্য লোড করতে ইন্টারনেট চালু রেখে নিচের বাটনে চাপ দিন।',
              ' is signed in. Turn on internet to load your cloud data for the first time and tap below.'
            )}
          </p>
          {error && (
            <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
              {error}
            </div>
          )}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await currentUser.getIdToken(true);
                  await onVerifiedRefresh();
                } catch {
                  setError(
                    t(
                      'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
                      'Check your internet connection and try again.'
                    )
                  );
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4" /> {t('পুনরায় চেষ্টা করুন', 'Retry Sync')}
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="w-full py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              {t('অন্য অ্যাকাউন্ট দিয়ে লগইন করুন', 'Sign in with another account')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('popup-closed-by-user')) {
        setError(t('Google সাইন-ইন পপআপ বন্ধ করা হয়েছে।', 'Google sign-in popup was closed.'));
      } else if (msg.includes('unauthorized-domain') || msg.includes('operation-not-supported')) {
        setError(
          t(
            'অ্যাপ থেকে লগইন করতে নিচের ইমেইল ও পাসওয়ার্ড ব্যবহার করুন।',
            'Please use email and password below to sign in from the app.'
          )
        );
      } else {
        setError(
          t(
            'Google দিয়ে লগইন সম্পন্ন হয়নি। নিচের ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন।',
            'Google sign-in failed. Please sign in using email and password below.'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(t('সঠিক ইমেইল ঠিকানা লিখুন।', 'Enter a valid email address.'));
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg(
          t(
            'পাসওয়ার্ড রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার চেক করে নতুন পাসওয়ার্ড সেট করুন।',
            'Password reset link sent to your email. Check Inbox or Spam to set a new password.'
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('user-not-found')) {
          setError(
            t('এই ইমেইল দিয়ে কোনো অ্যাকাউন্ট পাওয়া যায়নি।', 'No account found with this email.')
          );
        } else if (msg.includes('too-many-requests')) {
          setError(
            t(
              'অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।',
              'Too many attempts. Please try again later.'
            )
          );
        } else {
          setError(
            t(
              'রিসেট ইমেইল পাঠানো যায়নি। ইমেইল যাচাই করে আবার চেষ্টা করুন।',
              'Could not send reset email. Check the address and try again.'
            )
          );
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError(t('ইমেইল ও পাসওয়ার্ড লিখুন।', 'Enter email and password.'));
      return;
    }
    if (password.length < 6) {
      setError(
        t('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.')
      );
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        if (!name.trim()) {
          setError(t('আপনার নাম বা দোকানের নাম লিখুন।', 'Enter your name or shop name.'));
          setBusy(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user);
        setInfoMsg(
          t(
            'অ্যাকাউন্ট তৈরি হয়েছে! ইমেইলে পাঠানো লিংকে ক্লিক করে ভেরিফাই করুন।',
            'Account created! Click the verification link sent to your email.'
          )
        );
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        const isApk =
          typeof window !== 'undefined' &&
          (window.location.hostname === 'appassets.androidplatform.net' ||
            Boolean((window as unknown as { AndroidBridge?: unknown }).AndroidBridge));
        setError(
          isApk
            ? t(
                'ইমেইল/পাসওয়ার্ড লগইন চালু করতে Firebase Console > Authentication > Sign-in method থেকে Email/Password চালু (Enable) করুন।',
                'Enable Email/Password in Firebase Console > Authentication > Sign-in method.'
              )
            : t(
                'ইমেইল/পাসওয়ার্ড লগইন চালু করতে Firebase Console > Authentication > Sign-in method থেকে Email/Password Enable করুন। আপাতত উপরের Google বাটন দিয়ে সরাসরি প্রবেশ করতে পারবেন।',
                'Enable Email/Password in Firebase Console > Authentication > Sign-in method, or sign in with Google above.'
              )
        );
      } else if (msg.includes('email-already-in-use')) {
        setError(
          t(
            'এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা আছে। "লগইন করুন" ট্যাবে গিয়ে লগইন করুন (পাসওয়ার্ড জানা না থাকলে "পাসওয়ার্ড ভুলে গেছেন?" ব্যবহার করুন)।',
            'An account already exists with this email. Switch to Sign In or use Forgot Password.'
          )
        );
      } else if (
        msg.includes('invalid-credential') ||
        msg.includes('wrong-password') ||
        msg.includes('user-not-found')
      ) {
        setError(
          t(
            'ইমেইল বা পাসওয়ার্ড সঠিক নয়। আগে Google দিয়ে খুলে থাকলে বা পাসওয়ার্ড ভুলে গেলে নিচের "পাসওয়ার্ড ভুলে গেছেন?" থেকে পাসওয়ার্ড সেট করুন।',
            'Invalid email or password. Use "Forgot Password?" below if needed.'
          )
        );
      } else if (msg.includes('too-many-requests')) {
        setError(
          t(
            'নিরাপত্তার জন্য কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।',
            'Too many attempts. Please wait a bit and try again.'
          )
        );
      } else {
        setError(
          t(
            'লগইন করা যায়নি। তথ্য যাচাই করে আবার চেষ্টা করুন।',
            'Sign in failed. Please check your credentials and try again.'
          )
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 relative">
        {/* Language Quick Toggle */}
        <div className="flex justify-end">
          <div className="inline-flex rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                lang === 'bn'
                  ? 'bg-[var(--paid-bg)] text-[var(--paid-on-bg)]'
                  : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                lang === 'en'
                  ? 'bg-[var(--paid-bg)] text-[var(--paid-on-bg)]'
                  : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center text-center -mt-2">
          <img
            src="/app-logo.png"
            alt={t('হিসাব বন্ধু', 'HisabBondhu')}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl object-cover shadow-lg border border-[var(--paid-border)] mb-3"
          />
          <h1 className="text-2xl font-bold text-[var(--text-main)]">
            {t('হিসাব বন্ধু', 'HisabBondhu')}
          </h1>
          <p className="text-xs text-[var(--text-body)] mt-1">
            {t(
              'সহজ হিসাব, বিশ্বস্ত সঙ্গী — যেকোনো ফোন থেকে লগইন করে সব হিসাব ফিরে পান',
              'Easy Ledger, Trusted Companion — Sign in from any phone to sync your records'
            )}
          </p>
        </div>

        {typeof window !== 'undefined' &&
        (window.location.hostname === 'appassets.androidplatform.net' ||
          Boolean((window as unknown as { AndroidBridge?: unknown }).AndroidBridge)) ? (
          <div className="rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-body)] leading-relaxed text-center">
            {t(
              'ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন। আগে Google দিয়ে খুলে থাকলে ',
              'Sign in with email and password. If you signed up with Google earlier, use '
            )}
            <span className="text-[var(--accent-text)] font-semibold">
              {t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot Password?')}
            </span>
            {t(' থেকে পাসওয়ার্ড সেট করে নিন।', ' to set a password.')}
          </div>
        ) : (
          <>
            {/* Google One-Tap Sign-In */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={busy}
              className="w-full h-12 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] disabled:opacity-50 text-[var(--text-main)] font-bold text-sm flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span>{t('Google দিয়ে প্রবেশ করুন', 'Continue with Google')}</span>
            </button>

            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <div className="h-px flex-1 bg-[var(--border-subtle)]" />
              <span>{t('অথবা ইমেইল ও পাসওয়ার্ড', 'Or email & password')}</span>
              <div className="h-px flex-1 bg-[var(--border-subtle)]" />
            </div>
          </>
        )}

        {/* Login / Signup Switch (hidden during password reset) */}
        {mode !== 'reset' ? (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfoMsg('');
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[var(--surface-card)] text-[var(--accent-text)] shadow-sm'
                  : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              {t('লগইন করুন', 'Sign In')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setInfoMsg('');
              }}
              className={`py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-[var(--surface-card)] text-[var(--accent-text)] shadow-sm'
                  : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              {t('নতুন অ্যাকাউন্ট', 'Create Account')}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--accent-text)]">
              <KeyRound className="w-4 h-4" />
              {t('পাসওয়ার্ড রিসেট', 'Reset Password')}
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfoMsg('');
              }}
              className="text-xs text-[var(--text-body)] hover:text-[var(--text-main)] flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> {t('ফিরে যান', 'Back')}
            </button>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)] leading-relaxed">
            {error}
          </div>
        )}
        {infoMsg && (
          <div className="p-3 rounded-xl bg-[var(--paid-soft)] border border-[var(--paid-border)] text-xs text-[var(--paid-text)] leading-relaxed">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleEmailAuth} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('আপনার নাম / দোকান', 'Your Name / Shop')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('যেমন: সেলিম স্টোর', 'e.g. Selim Store')}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#00D084]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-[var(--text-body)] mb-1">
              {t('জিমেইল / ইমেইল', 'Email Address')}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#00D084]"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-[var(--text-body)]">{t('পাসওয়ার্ড', 'Password')}</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setInfoMsg('');
                    }}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                  >
                    {t('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot Password?')}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('কমপক্ষে ৬ অক্ষর', 'Minimum 6 characters')}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-10 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#00D084]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={
                    showPassword
                      ? t('পাসওয়ার্ড লুকান', 'Hide password')
                      : t('পাসওয়ার্ড দেখুন', 'Show password')
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] disabled:opacity-50 text-sm font-bold text-[var(--paid-on-bg)] cursor-pointer transition-colors"
          >
            {busy
              ? t('অপেক্ষা করুন...', 'Please wait...')
              : mode === 'reset'
              ? t('পাসওয়ার্ড রিসেট লিংক পাঠান', 'Send Reset Link')
              : mode === 'login'
              ? t('ইমেইল দিয়ে লগইন', 'Sign In with Email')
              : t('অ্যাকাউন্ট তৈরি করুন', 'Create Account')}
          </button>
        </form>
      </div>
    </div>
  );
};
