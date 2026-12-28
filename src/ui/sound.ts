// Sound effects, synthesised with the Web Audio API: no audio files to ship.
// Every sound is a few oscillators and filtered noise bursts with envelopes.

import { readStored, writeStored } from './storage';

export type SoundName =
  | 'select'
  | 'move'
  | 'airdrop'
  | 'attack'
  | 'hit'
  | 'capture'
  | 'repulse'
  | 'bridge'
  | 'dice'
  | 'day'
  | 'turnRU'
  | 'turnUA'
  | 'victory'
  | 'defeat'
  | 'error'
  // Battle screen beats.
  | 'dieLand'
  | 'rollHit'
  | 'rollMiss'
  | 'destroyed'
  | 'retreat'
  | 'fallback'
  | 'hold'
  | 'withdraw';

const MUTE_KEY = 'ukraine-wargame-muted';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readStored(MUTE_KEY) === '1';

export const isMuted = () => muted;

export function setMuted(m: boolean) {
  muted = m;
  writeStored(MUTE_KEY, m ? '1' : '0');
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
  /** Where to send the sound: the master output unless given. */
  out?: AudioNode;
}

function tone({ freq, to, type = 'sine', at = 0, dur, gain = 0.5, attack = 0.005, out }: ToneOpts) {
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
  osc.connect(g).connect(out ?? a.out);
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
  out?: AudioNode;
}

function burst({ at = 0, dur, gain = 0.6, filter = 'lowpass', freq, to, q = 0.8, attack = 0.004, out }: NoiseOpts) {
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
  src.connect(f).connect(g).connect(out ?? a.out);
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
  // The die comes to rest: a short wooden knock.
  dieLand: () => {
    burst({ dur: 0.07, gain: 0.45, filter: 'bandpass', freq: 900, q: 3, attack: 0.001 });
    tone({ freq: 180, to: 120, type: 'triangle', dur: 0.08, gain: 0.18, attack: 0.001 });
  },
  // A roll that hits: a sharp shell impact.
  rollHit: () => {
    burst({ dur: 0.45, gain: 0.6, freq: 3000, to: 90, attack: 0.001 });
    tone({ freq: 110, to: 40, dur: 0.35, gain: 0.3 });
  },
  // A roll that misses: a round whistling past.
  rollMiss: () => {
    tone({ freq: 2400, to: 900, type: 'sine', dur: 0.35, gain: 0.07, attack: 0.03 });
    burst({ at: 0.3, dur: 0.12, gain: 0.12, filter: 'highpass', freq: 2500 });
  },
  // A unit wiped out: the biggest explosion, with secondary blasts.
  destroyed: () => {
    burst({ dur: 1.3, gain: 0.9, freq: 2200, to: 45, attack: 0.002 });
    tone({ freq: 65, to: 22, dur: 1.1, gain: 0.5 });
    burst({ at: 0.25, dur: 0.5, gain: 0.35, freq: 1400, to: 100 });
    burst({ at: 0.5, dur: 0.4, gain: 0.25, freq: 1100, to: 90 });
    burst({ at: 0.2, dur: 0.9, gain: 0.12, filter: 'highpass', freq: 2800, to: 1500 });
  },
  // A unit pulls back: engines receding into the distance.
  retreat: () => {
    burst({ dur: 0.9, gain: 0.3, freq: 300, to: 90, attack: 0.03 });
    tone({ freq: 62, to: 40, type: 'sawtooth', dur: 0.9, gain: 0.07, attack: 0.03 });
    for (let i = 0; i < 5; i++) burst({ at: 0.05 + i * 0.13, dur: 0.035, gain: 0.07 - i * 0.012, filter: 'bandpass', freq: 2000, q: 6 });
  },
  // Outcome: the defender falls back but the place is not yet taken. A rising two-note call.
  fallback: () => {
    tone({ freq: 392, type: 'triangle', dur: 0.14, gain: 0.16 });
    tone({ freq: 523, type: 'triangle', at: 0.14, dur: 0.4, gain: 0.16 });
  },
  // Outcome: the line holds. A snare roll and a low, steady horn.
  hold: () => {
    for (let i = 0; i < 10; i++) burst({ at: i * 0.045, dur: 0.05, gain: 0.08 + i * 0.012, filter: 'bandpass', freq: 1800, q: 1.5, attack: 0.002 });
    burst({ at: 0.46, dur: 0.25, gain: 0.3, filter: 'bandpass', freq: 1500, q: 1.2, attack: 0.002 });
    tone({ freq: 196, type: 'sawtooth', at: 0.46, dur: 0.8, gain: 0.06, attack: 0.04 });
    tone({ freq: 294, type: 'triangle', at: 0.46, dur: 0.8, gain: 0.1, attack: 0.04 });
  },
  // Outcome: a retreat order carried out. A soft falling call.
  withdraw: () => {
    tone({ freq: 440, type: 'triangle', dur: 0.2, gain: 0.13 });
    tone({ freq: 330, type: 'triangle', at: 0.2, dur: 0.5, gain: 0.13 });
  },
  // The turn passes to a side: two low drums and a horn for Russia, a bright rising call for Ukraine.
  turnRU: () => {
    for (const at of [0, 0.16]) tone({ at, freq: 120, to: 60, dur: 0.16, gain: 0.35, attack: 0.002 });
    tone({ freq: 147, type: 'sawtooth', at: 0.3, dur: 0.45, gain: 0.07, attack: 0.03 });
  },
  turnUA: () => {
    [440, 587, 740].forEach((f, i) => tone({ freq: f, type: 'triangle', at: i * 0.12, dur: i === 2 ? 0.45 : 0.14, gain: 0.16 }));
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

/**
 * Distant gunfire under the battle screen: rifle crackle, machine-gun bursts and
 * far-off shell thumps, at random, quietly. Returns a function that fades it out.
 * Sounds already scheduled keep playing through the fade, so it never cuts off hard.
 */
export function startBattleAmbience(intensity = 1): () => void {
  const a = audio();
  if (!a) return () => {};
  const bed = a.ac.createGain();
  bed.gain.setValueAtTime(0.0001, a.ac.currentTime);
  bed.gain.exponentialRampToValueAtTime(0.55, a.ac.currentTime + 0.6);
  bed.connect(a.out);

  const shot = (at: number, gain: number) =>
    burst({ at, dur: 0.06, gain, filter: 'bandpass', freq: 1200 + Math.random() * 900, q: 1.2, attack: 0.001, out: bed });

  const tick = () => {
    if (muted) return;
    const r = Math.random();
    if (r < 0.45) {
      // A few scattered rifle shots.
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) shot(Math.random() * 0.35, 0.05 + Math.random() * 0.06);
    } else if (r < 0.7) {
      // A machine-gun burst.
      const n = 4 + Math.floor(Math.random() * 5);
      const gap = 0.06 + Math.random() * 0.02;
      for (let i = 0; i < n; i++) shot(i * gap, 0.05 + Math.random() * 0.02);
    } else {
      // A far-off shell landing.
      burst({ dur: 0.7, gain: 0.18 + Math.random() * 0.1, freq: 500, to: 60, attack: 0.01, out: bed });
      tone({ freq: 60, to: 30, dur: 0.6, gain: 0.1, out: bed });
    }
  };

  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    timer = setTimeout(() => {
      try {
        tick();
      } catch {
        // decoration only
      }
      schedule();
    }, (250 + Math.random() * 650) / Math.max(0.5, intensity));
  };
  schedule();

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    try {
      const t = a.ac.currentTime;
      bed.gain.cancelScheduledValues(t);
      bed.gain.setValueAtTime(Math.max(0.0001, bed.gain.value), t);
      bed.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
      setTimeout(() => bed.disconnect(), 2500);
    } catch {
      // decoration only
    }
  };
}
