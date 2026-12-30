/**
 * Sound effects + synthesized accessibility tones.
 *
 * The three sounds are the ones ripped out of the Chrome offline page in
 * phase 1 and copied next to the bundle as Ogg Vorbis, MP3 and M4A. Each sound
 * lists the formats in preference order; the browser picks the first one it
 * reports it can play (Ogg first, then MP3, then M4A). HTMLAudioElement clones
 * are used (no WebAudio decoding), so everything works from file://.
 *
 * Obstacle audio cues (off by default) are short WebAudio beeps: a high rising
 * blip means "jump", a low falling blip means "duck", panned left / right by
 * the road the obstacle is on. They never touch the HTMLAudio elements, so
 * the original sound effects are unaffected.
 */
const SOUND_FILES = {
  jump: [
    ["assets/sounds/button-press.ogg", 'audio/ogg; codecs="vorbis"'],
    ["assets/sounds/button-press.mp3", "audio/mpeg"],
    ["assets/sounds/button-press.m4a", "audio/mp4"],
  ],
  hit: [
    ["assets/sounds/hit.ogg", 'audio/ogg; codecs="vorbis"'],
    ["assets/sounds/hit.mp3", "audio/mpeg"],
    ["assets/sounds/hit.m4a", "audio/mp4"],
  ],
  score: [
    ["assets/sounds/score-reached.ogg", 'audio/ogg; codecs="vorbis"'],
    ["assets/sounds/score-reached.mp3", "audio/mpeg"],
    ["assets/sounds/score-reached.m4a", "audio/mp4"],
  ],
};

/** Pick the first source the browser can play; prefer MP3 if it cannot tell. */
export function pickSoundSource(candidates) {
  if (!candidates || !candidates.length) return "";
  let probe = null;
  try {
    if (typeof document !== "undefined") probe = document.createElement("audio");
  } catch {
    probe = null;
  }
  if (probe && typeof probe.canPlayType === "function") {
    for (const [src, type] of candidates) {
      let support = "";
      try {
        support = probe.canPlayType(type);
      } catch {
        support = "";
      }
      if (support === "probably" || support === "maybe") return src;
    }
  }
  const mp3 = candidates.find(([src]) => /\.mp3$/i.test(src));
  return (mp3 || candidates[0])[0];
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

const CUE_SPECS = {
  jump: { type: "square", from: 880, to: 1320, duration: 0.1, peak: 0.22 },
  duck: { type: "triangle", from: 300, to: 200, duration: 0.18, peak: 0.3 },
  left: { type: "sine", from: 560, to: 460, duration: 0.07, peak: 0.12 },
  right: { type: "sine", from: 560, to: 680, duration: 0.07, peak: 0.12 },
  describe: { type: "sine", from: 700, to: 700, duration: 0.05, peak: 0.1 },
};

export class AudioKit {
  constructor() {
    this.muted = false;
    this.volume = 1; // master volume 0..1 (from the accessibility settings)
    this.templates = {};
    for (const [name, candidates] of Object.entries(SOUND_FILES)) {
      const audio = new Audio();
      audio.preload = "auto";
      audio.src = pickSoundSource(candidates);
      this.templates[name] = audio;
    }
    this.cueContext = null;
    this.cueCount = 0;
  }

  /** Play a sound effect by name. `volume` is 0..1. */
  play(name, volume = 1) {
    if (this.muted) return;
    const template = this.templates[name];
    if (!template) return;
    const level = clamp01(volume * this.volume);
    if (level <= 0) return;
    try {
      // cloneNode() gives an independent playback element so rapid repeats overlap
      const node = template.cloneNode(true);
      node.volume = level;
      const promise = node.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => {});
    } catch {
      /* audio is a nice-to-have; never let it break the game */
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
  }

  /** Master volume 0..1. Applies to both the Ogg effects and the cue tones. */
  setVolume(volume) {
    this.volume = clamp01(Number.isFinite(volume) ? volume : 1);
  }

  ensureCueContext() {
    if (this.cueContext) return this.cueContext;
    try {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      this.cueContext = new Ctor();
    } catch {
      this.cueContext = null;
    }
    return this.cueContext;
  }

  /**
   * Play a synthesized cue tone.
   * @param {"jump"|"duck"|"left"|"right"|"describe"} kind
   * @param {number} pan -1 (left) .. 1 (right)
   * @param {number} gain 0..1 relative loudness
   */
  cue(kind, pan = 0, gain = 1) {
    if (this.muted) return false;
    const spec = CUE_SPECS[kind];
    if (!spec) return false;
    const level = clamp01(spec.peak * gain * this.volume);
    if (level <= 0.001) return false;
    const ctx = this.ensureCueContext();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        const resumed = ctx.resume();
        if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
      }
      const t0 = ctx.currentTime + 0.01;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = spec.type;
      osc.frequency.setValueAtTime(spec.from, t0);
      if (spec.to !== spec.from) osc.frequency.exponentialRampToValueAtTime(spec.to, t0 + spec.duration);
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(level, t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + spec.duration);
      let node = osc;
      if (typeof ctx.createStereoPanner === "function") {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t0);
        node.connect(panner);
        node = panner;
      }
      node.connect(env);
      env.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + spec.duration + 0.03);
      this.cueCount++;
    } catch {
      /* cues are optional; ignore WebAudio failures */
    }
    return true;
  }
}
