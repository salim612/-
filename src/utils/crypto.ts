function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function generateSalt(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashSecret(secret: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export async function verifySecret(
  secret: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!secret || !salt || !expectedHash) return false;
  const computed = await hashSecret(secret, salt);
  if (computed.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

export function generateRecoveryCode(): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => charset[b % charset.length]);
  return `MBK-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.PublicKeyCredential ||
      !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

import { getCurrentLanguage } from './i18n';

function msgBiometric(bn: string, en: string): string {
  return getCurrentLanguage() === 'en' ? en : bn;
}

export async function registerBiometricCredential(
  userLabel: string
): Promise<{ ok: true; credentialId: string } | { ok: false; error: string }> {
  try {
    if (!window.PublicKeyCredential || !navigator.credentials?.create) {
      return {
        ok: false,
        error: msgBiometric(
          'এই ব্রাউজার বা ডিভাইসে বায়োমেট্রিক সুবিধা সমর্থিত নয়।',
          'Biometric authentication is not supported on this browser or device.'
        ),
      };
    }
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(userId);

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'হিসাব বন্ধু – HisabBondhu',
        },
        user: {
          id: userId,
          name: userLabel || 'owner@hisabbondhu',
          displayName: userLabel || 'HisabBondhu Owner',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return {
        ok: false,
        error: msgBiometric(
          'বায়োমেট্রিক নিবন্ধন সম্পন্ন হয়নি।',
          'Biometric registration was not completed.'
        ),
      };
    }

    const rawId = new Uint8Array(credential.rawId);
    const base64Id = btoa(String.fromCharCode(...rawId));
    return { ok: true, credentialId: base64Id };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.toLowerCase().includes('notallowed') || message.toLowerCase().includes('iframe')) {
      return {
        ok: false,
        error: msgBiometric(
          'প্রিভিউ বা ডিভাইস পারমিশনের কারণে Fingerprint চালু করা যায়নি। PIN ব্যবহার করুন।',
          'Fingerprint could not be enabled due to preview or device permission restrictions. Use PIN instead.'
        ),
      };
    }
    return {
      ok: false,
      error: msgBiometric(
        'ডিভাইসে Fingerprint পাওয়া যায়নি বা বাতিল করা হয়েছে।',
        'Fingerprint not found on device or action was cancelled.'
      ),
    };
  }
}

export async function authenticateBiometricCredential(
  credentialId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (!window.PublicKeyCredential || !navigator.credentials?.get) {
      return {
        ok: false,
        error: msgBiometric('বায়োমেট্রিক সমর্থিত নয়।', 'Biometrics not supported.'),
      };
    }
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const bin = atob(credentialId);
    const rawId = Uint8Array.from(bin, (c) => c.charCodeAt(0));

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: 'public-key', id: rawId }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) {
      return {
        ok: false,
        error: msgBiometric(
          'Fingerprint যাচাই ব্যর্থ হয়েছে।',
          'Fingerprint verification failed.'
        ),
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: msgBiometric(
        'Fingerprint যাচাই করা যায়নি। অনুগ্রহ করে PIN দিন।',
        'Could not verify Fingerprint. Please enter your PIN.'
      ),
    };
  }
}
