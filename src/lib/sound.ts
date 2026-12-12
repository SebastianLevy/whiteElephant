/**
 * The freeze chime (sound is off by default; callers check prefs.sound).
 * The AudioContext is created lazily on the first chime, never at import time.
 */

const PARTIALS: ReadonlyArray<{ freq: number; gain: number }> = [
  { freq: 880, gain: 0.6 },
  { freq: 1320, gain: 0.4 },
];
const PEAK_GAIN = 0.08;
const ATTACK_S = 0.01;
const DECAY_S = 0.6;

type AudioContextCtor = new () => AudioContext;

let ctx: AudioContext | null = null;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Browsers block audio before the first user gesture; don't even try until then. */
function hasUserGesture(): boolean {
  if (typeof navigator === 'undefined') return false;
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return activation ? activation.hasBeenActive : true;
}

function getContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = audioContextCtor();
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Sine partials at 880 and 1320 Hz, 600ms decay, peak gain 0.08. Silent until a user gesture. */
export function playChime(): void {
  if (!hasUserGesture()) return;
  const ac = getContext();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') void ac.resume().catch(() => {});
    const t0 = ac.currentTime;
    const master = ac.createGain();
    master.gain.setValueAtTime(0.0001, t0);
    master.gain.exponentialRampToValueAtTime(PEAK_GAIN, t0 + ATTACK_S);
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + ATTACK_S + DECAY_S);
    master.connect(ac.destination);
    for (const p of PARTIALS) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, t0);
      g.gain.setValueAtTime(p.gain, t0);
      osc.connect(g);
      g.connect(master);
      osc.start(t0);
      osc.stop(t0 + ATTACK_S + DECAY_S + 0.05);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    }
    setTimeout(() => master.disconnect(), (ATTACK_S + DECAY_S + 0.1) * 1000);
  } catch {
    // Audio is decorative; never let it break the game.
  }
}
