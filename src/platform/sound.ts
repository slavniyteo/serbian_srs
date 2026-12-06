/**
 * Lightweight Web Audio synthesizer for tactile UI feedback (correct, wrong, lesson complete).
 * Requires zero external audio assets and degrades gracefully when Web Audio is unavailable.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export function playFeedbackSound(kind: 'correct' | 'wrong' | 'complete', enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (kind === 'correct') {
    playTone(ctx, 587.33, 0, 0.11, 'sine', 0.12); // D5
    playTone(ctx, 880, 0.075, 0.16, 'triangle', 0.12); // A5
  } else if (kind === 'wrong') {
    playTone(ctx, 311.13, 0, 0.12, 'triangle', 0.11); // D#4
    playTone(ctx, 233.08, 0.09, 0.18, 'triangle', 0.11); // A#3
  } else {
    playTone(ctx, 523.25, 0, 0.12, 'triangle', 0.11); // C5
    playTone(ctx, 659.25, 0.09, 0.12, 'triangle', 0.11); // E5
    playTone(ctx, 783.99, 0.18, 0.24, 'triangle', 0.13); // G5
  }
}
