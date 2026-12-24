const MUTE_KEY = 'matchup_mahjong_sound_muted_v1';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function isMahjongSoundMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setMahjongSoundMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number,
  delaySec = 0,
  endFreq?: number
): void {
  if (isMahjongSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** Crisp wooden mahjong tile clack on discard */
export function playTileDiscardSound(): void {
  playTone(640, 0.065, 'triangle', 0.16, 0, 220);
  playTone(1420, 0.035, 'sine', 0.07, 0.004, 820);
}

/** Soft tile draw rustle */
export function playTileDrawSound(): void {
  playTone(420, 0.045, 'sine', 0.07, 0, 560);
}

/** Distinct call-out chime when a player melds Pong / Chow / Kong */
export function playMeldCallSound(kind: 'chow' | 'pong' | 'kong'): void {
  if (kind === 'kong') {
    playTone(523.25, 0.08, 'triangle', 0.15, 0);
    playTone(783.99, 0.09, 'triangle', 0.15, 0.06);
    playTone(1046.5, 0.14, 'sine', 0.13, 0.12);
    return;
  }
  if (kind === 'pong') {
    playTone(493.88, 0.08, 'triangle', 0.14, 0);
    playTone(739.99, 0.12, 'triangle', 0.13, 0.06);
    return;
  }
  playTone(440, 0.07, 'sine', 0.12, 0);
  playTone(587.33, 0.1, 'sine', 0.11, 0.055);
}

/** Light sparkling chime when exposing a Flower / Season bonus tile */
export function playFlowerSound(): void {
  playTone(880, 0.07, 'sine', 0.09, 0);
  playTone(1174.66, 0.09, 'sine', 0.08, 0.055);
}

/** Call alert chime (Pong / Kong / Chow / Claim prompt) */
export function playCallPromptSound(): void {
  playTone(587.33, 0.1, 'sine', 0.12, 0);
  playTone(880, 0.14, 'sine', 0.12, 0.08);
}

/** Victory fanfare on Hu (Win) */
export function playWinFanfareSound(): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    playTone(n, 0.22, 'triangle', 0.14, idx * 0.09);
  });
}

/** Instant bonus payout chime */
export function playInstantBonusSound(): void {
  playTone(740, 0.09, 'sine', 0.1, 0);
  playTone(987.77, 0.13, 'sine', 0.11, 0.07);
}

/** Soft chat bubble ping for incoming room messages */
export function playChatMessageSound(): void {
  playTone(698.46, 0.055, 'sine', 0.08, 0, 880);
}
