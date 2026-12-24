export const CURRENT_APP_VERSION = '2.4.0';
export const SEMVER_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+$/;

/**
 * Compares two X.Y.Z semantic version strings.
 * Returns 1 if a > b, -1 if a < b, 0 if equal or invalid.
 */
export function compareSemver(a?: string | null, b?: string | null): number {
  const cleanA = (a ?? '').trim();
  const cleanB = (b ?? '').trim();
  if (!SEMVER_PATTERN.test(cleanA) || !SEMVER_PATTERN.test(cleanB)) {
    return 0;
  }
  const partsA = cleanA.split('.').map(Number);
  const partsB = cleanB.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (partsA[i] > partsB[i]) return 1;
    if (partsA[i] < partsB[i]) return -1;
  }
  return 0;
}

/**
 * Returns the active installed app version, checking Android's OTA version
 * override when running inside the HisabBondhu APK.
 */
export function getEffectiveAppVersion(): string {
  if (typeof window !== 'undefined') {
    try {
      const bridge = (
        window as unknown as { AndroidBridge?: { getOtaVersion?: () => string } }
      ).AndroidBridge;
      const otaVer = bridge?.getOtaVersion?.()?.trim();
      if (
        otaVer &&
        SEMVER_PATTERN.test(otaVer) &&
        compareSemver(otaVer, CURRENT_APP_VERSION) > 0
      ) {
        return otaVer;
      }
    } catch {
      // Ignore bridge errors
    }
  }
  return CURRENT_APP_VERSION;
}

export function isUpdateAvailable(
  latestVersion?: string | null,
  currentVersion: string = getEffectiveAppVersion()
): boolean {
  return compareSemver(latestVersion, currentVersion) > 0;
}

export function isOtaZipUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim().toLowerCase();
  if (!clean.startsWith('https://') && !clean.startsWith('http://')) return false;
  return /\.zip([?#]|$)/.test(clean) || clean.includes('hisabbondhu-ota');
}

export function isApkDownloadUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const clean = url.trim().toLowerCase();
  if (!clean.startsWith('https://') && !clean.startsWith('http://')) return false;
  return /\.apk([?#]|$)/.test(clean);
}
