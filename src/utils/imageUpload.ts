const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_DATA_URL_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/**
 * Validates that a profile photo string is strictly a small raster Base64 Data URL
 * (blocks SVG/script injection and prevents oversized Firestore payloads).
 */
export function isSafeAvatarDataUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  if (url.length > 25000) return false;
  return SAFE_DATA_URL_REGEX.test(url);
}

/**
 * Validates external URLs (only https/http allowed, blocks javascript:/data:).
 */
export function isSafeExternalUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Compresses and center-crops an uploaded image file to a 160x160 JPEG Data URL
 * guaranteed to be under 24KB for safe IndexedDB + Firestore storage.
 */
export async function compressProfilePhoto(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('শুধুমাত্র JPG, PNG বা WebP ছবি আপলোড করা যাবে।');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('ছবির সাইজ ৮ মেগাবাইটের কম হতে হবে।');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ছবিটি পড়া সম্ভব হয়নি।'));
      el.src = bitmapUrl;
    });

    const targetSize = 160;
    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('ব্রাউজার ছবি প্রসেস করতে পারেনি।');
    }

    const srcMin = Math.min(img.width, img.height);
    const sx = Math.max(0, (img.width - srcMin) / 2);
    const sy = Math.max(0, (img.height - srcMin) / 2);

    ctx.drawImage(img, sx, sy, srcMin, srcMin, 0, 0, targetSize, targetSize);

    let quality = 0.8;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 24000 && quality > 0.35) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (!isSafeAvatarDataUrl(dataUrl)) {
      throw new Error('ছবিটি আরও ছোট ফরম্যাটে নির্বাচন করুন।');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}
