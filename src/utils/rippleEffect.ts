const RIPPLE_DURATION_MS = 680;

type RippleTone = 'due' | 'paid' | 'advance' | 'warn' | 'soft';

interface ToneColors {
  fill: string;
  edge: string;
}

function getToneColors(tone: RippleTone): ToneColors {
  const isDark = document.documentElement.classList.contains('dark');
  switch (tone) {
    case 'due':
      return isDark
        ? { fill: 'rgba(255, 107, 107, 0.34)', edge: 'rgba(255, 118, 118, 0.96)' }
        : { fill: 'rgba(220, 38, 38, 0.16)', edge: 'rgba(220, 38, 38, 0.80)' };
    case 'paid':
      return isDark
        ? { fill: 'rgba(53, 230, 160, 0.32)', edge: 'rgba(53, 230, 160, 0.96)' }
        : { fill: 'rgba(8, 127, 82, 0.16)', edge: 'rgba(8, 127, 82, 0.80)' };
    case 'advance':
      return isDark
        ? { fill: 'rgba(96, 165, 250, 0.32)', edge: 'rgba(96, 165, 250, 0.96)' }
        : { fill: 'rgba(29, 78, 216, 0.16)', edge: 'rgba(29, 78, 216, 0.80)' };
    case 'warn':
      return isDark
        ? { fill: 'rgba(255, 183, 77, 0.32)', edge: 'rgba(255, 196, 105, 0.96)' }
        : { fill: 'rgba(217, 119, 6, 0.16)', edge: 'rgba(217, 119, 6, 0.80)' };
    default:
      return isDark
        ? { fill: 'rgba(226, 252, 241, 0.18)', edge: 'rgba(134, 239, 172, 0.72)' }
        : { fill: 'rgba(11, 26, 19, 0.08)', edge: 'rgba(8, 127, 82, 0.50)' };
  }
}

function inferTone(host: HTMLElement): RippleTone {
  const explicit = host.getAttribute('data-ripple');
  if (
    explicit === 'due' ||
    explicit === 'paid' ||
    explicit === 'advance' ||
    explicit === 'warn' ||
    explicit === 'soft'
  ) {
    return explicit;
  }

  const cls = typeof host.className === 'string' ? host.className : '';
  if (
    cls.includes('--due-') ||
    cls.includes('EF5350') ||
    cls.includes('FF6B6B') ||
    cls.includes('FF5252') ||
    cls.includes('B91C1C') ||
    cls.includes('red-') ||
    cls.includes('rose-')
  ) {
    return 'due';
  }
  if (
    cls.includes('--warn-') ||
    cls.includes('FFB74D') ||
    cls.includes('amber-') ||
    cls.includes('orange-')
  ) {
    return 'warn';
  }
  if (
    cls.includes('--advance-') ||
    cls.includes('60A5FA') ||
    cls.includes('3B82F6') ||
    cls.includes('42A5F5') ||
    cls.includes('blue-') ||
    cls.includes('sky-')
  ) {
    return 'advance';
  }
  if (
    cls.includes('--paid-') ||
    cls.includes('--accent-text') ||
    cls.includes('00D084') ||
    cls.includes('35E6A0') ||
    cls.includes('087F52') ||
    cls.includes('emerald-') ||
    cls.includes('green-')
  ) {
    return 'paid';
  }
  return 'soft';
}

/**
 * Installs a single lightweight delegated pointerdown listener that spawns:
 * 1) A feathered surface light wave radiating from the exact touch coordinate
 *    inside a non-invasive clipped overlay (never mutating host overflow).
 * 2) A matching 2px luminous wave that physically sweeps outward along all 4
 *    borders of the card/button from the exact tap point.
 *
 * Topic colors are chosen explicitly via `data-ripple` or inferred automatically
 * from semantic classes. Respects `prefers-reduced-motion`.
 */
export function initGlobalTouchRipple(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('input, textarea, select, [data-no-ripple]')) return;

    const host = target.closest(
      '[data-ripple], .press-card, .press-btn, button, a[href], [role="button"]'
    ) as HTMLElement | null;
    if (!host) return;
    if (
      host.hasAttribute('data-no-ripple') ||
      host.hasAttribute('disabled') ||
      host.getAttribute('aria-disabled') === 'true'
    ) {
      return;
    }

    const rect = host.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;

    const computed = window.getComputedStyle(host);
    if (computed.position === 'static') {
      host.style.position = 'relative';
    }

    const tapX = event.clientX - rect.left;
    const tapY = event.clientY - rect.top;
    const farX = Math.max(tapX, rect.width - tapX);
    const farY = Math.max(tapY, rect.height - tapY);
    const radius = Math.hypot(farX, farY) * 1.15;
    const size = radius * 2;
    const borderRadius = computed.borderRadius || 'inherit';

    const colors = getToneColors(inferTone(host));

    // Layer 1: Clipped container + feathered radial surface light wave
    const clip = document.createElement('span');
    clip.className = 'hb-ripple-clip';
    clip.setAttribute('aria-hidden', 'true');
    clip.style.borderRadius = borderRadius;

    const wave = document.createElement('span');
    wave.className = 'hb-ripple-dot';
    wave.style.width = `${size}px`;
    wave.style.height = `${size}px`;
    wave.style.left = `${tapX - radius}px`;
    wave.style.top = `${tapY - radius}px`;
    wave.style.setProperty('--ripple-color', colors.fill);
    clip.appendChild(wave);

    // Layer 2: 2px border-masked container + expanding luminous edge sweep
    const borderGlow = document.createElement('span');
    borderGlow.className = 'hb-ripple-border';
    borderGlow.setAttribute('aria-hidden', 'true');
    borderGlow.style.borderRadius = borderRadius;

    const edgeWave = document.createElement('span');
    edgeWave.className = 'hb-ripple-edge-wave';
    edgeWave.style.width = `${size}px`;
    edgeWave.style.height = `${size}px`;
    edgeWave.style.left = `${tapX - radius}px`;
    edgeWave.style.top = `${tapY - radius}px`;
    edgeWave.style.setProperty('--ripple-edge-color', colors.edge);
    borderGlow.appendChild(edgeWave);

    host.appendChild(clip);
    host.appendChild(borderGlow);

    window.setTimeout(() => {
      clip.remove();
      borderGlow.remove();
    }, RIPPLE_DURATION_MS);
  };

  document.addEventListener('pointerdown', onPointerDown, { passive: true });
  return () => {
    document.removeEventListener('pointerdown', onPointerDown);
  };
}
