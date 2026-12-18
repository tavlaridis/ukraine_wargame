// Sound effects, synthesised with the Web Audio API: no audio files to ship.
// Every sound is a few oscillators and filtered noise bursts with envelopes.

export type SoundName = 'select' | 'move' | 'airdrop' | 'attack' | 'hit' | 'capture' | 'repulse' | 'bridge' | 'dice' | 'day' | 'victory' | 'defeat' | 'error';

const MUTE_KEY = 'ukraine-wargame-muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';

export const isMuted = () => muted;

export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    // private mode: keep the setting for this session only
  }
}

function audio(): { ac: AudioContext; out: GainNode } | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  // Browsers start audio suspended until the first click.
  if (ctx.state === 'suspended') void ctx.resume();
  return { ac: ctx, out: master! };
}

let noiseBuffer: AudioBuffer | null = null;
function noise(ac: AudioContext): AudioBuffer {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ac.sampleRate) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

interface ToneOpts {
  freq: number;
  to?: number;
  type?: OscillatorType;
  at?: number;
  dur: number;
  gain?: number;
  attack?: number;
}

function tone({ freq, to, type = 'sine', at = 0, dur, gain = 0.5, attack = 0.005 }: ToneOpts) {
  const a = audio();
  if (!a) return;
  const t0 = a.ac.currentTime + at;
  const osc = a.ac.createOscillator();
  const g = a.ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.out);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

interface NoiseOpts {
  at?: number;
  dur: number;
  gain?: number;
  filter?: BiquadFilterType;
  freq: number;
  to?: number;
  q?: number;
  attack?: number;
}

function burst({ at = 0, dur, gain = 0.6, filter = 'lowpass', freq, to, q = 0.8, attack = 0.004 }: NoiseOpts) {
  const a = audio();
  if (!a) return;
  const t0 = a.ac.currentTime + at;
  const src = a.ac.createBufferSource();
  src.buffer = noise(a.ac);
  const f = a.ac.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t0);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  f.Q.value = q;
  const g = a.ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(a.out);
  src.start(t0, Math.random());
  src.stop(t0 + dur + 0.05);
}

const SOUNDS: Record<SoundName, () => void> = {
  select: () => tone({ freq: 880, to: 660, type: 'triangle', dur: 0.06, gain: 0.15 }),
  error: () => {
    tone({ freq: 180, type: 'square', dur: 0.12, gain: 0.12 });
    tone({ freq: 140, type: 'square', at: 0.12, dur: 0.16, gain: 0.12 });
  },
  // Tracks and engines: a low rumble with a clank on top.
  move: () => {
    burst({ dur: 0.55, gain: 0.35, freq: 260, to: 120, attack: 0.08 });
    tone({ freq: 55, to: 48, type: 'sawtooth', dur: 0.5, gain: 0.08, attack: 0.06 });
    for (let i = 0; i < 4; i++) burst({ at: 0.06 + i * 0.1, dur: 0.04, gain: 0.08, filter: 'bandpass', freq: 2400, q: 6 });
  },
  // Helicopters: a fast chop.
  airdrop: () => {
    for (let i = 0; i < 9; i++) burst({ at: i * 0.075, dur: 0.06, gain: 0.25 - i * 0.02, freq: 500, attack: 0.002 });
  },
  // Artillery: a few distant thumps before the result.
  attack: () => {
    for (let i = 0; i < 3; i++) {
      burst({ at: i * 0.13, dur: 0.35, gain: 0.5, freq: 900, to: 80, attack: 0.002 });
      tone({ freq: 90, to: 35, at: i * 0.13, dur: 0.3, gain: 0.25 });
    }
  },
  // Steps lost: a heavier explosion.
  hit: () => {
    burst({ dur: 0.9, gain: 0.8, freq: 1800, to: 60, attack: 0.002 });
    tone({ freq: 70, to: 28, dur: 0.7, gain: 0.4 });
  },
  // A position taken: a short bugle call.
  capture: () => {
    const notes = [392, 523, 659, 784];
    notes.forEach((f, i) => tone({ freq: f, type: 'triangle', at: 0.15 + i * 0.11, dur: i === notes.length - 1 ? 0.45 : 0.12, gain: 0.18 }));
  },
  // The attack failed: a falling tone.
  repulse: () => {
    tone({ freq: 330, to: 220, type: 'triangle', at: 0.2, dur: 0.35, gain: 0.15 });
  },
  bridge: () => {
    burst({ dur: 1.2, gain: 0.9, freq: 2500, to: 50, attack: 0.002 });
    tone({ freq: 60, to: 25, dur: 1.0, gain: 0.45 });
    burst({ at: 0.3, dur: 0.8, gain: 0.2, filter: 'highpass', freq: 3000 });
  },
  // A new day: two soft bell strikes.
  day: () => {
    for (const [f, at] of [
      [659, 0],
      [494, 0.35],
    ] as const) {
      tone({ freq: f, type: 'sine', at, dur: 1.2, gain: 0.18 });
      tone({ freq: f * 2.76, type: 'sine', at, dur: 0.5, gain: 0.04 });
    }
  },
  dice: () => {
    // A die rattling on a table: a run of quick wooden clicks, slowing down.
    let t = 0;
    for (let i = 0; i < 7; i++) {
      burst({ at: t, dur: 0.035, gain: 0.35 - i * 0.03, filter: 'bandpass', freq: 2200 + Math.random() * 1400, q: 4 });
      t += 0.05 + i * 0.018;
    }
  },
  victory: () => {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => tone({ freq: f, type: 'triangle', at: i * 0.16, dur: i === notes.length - 1 ? 0.9 : 0.18, gain: 0.2 }));
  },
  defeat: () => {
    const notes = [392, 349, 311, 262];
    notes.forEach((f, i) => tone({ freq: f, type: 'triangle', at: i * 0.32, dur: 0.5, gain: 0.18 }));
  },
};

export function play(name: SoundName) {
  if (muted) return;
  try {
    SOUNDS[name]();
  } catch {
    // Audio is decoration: never let it break the game.
  }
}
