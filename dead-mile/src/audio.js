// Every sound is synthesised, so the game has no audio files to load.
let ac, master, verb, noiseBuf;
const L = {};
export const ready = () => !!ac;

function noise(loop = true) { const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = loop; n.loopStart = 0; return n; }
function filt(type, freq, q = 1) { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }
function gain(v) { const g = ac.createGain(); g.gain.value = v; return g; }
function osc(type, f) { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; return o; }
const chain = (...n) => { n.reduce((a, b) => (a.connect(b), b)); return n.at(-1); };

export function start(volume) {
  if (ac) { ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  master = gain(volume);
  // The limiter keeps the jump scares startling but capped.
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 16; lim.attack.value = 0.002; lim.release.value = 0.15;
  chain(master, lim, ac.destination);
  verb = ac.createConvolver();
  const ir = ac.createBuffer(2, ac.sampleRate * 2.4, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / b.length, 3); }
  verb.buffer = ir; chain(verb, gain(0.35), master);

  const loop = (name, src, ...rest) => { const g = gain(0); chain(src, ...rest, g, master); src.start(); L[name] = g; };
  const wf = filt('bandpass', 260, 0.7), lfo = osc('sine', 0.09), lg = gain(130); chain(lfo, lg); lg.connect(wf.frequency); lfo.start();
  loop('wind', noise(), wf);
  // crickets: a high tone chopped by a fast tremolo
  const cr = osc('sine', 4300), trem = gain(0.5), t1 = osc('square', 17), tg = gain(0.5); chain(t1, tg); tg.connect(trem.gain); t1.start();
  const trem2 = gain(0.5), t2 = osc('square', 1.3), tg2 = gain(0.5); chain(t2, tg2); tg2.connect(trem2.gain); t2.start();
  loop('crickets', cr, trem, trem2);
  const e = osc('sawtooth', 40), e2 = osc('square', 20); L.eng = e; L.eng2 = e2; L.engF = filt('lowpass', 240, 2);
  e2.connect(L.engF); e2.start(); loop('engine', e, L.engF);
  loop('tyres', noise(), filt('lowpass', 420, 0.5));
  loop('static', noise(), filt('bandpass', 2300, 0.6));
  const dr = osc('sawtooth', 41.2), dr2 = osc('sawtooth', 43.7), df = filt('lowpass', 170, 3); dr2.connect(df); dr2.start(); loop('drone', dr, df);
  const br = noise(), bf = filt('bandpass', 750, 1.4), bm = gain(0), bl = osc('sine', 0.42), blg = gain(0.8); chain(bl, blg); blg.connect(bm.gain); bl.start();
  loop('breath', br, bf, bm);
}
export const setVolume = v => { if (ac) master.gain.setTargetAtTime(v, ac.currentTime, 0.05); };
export const suspend = on => { if (ac) on ? ac.suspend() : ac.resume(); };
export function level(name, v, t = 0.15) { if (ac) L[name].gain.setTargetAtTime(v, ac.currentTime, t); }
export function engine(on, speed) {
  if (!ac) return;
  const f = 34 + speed * 4.2 + Math.random() * 1.5, t = ac.currentTime;
  L.eng.frequency.setTargetAtTime(f, t, 0.08); L.eng2.frequency.setTargetAtTime(f / 2, t, 0.08);
  L.engF.frequency.setTargetAtTime(190 + speed * 26, t, 0.1);
  level('engine', on ? 0.2 : 0); level('tyres', Math.min(0.3, Math.abs(speed) * 0.02));
}

export function listener(p, yaw) {
  if (!ac) return;
  const l = ac.listener, f = [-Math.sin(yaw), 0, -Math.cos(yaw)];
  if (l.positionX) {
    l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
    l.forwardX.value = f[0]; l.forwardY.value = 0; l.forwardZ.value = f[2]; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
  } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(...f, 0, 1, 0); }
}
function out(pos, wet = 0.4) {
  const g = gain(1);
  if (pos) {
    const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 4; p.rolloffFactor = 1.2;
    p.setPosition(pos.x, pos.y ?? 1.2, pos.z); chain(g, p, master); chain(p, gain(wet), verb);
  } else { g.connect(master); chain(g, gain(wet), verb); }
  return g;
}
function env(g, peak, a, d, t = ac.currentTime) {
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function burst(dst, type, freq, q, peak, a, d, delay = 0) {
  const n = noise(), g = gain(0), t = ac.currentTime + delay; chain(n, filt(type, freq, q), g, dst); env(g, peak, a, d, t);
  n.start(t, Math.random() * 2); n.stop(t + a + d + 0.05);
}
function tone(dst, type, f0, f1, peak, a, d, delay = 0) {
  const o = osc(type, f0), g = gain(0), t = ac.currentTime + delay; chain(o, g, dst); env(g, peak, a, d, t);
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d); o.start(t); o.stop(t + a + d + 0.05);
}
const sfx = {
  step(o, k = 1) { burst(o, 'lowpass', 500 + Math.random() * 300, 1, 0.32 * k, 0.005, 0.12); burst(o, 'highpass', 2500, 1, 0.05 * k, 0.01, 0.09); },
  thump(o) { tone(o, 'sine', 62, 34, 0.75, 0.01, 0.22); tone(o, 'sine', 55, 30, 0.5, 0.01, 0.2, 0.2); },
  twig(o) { burst(o, 'bandpass', 1700, 2, 2.4, 0.001, 0.05); burst(o, 'bandpass', 900, 2, 1.7, 0.001, 0.08, 0.07); },
  tick(o) { burst(o, 'bandpass', 2600, 8, 1.2, 0.001, 0.03); },
  click(o) { burst(o, 'bandpass', 3200, 4, 0.5, 0.001, 0.03); },
  pickup(o) { tone(o, 'triangle', 330, 340, 0.2, 0.01, 0.4); tone(o, 'triangle', 495, 500, 0.15, 0.01, 0.6, 0.12); },
  clank(o) { for (const f of [410, 1130, 1870]) tone(o, 'square', f, f * 0.97, 0.09, 0.001, 0.22); burst(o, 'bandpass', 1500, 3, 0.5, 0.001, 0.06); },
  crank(o) { for (let i = 0; i < 7; i++) { tone(o, 'sawtooth', 75, 58, 0.32, 0.02, 0.1, i * 0.15); burst(o, 'lowpass', 700, 1, 0.3, 0.01, 0.09, i * 0.15); } },
  door(o) { burst(o, 'lowpass', 260, 1, 1.6, 0.003, 0.16); burst(o, 'bandpass', 1400, 3, 0.4, 0.001, 0.05); },
  crash(o) { burst(o, 'lowpass', 900, 0.7, 2, 0.001, 0.5); sfx.clank(o); tone(o, 'sine', 90, 28, 1, 0.001, 0.4); },
  knock(o) { for (const t of [0, 0.34, 0.68]) { burst(o, 'lowpass', 210, 2, 2.6, 0.002, 0.14, t); tone(o, 'sine', 95, 50, 0.9, 0.002, 0.16, t); } },
  whisper(o) { for (let i = 0; i < 9; i++) burst(o, 'bandpass', 1500 + Math.random() * 3500, 5, 1.1, 0.03, 0.07 + Math.random() * 0.12, i * 0.13 + Math.random() * 0.05); },
  sting(o) { for (const f of [311, 330, 349, 740, 784]) tone(o, 'sawtooth', f, f * 1.06, 0.1, 0.01, 1.3); },
  howl(o) {
    for (const f of [190, 203, 287]) { tone(o, 'sawtooth', f, f * 2.3, 0.4, 0.35, 0.5); tone(o, 'sawtooth', f * 2.2, f * 0.8, 0.35, 0.1, 1.1, 0.7); }
    burst(o, 'bandpass', 1100, 1, 0.8, 0.4, 1.4);
  },
  scream(o) {
    for (const f of [520, 553, 611, 887, 1240, 1311]) { tone(o, 'sawtooth', f, f * 1.7, 0.24, 0.004, 0.55); tone(o, 'sawtooth', f * 1.8, f * 0.55, 0.22, 0.02, 0.9, 0.4); }
    burst(o, 'bandpass', 2200, 0.6, 1.2, 0.002, 1.2); tone(o, 'sine', 110, 26, 1.2, 0.002, 0.9);
  },
  lullaby(o) { [659, 523, 587, 494, 523, 440, 415, 0, 659, 523, 587, 698, 622].forEach((f, i) => f && tone(o, 'triangle', f * 0.985, f * (0.955 + Math.random() * 0.03), 0.14, 0.01, 1.1, i * 0.46)); },
};
export function play(name, pos, arg) { if (ac && ac.state === 'running') sfx[name](out(pos), arg); }
