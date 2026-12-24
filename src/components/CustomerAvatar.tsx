import React from 'react';
import { isSafeAvatarDataUrl } from '../utils/imageUpload';

interface CustomerAvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

const AVATAR_STYLES = [
  'bg-[#00D084]/15 text-[#056844] dark:text-[#35E6A0] border-[#00D084]/35',
  'bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#60A5FA] border-[#3B82F6]/35',
  'bg-[#F59E0B]/15 text-[#9A6008] dark:text-[#FBBF24] border-[#F59E0B]/35',
  'bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#4DB6AC] border-[#14B8A6]/35',
  'bg-[#22C55E]/15 text-[#15803D] dark:text-[#86EFAC] border-[#22C55E]/35',
];

function getInitial(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'ক';
  const chars = Array.from(cleaned);
  return (chars[0] || 'ক').toUpperCase();
}

function getPaletteClass(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_STYLES[hash % AVATAR_STYLES.length];
}

export const CustomerAvatar: React.FC<CustomerAvatarProps> = ({
  name,
  photoUrl,
  size = 'md',
}) => {
  const initial = getInitial(name);
  const colorClass = getPaletteClass(name || 'customer');

  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 text-sm rounded-xl'
      : size === 'lg'
      ? 'w-14 h-14 text-lg rounded-2xl'
      : 'w-11 h-11 text-base rounded-2xl';

  if (isSafeAvatarDataUrl(photoUrl)) {
    return (
      <img
        src={photoUrl}
        alt={name || 'প্রোফাইল ছবি'}
        className={`${sizeClass} object-cover border border-[var(--border-subtle)] shrink-0 select-none bg-[var(--surface-sub)]`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} ${colorClass} border font-bold flex items-center justify-center shrink-0 select-none`}
    >
      {initial}
    </div>
  );
};
