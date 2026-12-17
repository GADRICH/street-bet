// Tiny synthesised sound effects (no audio files). Browsers only allow sound after a click, which is fine here.
let ctx;
let enabled = localStorage.getItem("sb_sound") !== "off";
export const soundOn = () => enabled;
export const setSound = (on) => { enabled = on; localStorage.setItem("sb_sound", on ? "on" : "off"); };

const SEQ = {
  click: [[660, 0, 0.06]],
  tick: [[900, 0, 0.03, "square", 0.04]],
  chip: [[1800, 0, 0.035, "triangle", 0.07], [2400, 0.025, 0.03, "triangle", 0.05]],
  lock: [[160, 0, 0.18, "sine", 0.25], [120, 0.06, 0.2, "sine", 0.15]],
  whoosh: [[300, 0, 0.18, "triangle", 0.05], [600, 0.05, 0.15, "triangle", 0.04]],
  hit: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.25]],
  miss: [[220, 0, 0.28, "sawtooth", 0.07]],
  win: [[523, 0, 0.15], [659, 0.15, 0.15], [784, 0.3, 0.15], [1047, 0.45, 0.35]],
  lose: [[392, 0, 0.2], [330, 0.2, 0.2], [262, 0.4, 0.35]],
};

export function sfx(kind) {
  if (!enabled) return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    (SEQ[kind] || []).forEach(([freq, at, dur, type = "sine", vol = 0.12]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = type; o.frequency.value = freq; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.start(t); o.stop(t + dur);
    });
  } catch { /* sound is optional */ }
}
