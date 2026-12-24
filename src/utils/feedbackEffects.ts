let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function withRunningAudio(fn: (ctx: AudioContext) => void): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    fn(ctx);
  } else {
    void ctx.resume().then(() => {
      if (ctx.state === 'running') {
        fn(ctx);
      }
    }).catch(() => {});
  }
}

/**
 * Unlocks Web Audio on the first user interaction so sound effects play reliably
 * in mobile browsers and Android WebView (no OS permission prompt needed).
 */
export function initAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const unlock = () => {
    try {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // Ignore audio unlock errors
    }
  };
  window.addEventListener('pointerdown', unlock, { once: true, passive: true });
  window.addEventListener('keydown', unlock, { once: true, passive: true });
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}

/**
 * Explicitly unlocks AudioContext and plays a subtle confirmation chime + haptic
 * pulse when the user turns Sound & Vibration Effects ON in Settings.
 */
export function unlockAndTestSound(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 880, 0, 0.09, 0.09, 'sine');
    playTone(ctx, 1318.5, 0.07, 0.14, 0.1, 'triangle');
  });
  try {
    navigator.vibrate?.(20);
  } catch {
    // Ignore vibrate errors
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  volume = 0.14,
  type: OscillatorType = 'sine'
): void {
  const start = ctx.currentTime + startOffsetSec;
  const attack = Math.min(0.012, durationSec * 0.25);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + durationSec + 0.02);
}

/**
 * Crisp two-note coin/cash chime played when a payment (JOMA) is saved.
 */
export function playCashChime(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 1046.5, 0, 0.14, 0.14, 'triangle'); // C6
    playTone(ctx, 1567.98, 0.09, 0.24, 0.16, 'sine'); // G6
  });
  try {
    navigator.vibrate?.(30);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Uplifting celebratory chord played when a customer settles their full due to ৳0.
 */
export function playCelebrationFanfare(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 523.25, 0, 0.16, 0.12, 'triangle'); // C5
    playTone(ctx, 659.25, 0.08, 0.16, 0.12, 'triangle'); // E5
    playTone(ctx, 783.99, 0.16, 0.18, 0.14, 'triangle'); // G5
    playTone(ctx, 1046.5, 0.24, 0.38, 0.16, 'sine'); // C6
  });
  try {
    navigator.vibrate?.([35, 45, 70]);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Subtle soft click/tap played when adding a BAKI entry.
 */
export function playBakiTap(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 587.33, 0, 0.08, 0.08, 'sine'); // D5
  });
  try {
    navigator.vibrate?.(15);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Warm, gentle ascending pop played when a new customer is added.
 */
export function playCustomerAdded(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 783.99, 0, 0.1, 0.08, 'sine'); // G5
    playTone(ctx, 987.77, 0.07, 0.16, 0.09, 'sine'); // B5
  });
  try {
    navigator.vibrate?.(20);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Subtle muted low double-buzz played when an incorrect or mismatched PIN is entered.
 */
export function playPinError(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 220, 0, 0.09, 0.09, 'triangle'); // A3
    playTone(ctx, 185, 0.11, 0.12, 0.09, 'triangle'); // F#3
  });
  try {
    navigator.vibrate?.([35, 30, 35]);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Ultra-soft micro-click for PIN keypad digit taps.
 */
export function playKeypadClick(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 760, 0, 0.032, 0.045, 'sine');
  });
  try {
    navigator.vibrate?.(6);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Crisp miniature digital-POS transaction tap for calculator number digits (0-9, 00, .).
 */
export function playCalcNumberTap(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 1046.5, 0, 0.042, 0.09, 'triangle'); // C6
    playTone(ctx, 1567.98, 0.014, 0.052, 0.075, 'sine'); // G6
  });
  try {
    navigator.vibrate?.(8);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Subtle mid-tone tap for calculator arithmetic operators (+, -, ×, ÷, %).
 */
export function playCalcOperatorTap(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 698.46, 0, 0.036, 0.07, 'triangle'); // F5
    playTone(ctx, 880, 0.012, 0.045, 0.06, 'sine'); // A5
  });
  try {
    navigator.vibrate?.(10);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Soft descending tap for calculator Clear (AC) and Backspace keys.
 */
export function playCalcClearTap(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 523.25, 0, 0.036, 0.065, 'sine'); // C5
    playTone(ctx, 392.0, 0.018, 0.048, 0.055, 'sine'); // G4
  });
  try {
    navigator.vibrate?.(10);
  } catch {
    // Ignore vibrate errors
  }
}

/**
 * Crisp mini-settlement chime for calculator Equals (=) key.
 */
export function playCalcEqualsTap(): void {
  withRunningAudio((ctx) => {
    playTone(ctx, 1046.5, 0, 0.06, 0.095, 'triangle'); // C6
    playTone(ctx, 1318.51, 0.035, 0.065, 0.085, 'triangle'); // E6
    playTone(ctx, 1567.98, 0.07, 0.11, 0.1, 'sine'); // G6
  });
  try {
    navigator.vibrate?.(14);
  } catch {
    // Ignore vibrate errors
  }
}

