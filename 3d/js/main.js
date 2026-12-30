import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';


// ---------------------------------------------------------------- tuning
const SEG_LEN = 200;            // world units per road segment
const ROAD_HALF = 2000;         // half the road width, world units
const LANES = 3;
const RUMBLE_SEGS = 3;          // segments per light/dark stripe
const CAM_HEIGHT = 1000;
const CAM_DIST = 1100;          // camera distance behind the player's car
const DRAW_DIST = 280;          // segments drawn ahead of the camera
const NEAR_Z = 40;              // near clipping distance
const SPRITE_NEAR = 150;        // closer sprites are skipped (they would fill the screen)
const FOG_STEPS = 48;
const FOG_DENSITY = 3.2;
const FOG_COLOR = '#93607a';
const MAX_SPEED = SEG_LEN * 60; // world units per second
const KMH_AT_MAX = 290;
const ACCEL = MAX_SPEED / 4.2;
const BRAKE = MAX_SPEED / 1.2;
const COAST = MAX_SPEED / 6;
const OFFROAD_DECEL = MAX_SPEED / 1.5;
const OFFROAD_LIMIT = MAX_SPEED / 4;
const OFFROAD_X = 1.08;         // |x| beyond this is grass (x is in road half-widths)
const STEER = 2.4;              // road half-widths per second at full steering authority
const CENTRIFUGAL = 0.5;
const X_LIMIT = 2.6;
const CAR_HALF = 0.17;          // car half-width in road half-widths
const CAR_LEN = 440;            // bumper-to-bumper collision length, world units
const STEP = 1 / 120;           // longest physics sub-step, seconds
const MAX_FRAME = 0.1;          // longest frame we simulate, seconds
const LAP_CHOICES = [1, 3, 5];
const START_SEG = 10;
const COUNTDOWN = 3;

// ---------------------------------------------------------------- studio (change the name here: the intro, menu and credits all read it)
const STUDIO = { name: 'NEON STUDIO', founder: 'Shatadru', game: 'ESCAPE ROUTE' };
function studioCaps() { return STUDIO.name.toUpperCase(); }   // the drawn logo, film credits and title use capitals
// A worn-paint mask for the stencilled HTML titles: opaque, with chips and grit cut out. It is a data: image made
// here at start-up, so nothing is fetched.
function cssGrime() {
  try {
    const c = makeCanvas(600, 160), q = c.getContext('2d'), rnd = mulberry32(911);
    q.fillStyle = '#fff'; q.fillRect(0, 0, 600, 160);
    q.globalCompositeOperation = 'destination-out'; q.fillStyle = '#000';
    for (let i = 0; i < 420; i++) { const r = Math.pow(rnd(), 4) * 5 + 0.6; q.globalAlpha = 0.6 + rnd() * 0.4; q.beginPath(); q.arc(rnd() * 600, rnd() * 160, r, 0, 6.2832); q.fill(); }
    for (let i = 0; i < 1600; i++) { q.globalAlpha = 0.25 + rnd() * 0.4; q.fillRect(rnd() * 600, rnd() * 160, 1, 1); }
    // only once it has really loaded: a blocked canvas (privacy settings) can return an empty image, and an
    // empty mask would hide the titles completely
    const url = c.toDataURL('image/png');
    if (url.length < 64) return;
    const img = new Image();
    img.onload = function () { if (img.naturalWidth > 1) document.documentElement.style.setProperty('--grime', 'url(' + url + ')'); };
    img.src = url;
  } catch (e) { /* plain lettering instead */ }
}
function applyStudioNames() {
  cssGrime();
  const name = STUDIO.name.trim();
  if (!name) return;
  Array.prototype.forEach.call(document.querySelectorAll('[data-studio]'), function (e) { e.textContent = name; });
  const words = name.split(/\s+/);
  // an all-capitals name is read as words ("Neon Studio"), any other name exactly as written
  const title = name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s\-'\/])(\S)/g, function (m, a, c) { return a + c.toUpperCase(); }) : name;
  Array.prototype.forEach.call(document.querySelectorAll('[data-brand]'), function (e) {   // the neon sign: first word in pink, the rest in cyan
    e.setAttribute('aria-label', title);
    const w = e.querySelector('.neon-word'), sb = e.querySelector('.neon-sub');
    if (w) w.textContent = words[0];
    if (sb) { sb.textContent = words.slice(1).join(' '); sb.hidden = words.length < 2; }
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-founder]'), function (e) { e.textContent = STUDIO.founder; });
}

// ---------------------------------------------------------------- utilities
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function mod(a, n) { const r = a % n; return r < 0 ? r + n : r; }
function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (0.5 - Math.cos(t * Math.PI) / 2); }
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fmtTime(sec) {
  if (typeof sec !== 'number' || !isFinite(sec) || sec < 0) return '-:--.--';
  const cs = Math.round(sec * 100);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return m + ':' + (s < 10 ? '0' : '') + s + '.' + (c < 10 ? '0' : '') + c;
}
function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, amt) {
  const c = hexToRgb(hex);
  for (let i = 0; i < 3; i++) c[i] = amt >= 0 ? c[i] + (255 - c[i]) * amt : c[i] * (1 + amt);
  return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
}
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
function rr(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// ---------------------------------------------------------------- storage
// Some browsers block localStorage for file:// pages, so every access is guarded.
const store = (function () {
  const KEY = 'escapeRoute.v1';            // new key: lap times from the old driving model are not comparable
  let ls = null;
  try {
    ls = window.localStorage;
    ls.setItem(KEY + '.probe', '1');
    ls.removeItem(KEY + '.probe');
  } catch (e) { ls = null; }
  return {
    available: function () { return ls !== null; },
    read: function () {
      if (!ls) return {};
      try {
        const raw = ls.getItem(KEY);
        if (!raw) return {};
        const o = JSON.parse(raw);
        return (o && typeof o === 'object') ? o : {};
      } catch (e) { return {}; }
    },
    write: function (obj) {
      if (!ls) return false;
      try { ls.setItem(KEY, JSON.stringify(obj)); return true; } catch (e) { return false; }
    }
  };
})();

function validTime(v) { return (typeof v === 'number' && isFinite(v) && v > 1 && v < 360000) ? v : null; }
function loadRecords() {
  const o = store.read();
  const rec = { bestLap: validTime(o.bestLap), bestRace: {}, laps: 3, muted: o.muted === true };
  const br = (o.bestRace && typeof o.bestRace === 'object') ? o.bestRace : {};
  for (const n of LAP_CHOICES) rec.bestRace[n] = validTime(br[n]);
  if (LAP_CHOICES.indexOf(o.laps) >= 0) rec.laps = o.laps;
  return rec;
}
let records = loadRecords();
function saveRecords() {
  store.write({ bestLap: records.bestLap, bestRace: records.bestRace, laps: records.laps, muted: records.muted });
}

// ---------------------------------------------------------------- audio (WebAudio, synthesized)
const audio = (function () {
  let ctx = null, master = null, eng = null, o1 = null, o2 = null, lp = null, nGain = null, nBuf = null;
  let failed = false, muted = false, lastT = -1, lastOn = false, lastRough = false;
  function unlock() {
    if (failed) return;
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { failed = true; return; }
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; master.connect(ctx.destination);
        lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 1.5;
        eng = ctx.createGain(); eng.gain.value = 0;
        o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
        o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 27.5;
        const g2 = ctx.createGain(); g2.gain.value = 0.4;
        o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(eng); eng.connect(master);
        o1.start(0); o2.start(0);
        nBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.8), ctx.sampleRate);
        const d = nBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const ns = ctx.createBufferSource(); ns.buffer = nBuf; ns.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 350; bp.Q.value = 0.7;
        nGain = ctx.createGain(); nGain.gain.value = 0;
        ns.connect(bp); bp.connect(nGain); nGain.connect(master); ns.start(0);
      } catch (e) { failed = true; ctx = null; return; }
    }
    if (ctx.state === 'suspended') {
      try { const p = ctx.resume(); if (p && typeof p.catch === 'function') p.catch(function () {}); } catch (e) { /* ignore */ }
    }
  }
  // Engine pitch follows speed through five fake gears. Updates are throttled to 20 Hz,
  // except on/off and rough changes, which apply at once.
  function engine(pct, on, rough, now) {
    if (!ctx) return;
    if (on === lastOn && rough === lastRough && now - lastT < 0.05) return;
    lastT = now; lastOn = on; lastRough = rough;
    try {
      const t = ctx.currentTime;
      const gear = Math.min(4, Math.floor(pct * 5));
      const f = 46 + gear * 12 + (pct * 5 - gear) * 62 + pct * 24;
      o1.frequency.setTargetAtTime(f, t, 0.06);
      o2.frequency.setTargetAtTime(f / 2, t, 0.06);
      lp.frequency.setTargetAtTime(420 + pct * 1500, t, 0.08);
      eng.gain.setTargetAtTime(on ? 0.045 + pct * 0.05 : 0, t, on ? 0.08 : 0.06);
      nGain.gain.setTargetAtTime(on && rough ? 0.1 * Math.min(1, pct * 3) : 0, t, 0.06);
    } catch (e) { /* ignore */ }
  }
  function env(node, t, peak, attack, decay) {
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(peak, t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function tone(freq, delay, dur, vol) {
    if (!ctx || muted) return;
    try {
      const t = ctx.currentTime + (delay || 0);
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
      const g = ctx.createGain(); env(g, t, vol || 0.18, 0.01, dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  function hit(strength) {
    if (!ctx || muted) return;
    try {
      const s = clamp(strength, 0.1, 1);
      const t = ctx.currentTime;
      const src = ctx.createBufferSource(); src.buffer = nBuf;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500 + 1800 * s;
      const g = ctx.createGain(); env(g, t, 0.15 + 0.35 * s, 0.005, 0.18 + 0.35 * s);
      src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + 0.7);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.3);
      const og = ctx.createGain(); env(og, t, 0.12 + 0.3 * s, 0.005, 0.3);
      o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.4);
    } catch (e) { /* ignore */ }
  }
  function setMuted(m) {
    muted = !!m;
    if (ctx && master) { try { master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.03); } catch (e) { /* ignore */ } }
  }
  function silence() {
    if (!ctx) return;
    lastOn = false; lastRough = false;
    try {
      const t = ctx.currentTime;
      eng.gain.cancelScheduledValues(t); eng.gain.setValueAtTime(0, t);
      nGain.gain.cancelScheduledValues(t); nGain.gain.setValueAtTime(0, t);
    } catch (e) { /* ignore */ }
  }
  // Music shares this context and output. Suspending the context (hidden tab) also freezes the audio clock.
  function context() { return ctx; }
  function output() { return master; }
  function suspend() {
    if (!ctx || ctx.state !== 'running') return;
    try { const p = ctx.suspend(); if (p && typeof p.catch === 'function') p.catch(function () {}); } catch (e) { /* ignore */ }
  }
  function resume() {
    if (!ctx || ctx.state !== 'suspended') return;
    try { const p = ctx.resume(); if (p && typeof p.catch === 'function') p.catch(function () {}); } catch (e) { /* ignore */ }
  }
  return { unlock: unlock, engine: engine, silence: silence, tone: tone, hit: hit, setMuted: setMuted, isMuted: function () { return muted; },
    context: context, output: output, suspend: suspend, resume: resume };
})();

// ---------------------------------------------------------------- music: an original score, synthesized live
// The intro and menu use niyogs's cinematic track (audio/cinematic.mp3) when it loads; this score is the fallback.
const TRACK = { url: 'audio/cinematic.mp3', buf: null, title: 'Cinematic Sound Effects' };
async function loadTrack() {
  // The track is optional: a stalled download or decode must not hold the loading screen. One 15 s deadline
  // covers the download and the decode; its timer is always cleared.
  let ac = null, timer = 0;
  const deadline = new Promise(function (ok, bad) { timer = setTimeout(function () { bad(new Error('timeout')); }, 15000); });
  function within(p) { return Promise.race([p, deadline]); }
  try {
    ac = typeof AbortController === 'function' ? new AbortController() : null;
    const res = await within(fetch(TRACK.url, ac ? { signal: ac.signal } : undefined));
    if (!res.ok) return;
    const data = await within(res.arrayBuffer());
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return;
    const dec = new OAC(2, 1, 48000);
    TRACK.buf = await within(new Promise(function (ok, bad) { const p = dec.decodeAudioData(data, ok, bad); if (p && p.catch) p.catch(bad); }));
    if (!TRACK.buf || TRACK.buf.duration < 60) TRACK.buf = null;      // the cuts need the whole track
  } catch (e) {
    TRACK.buf = null;
    if (ac) { try { ac.abort(); } catch (e2) { /* ignore */ } }
  } finally {
    clearTimeout(timer);
    deadline.catch(function () { /* settled or unused */ });
  }
}
// "Coastline Run", A minor, 120 BPM. The intro plays a studio sting, then ten bars of score that flow into a
// calm eight-bar menu loop. Notes are scheduled a little ahead on the audio clock, so the timing stays tight.
const music = (function () {
  const BPM = 120, STEP = 60 / BPM / 4, BAR = STEP * 16;   // one 16th note and one bar, in seconds
  const SONG_START = 6.0;                                  // intro second at which bar 0 of the score starts
  const INTRO_BARS = 10, MENU_BARS = 8, LOOKAHEAD = 0.6, MENU_LEVEL = 0.42;
  const CHORDS = [                                         // Am, F, Dm, E
    { root: 45, tones: [57, 60, 64] }, { root: 41, tones: [53, 57, 60] },
    { root: 38, tones: [50, 53, 57] }, { root: 40, tones: [52, 56, 59] }
  ];
  const LEAD = [                                           // [16th step, MIDI note, length in steps] per chord bar
    [[0, 76, 3], [3, 74, 1], [4, 76, 2], [6, 81, 4], [10, 79, 2], [12, 76, 4]],
    [[0, 77, 3], [3, 76, 1], [4, 72, 2], [6, 69, 6], [12, 72, 2], [14, 76, 2]],
    [[0, 74, 3], [3, 76, 1], [4, 77, 2], [6, 81, 4], [10, 77, 2], [12, 74, 4]],
    [[0, 76, 4], [4, 80, 4], [8, 83, 4], [12, 80, 2], [14, 76, 2]]
  ];
  const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 4, 3, 2, 1, 2];
  let chain = null, noise = null, ir = null, mode = null, t0 = 0, nextStep = 0, nextTime = 0, introSteps = 0, voices = 0, timer = 0, leveled = false;
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function chordTone(C, k) { return k < 3 ? C.tones[k] : C.tones[k - 3] + 12; }
  function noiseBuf(c) {
    if (noise && noise.sampleRate === c.sampleRate) return noise;
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  }
  function reverbBuf(c) {                                  // a generated room: decaying stereo noise
    if (ir && ir.sampleRate === c.sampleRate) return ir;
    const n = Math.floor(c.sampleRate * 2.4);
    ir = c.createBuffer(2, n, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    return ir;
  }
  // One chain per piece of music: bus -> compressor -> master, plus a reverb and a dotted-8th delay.
  function makeChain(c, level) {
    const bus = c.createGain(), comp = c.createDynamicsCompressor();
    bus.gain.value = 0.0001;
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    bus.connect(comp); comp.connect(audio.output());
    const rev = c.createConvolver(), revIn = c.createGain();
    rev.buffer = reverbBuf(c); revIn.gain.value = 0.5; revIn.connect(rev); rev.connect(bus);
    const dly = c.createDelay(1.0), fb = c.createGain(), dlp = c.createBiquadFilter(), dlyIn = c.createGain();
    dly.delayTime.value = STEP * 3; fb.gain.value = 0.32; dlp.type = 'lowpass'; dlp.frequency.value = 2400; dlyIn.gain.value = 0.35;
    dlyIn.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); dlp.connect(bus);
    bus.gain.setTargetAtTime(level, c.currentTime, 0.08);
    return { c: c, bus: bus, comp: comp, rev: revIn, dly: dlyIn };
  }
  function env(g, t, peak, a, hold, rel) {                 // attack, hold, exponential release; returns the end time
    const p = Math.max(0.0002, peak);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(p, t + a);
    if (hold > 0) g.gain.setValueAtTime(p, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
    return t + a + hold + rel;
  }
  function send(ch, node, rev, dly) {
    if (rev) { const r = ch.c.createGain(); r.gain.value = rev; node.connect(r); r.connect(ch.rev); }
    if (dly) { const d = ch.c.createGain(); d.gain.value = dly; node.connect(d); d.connect(ch.dly); }
  }
  // ---- instruments
  function kick(ch, t, v) {
    const c = ch.c, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    const end = env(g, t, 0.9 * v, 0.002, 0.02, 0.32);
    o.connect(g); g.connect(ch.bus); o.start(t); o.stop(end + 0.02); voices++;
  }
  function noiseHit(ch, t, type, freq, q, v, dec, rev) {
    const c = ch.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    const end = env(g, t, v, 0.002, 0, dec);
    s.connect(f); f.connect(g); g.connect(ch.bus); send(ch, g, rev, 0);
    s.start(t, Math.random() * 0.4); s.stop(end + 0.02); voices++;
  }
  function hat(ch, t, v, open) { noiseHit(ch, t, 'highpass', 7600, 0.7, 0.22 * v, open ? 0.24 : 0.045, 0); }
  function clap(ch, t, v) { for (let i = 0; i < 3; i++) noiseHit(ch, t + i * 0.011, 'bandpass', 1500, 0.9, 0.42 * v, i === 2 ? 0.16 : 0.03, i === 2 ? 0.3 : 0); }
  function crash(ch, t, v) { noiseHit(ch, t, 'highpass', 3200, 0.5, 0.3 * v, 1.9, 0.4); }
  function tom(ch, t, f0, v) {
    const c = ch.c, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + 0.25);
    const end = env(g, t, 0.55 * v, 0.003, 0, 0.3);
    o.connect(g); g.connect(ch.bus); send(ch, g, 0.3, 0); o.start(t); o.stop(end + 0.02); voices++;
  }
  function bass(ch, t, m, dur, cut, v) {
    const c = ch.c, o = c.createOscillator(), s = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), sg = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = hz(m); s.type = 'sine'; s.frequency.value = hz(m - 12); sg.gain.value = 0.7;
    f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(cut * 2.2, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cut * 0.5), t + dur);
    const end = env(g, t, 0.32 * v, 0.004, dur * 0.5, dur * 0.6);
    o.connect(f); s.connect(sg); sg.connect(f); f.connect(g); g.connect(ch.bus);
    o.start(t); s.start(t); o.stop(end + 0.02); s.stop(end + 0.02); voices++;
  }
  function pad(ch, t, notes, dur, v, cut) {
    const c = ch.c, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.value = cut || 1400; f.Q.value = 0.6;
    const end = env(g, t, 0.085 * v, Math.min(0.5, dur * 0.3), dur * 0.5, dur * 0.7);
    f.connect(g); g.connect(ch.bus); send(ch, g, 0.9, 0);
    notes.forEach(function (m) {
      [-7, 7].forEach(function (cents) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = cents;
        o.connect(f); o.start(t); o.stop(end + 0.05);
      });
    });
    voices++;
  }
  function stab(ch, t, notes, v) {
    const c = ch.c, f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.7);
    const end = env(g, t, 0.13 * v, 0.004, 0.05, 0.8);
    f.connect(g); g.connect(ch.bus); send(ch, g, 0.8, 0.4);
    notes.forEach(function (m) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.connect(f); o.start(t); o.stop(end + 0.05); });
    voices++;
  }
  function lead(ch, t, m, dur, v) {
    const c = ch.c, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    const lfo = c.createOscillator(), lg = c.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = hz(m); o2.frequency.value = hz(m); o2.detune.value = 9;
    lfo.frequency.value = 5.6; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(7, t + Math.min(0.3, dur));   // vibrato, in cents
    lfo.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
    f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 2;
    const end = env(g, t, 0.075 * v, 0.008, dur * 0.7, 0.18);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(ch.bus); send(ch, g, 0.35, 0.8);
    [o, o2, lfo].forEach(function (n) { n.start(t); n.stop(end + 0.05); }); voices++;
  }
  function pluck(ch, t, m, v, pan) {
    const c = ch.c, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'square'; o.frequency.value = hz(m); f.type = 'lowpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.16);
    const end = env(g, t, 0.05 * v, 0.003, 0, 0.17);
    o.connect(f); f.connect(g);
    let last = g;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); last = p; }
    last.connect(ch.bus); send(ch, last, 0, 0.5); o.start(t); o.stop(end + 0.02); voices++;
  }
  function impact(ch, t, v) {
    const c = ch.c, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.3);
    const end = env(g, t, 0.95 * v, 0.004, 0.05, 1.5);
    o.connect(g); g.connect(ch.bus); o.start(t); o.stop(end + 0.05); voices++;
    noiseHit(ch, t, 'lowpass', 900, 0.7, 0.5 * v, 1.2, 0.8);
  }
  function riser(ch, t, dur, v) {
    const c = ch.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); s.loop = true; f.type = 'bandpass'; f.Q.value = 2.5;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * v, t + dur * 0.95); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    s.connect(f); f.connect(g); g.connect(ch.bus); send(ch, g, 0.4, 0); s.start(t); s.stop(t + dur + 0.1);
    const o = c.createOscillator(), of = c.createBiquadFilter(), og = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, t + dur);
    of.type = 'lowpass'; of.frequency.value = 2000;
    og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.03 * v, t + dur * 0.9); og.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    o.connect(of); of.connect(og); og.connect(ch.bus); o.start(t); o.stop(t + dur + 0.1); voices++;
  }
  function whoosh(ch, t, v) {
    const c = ch.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf(c); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.32); f.frequency.exponentialRampToValueAtTime(350, t + 0.75);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * v, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    s.connect(f); f.connect(g); g.connect(ch.bus); s.start(t); s.stop(t + 0.85); voices++;
  }
  // ---- the intro score, bar by bar (bar 0 starts at intro second 6, the title hit is bar 8 at second 22)
  function introStep(ch, b, s, t) {
    const C = CHORDS[b % 4], beat = s % 4 === 0;
    if (b <= 7 && s === 0) pad(ch, t, C.tones, BAR, b >= 4 ? 1 : 0.8, b >= 4 ? 2200 : 1200);
    if (b === 0 && s === 0) impact(ch, t, 0.8);
    if (b <= 3 && s % 2 === 0) bass(ch, t, C.root, STEP * 1.6, [380, 650, 900, 1200][b], 0.8);
    if (b === 1 && s >= 8 && s % 2 === 1) hat(ch, t, 0.4, false);
    if (b === 2 && s === 0) riser(ch, t, BAR * 2 - 0.05, 0.9);
    if ((b === 2 || b === 3) && beat) kick(ch, t, 0.85);
    if (b === 2 && s % 4 === 2) hat(ch, t, 0.7, false);
    if (b === 3) {
      hat(ch, t, s % 2 ? 0.35 : 0.55, false);
      if (s >= 8 && (s >= 12 || s % 2 === 0)) clap(ch, t, 0.3 + (s - 8) * 0.06);
      if (s === 8) whoosh(ch, t, 1);                         // the fly-by shot passes the camera here
    }
    if (b >= 4 && b <= 7) {
      if (b === 4 && s === 0) { crash(ch, t, 1); impact(ch, t, 0.7); }
      if (b === 7 && s >= 12) tom(ch, t, [196, 165, 147, 110][s - 12], 0.9);
      else {
        if (beat) kick(ch, t, 1);
        if (s === 4 || s === 12) clap(ch, t, 0.9);
        if (s % 4 === 2) hat(ch, t, 0.9, s === 14);
        else if (s % 2 === 1) hat(ch, t, 0.3, false);
      }
      if (s % 2 === 0) bass(ch, t, C.root + (s % 4 === 2 ? 12 : 0), STEP * 1.6, 1700, 1);
      LEAD[b % 4].forEach(function (n) { if (n[0] === s) lead(ch, t, n[1], n[2] * STEP, 1); });
      pluck(ch, t, chordTone(C, ARP[s]) + 12, 0.6, s % 2 ? 0.35 : -0.35);
    }
    if (b === 8 && s === 0) {                                // the title hit
      kick(ch, t, 1.2); impact(ch, t, 1.2); crash(ch, t, 1.2);
      stab(ch, t, [57, 60, 64, 69, 72], 1);
      pad(ch, t, CHORDS[0].tones, BAR * 1.9, 0.7, 900);
    }
    if (b === 9) {
      if (s === 0) pad(ch, t, CHORDS[1].tones, BAR, 0.6, 1000);
      if (s % 2 === 0) pluck(ch, t, chordTone(CHORDS[1], ARP[s]) + 12, 0.35, s % 4 ? 0.3 : -0.3);
    }
  }
  // ---- the menu loop: pad, bass and arpeggio; a soft beat joins in the second half
  function menuStep(ch, m, s, t) {
    const C = CHORDS[m % 4];
    if (s === 0) pad(ch, t, C.tones, BAR, 0.75, 1000);
    if (s % 4 === 0) bass(ch, t, C.root, STEP * 3, 500, 0.7);
    if (s % 2 === 0) pluck(ch, t, chordTone(C, ARP[s]) + 12, 0.45, s % 4 ? 0.3 : -0.3);
    if (m >= 4) { if (s % 4 === 0) kick(ch, t, 0.45); if (s % 4 === 2) hat(ch, t, 0.4, false); }
  }
  function playStep(ch, k, t) {
    if (k < introSteps) introStep(ch, Math.floor(k / 16), k % 16, t);
    else { const m = k - introSteps; menuStep(ch, Math.floor(m / 16) % MENU_BARS, m % 16, t); }
  }
  // ---- scheduler: runs on a timer and from the frame loop; steps that would already be late are skipped
  function tick() {
    if (!chain || chain.c.state !== 'running') return;
    const now = chain.c.currentTime, quiet = audio.isMuted();
    if (nextTime < now) { const skip = Math.ceil((now - nextTime) / STEP); nextStep += skip; nextTime += skip * STEP; }
    let guard = 64;
    while (nextTime < now + LOOKAHEAD && guard-- > 0) {
      if (!leveled && nextStep >= introSteps && mode !== 'menu') {   // the score has handed over to the menu loop
        leveled = true;
        try { chain.bus.gain.setTargetAtTime(MENU_LEVEL, Math.max(now, nextTime), 0.6); } catch (e) { /* ignore */ }
      }
      if (!quiet) { try { playStep(chain, nextStep, nextTime); } catch (e) { /* one failed voice must not stop the beat */ } }
      nextStep++; nextTime += STEP;
    }
  }
  function stop(fade) {
    if (!chain) return;
    const ch = chain, f = fade === undefined ? 0.3 : fade, old = srcs;
    chain = null; mode = null; srcs = [];
    if (timer) { clearInterval(timer); timer = 0; }
    try { const now = ch.c.currentTime; ch.bus.gain.cancelScheduledValues(now); ch.bus.gain.setTargetAtTime(0.0001, now, Math.max(0.01, f / 3)); } catch (e) { /* ignore */ }
    try { const end = ch.c.currentTime + f + 0.2; old.forEach(function (s) { s.stop(end); }); } catch (e) { /* ignore */ }
    setTimeout(function () { try { ch.bus.disconnect(); ch.comp.disconnect(); } catch (e) { /* ignore */ } }, f * 1000 + 1500);
  }
  function begin(level, newMode, songAt, steps) {
    const c = audio.context();
    if (!c || !audio.output()) return false;
    stop(0.4);
    try { chain = makeChain(c, level); } catch (e) { chain = null; return false; }
    mode = newMode; t0 = c.currentTime + 0.06; introSteps = steps; nextStep = 0; nextTime = t0 + songAt; leveled = false;
    if (!timer) timer = setInterval(tick, 100);
    return true;
  }
  function playIntro() { if (TRACK.buf) return trackIntro(); if (!begin(0.6, 'intro', SONG_START, INTRO_BARS * 16)) return false; try { neonSign(chain, t0); police(chain, t0 + 22.0); } catch (e) { /* ignore */ } tick(); return true; }
  // The neon sign striking: a soft click and a low mains hum for each tube, at the sign's strike times.
  function neonHum(ch, t, dur, v) {
    const c = ch.c, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = 120; o2.type = 'sine'; o2.frequency.value = 240;
    f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045 * v, t + 0.04);
    g.gain.setTargetAtTime(0.014 * v, t + 0.35, 0.4); g.gain.setTargetAtTime(0.0001, t + dur, 0.3);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(ch.bus);
    o.start(t); o2.start(t); o.stop(t + dur + 1.5); o2.stop(t + dur + 1.5); voices++;
    srcs.push(o, o2);                                                          // stop() ends them on a skip
    noiseHit(ch, t, 'bandpass', 3800, 1.4, 0.16 * v, 0.03, 0);                 // the click of the tube striking
  }
  // Police under the title: two cars come up the road, pass and drive off. One wails (a slow rise and fall),
  // one yelps (fast sweeps), through a horn speaker's narrow, gritty tone; each grows louder and brighter as it
  // closes, its pitch drops as it passes (Doppler) and it crosses the stereo field. A horn blast lands on the
  // title hit. Every node is tracked so a skip silences it at once.
  let sirenCurve = null;
  function hornShaper(c) {                       // soft clipping: the speaker's grit
    const ws = c.createWaveShaper();
    if (!sirenCurve) { sirenCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; sirenCurve[i] = Math.tanh(2.6 * x) / Math.tanh(2.6); } }
    ws.curve = sirenCurve; ws.oversample = '2x';
    return ws;
  }
  // kind 'wail' or 'yelp'; t0..t1 is how long it sounds; pass is when it goes by; peak its loudest level
  function sirenCar(ch, kind, t0, pass, t1, peak, panFrom, panTo) {
    const c = ch.c, wail = kind === 'wail';
    const o = c.createOscillator(), o2 = c.createOscillator(), lfo = c.createOscillator(), depth = c.createGain();
    o.type = 'square'; o2.type = 'sawtooth';
    const mid = wail ? 1050 : 1150, span = wail ? 420 : 380;
    o.frequency.value = mid; o2.frequency.value = mid; o2.detune.value = 8;
    lfo.type = wail ? 'triangle' : 'sawtooth'; lfo.frequency.value = wail ? 0.3 : 3.4; depth.gain.value = span;
    lfo.connect(depth); depth.connect(o.frequency); depth.connect(o2.frequency);
    // Doppler: about 9% sharp while it closes, 8% flat once it has passed (a car at about 100 km/h)
    [o, o2].forEach(function (q) {
      q.detune.setValueAtTime((q === o2 ? 8 : 0) + 150, t0);
      q.detune.setValueAtTime((q === o2 ? 8 : 0) + 150, pass - 0.35);
      q.detune.linearRampToValueAtTime((q === o2 ? 8 : 0) - 140, pass + 0.35);
    });
    const mix = c.createGain(); mix.gain.value = 0.5;
    const shp = hornShaper(c), hp = c.createBiquadFilter(), pk = c.createBiquadFilter(), air = c.createBiquadFilter(), g = c.createGain();
    hp.type = 'highpass'; hp.frequency.value = 420; pk.type = 'peaking'; pk.frequency.value = 1500; pk.Q.value = 0.9; pk.gain.value = 6;
    air.type = 'lowpass'; air.Q.value = 0.5;
    air.frequency.setValueAtTime(1600, t0); air.frequency.exponentialRampToValueAtTime(9000, pass); air.frequency.exponentialRampToValueAtTime(2200, t1);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak * 0.06, t0 + 0.8);              // far off
    g.gain.exponentialRampToValueAtTime(peak, pass);                          // closing: louder and louder
    g.gain.exponentialRampToValueAtTime(peak * 0.25, pass + 1.6);             // gone by
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    o.connect(mix); o2.connect(mix); mix.connect(shp); shp.connect(hp); hp.connect(pk); pk.connect(air); air.connect(g);
    let out = g;
    if (c.createStereoPanner) {
      const pn = c.createStereoPanner(); pn.pan.setValueAtTime(panFrom, t0); pn.pan.setValueAtTime(panFrom, pass - 0.6); pn.pan.linearRampToValueAtTime(panTo, pass + 0.6);
      g.connect(pn); out = pn;
    }
    out.connect(ch.bus);
    [o, o2, lfo].forEach(function (q) { q.start(t0); q.stop(t1 + 0.1); });
    srcs.push(o, o2, lfo); voices += 2;
  }
  function policeHorn(ch, t, v) {               // a short two-tone air horn
    const c = ch.c, g = c.createGain(), shp = hornShaper(c), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2600;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + 0.28); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    [370, 466].forEach(function (f) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(shp); o.start(t); o.stop(t + 0.5); srcs.push(o); });
    shp.connect(lp); lp.connect(g); g.connect(ch.bus); voices++;
  }
  // the whole police pass, timed to the intro: tt is the intro's title hit (22 s)
  function police(ch, tt) {
    sirenCar(ch, 'wail', tt - 6.5, tt + 0.5, tt + 5.2, 0.24, -0.7, 0.75);   // heard far off from the last shots
    sirenCar(ch, 'yelp', tt - 3.0, tt + 0.9, tt + 4.6, 0.2, 0.65, -0.7);    // a second car right behind it
    policeHorn(ch, tt - 0.02, 0.22);
  }
  function neonSign(ch, t) { [0.5, 0.82, 1.14, 1.46, 2.0].forEach(function (s, i) { neonHum(ch, t + s, 4.0 - s, i === 4 ? 0.8 : 1); }); }
  function playSting() { if (TRACK.buf) return trackSting(); if (!begin(0.5, 'sting', 4.0, 0)) return false; try { neonSign(chain, t0); } catch (e) { /* ignore */ } tick(); return true; }
  function playMenu() { if (TRACK.buf) return trackMenu(); if (!begin(MENU_LEVEL, 'menu', 0, 0)) return false; tick(); return true; }
  // ---- niyogs's cinematic track, cut to the intro: its hits fall on a 4-second grid from 5.8 s, which the
  // intro's cuts already follow. Its big boom (58.3 s, after a riser and a breath of silence) lands on the
  // logo hit at 1.6 s; the track proper starts so its first hit is the first 3D shot (6 s) and its
  // "silence, then hit" is the title (22 s). Its middle section (29.8 to 57.75 s) loops under the menu.
  const TR_BOOM = 58.3, TR_FIRST = 5.8, TR_LOOP0 = 29.8, TR_LOOP1 = 57.75;
  let srcs = [];
  function src(when, offset, dur, loop) {
    const c = chain.c, s = c.createBufferSource();
    s.buffer = TRACK.buf; s.connect(chain.bus);
    if (loop) { s.loop = true; s.loopStart = TR_LOOP0; s.loopEnd = TR_LOOP1; }
    if (dur) s.start(when, offset, dur); else s.start(when, offset);
    srcs.push(s);
    return s;
  }
  function trackBegin(level, newMode) {
    const c = audio.context();
    if (!c || !audio.output()) return false;
    stop(0.4);
    try { chain = makeTrackChain(c, level); } catch (e) { chain = null; return false; }
    mode = newMode; t0 = c.currentTime + 0.06; introSteps = 0; nextStep = 0; nextTime = Infinity; leveled = true;
    return true;
  }
  function trackIntro() {
    if (!trackBegin(0.85, 'intro')) return false;
    try {
      neonSign(chain, t0);                                   // the sign strikes in near silence, with only its hum
      const g = chain.bus.gain;
      g.setValueAtTime(0.85, t0 + 5.6); g.linearRampToValueAtTime(0.85, t0 + 5.75);
      src(t0 + 6.0 - 0.3, TR_FIRST - 0.3, 0, true);          // first hit on the first shot, then loops on the menu section
      police(chain, t0 + 22.0);                              // police cars pass under the title hit
      g.setTargetAtTime(MENU_LEVEL, t0 + 24.7, 1.2);         // quieter under the menu
    } catch (e) { /* ignore */ }
    return true;
  }
  function trackSting() {
    if (!trackBegin(0.6, 'sting')) return false;
    try {
      neonSign(chain, t0);
      const g = chain.bus.gain; g.setValueAtTime(0.6, t0 + 4.2); g.linearRampToValueAtTime(MENU_LEVEL, t0 + 6.6);
      src(t0 + 4.3, TR_LOOP0, 0, true);
    } catch (e) { /* ignore */ }
    return true;
  }
  function trackMenu() {
    if (!trackBegin(0.0001, 'menu')) return false;
    try { src(t0, TR_LOOP0, 0, true); chain.bus.gain.setTargetAtTime(MENU_LEVEL, t0, 0.5); } catch (e) { /* ignore */ }
    return true;
  }
  function makeTrackChain(c, level) {
    const bus = c.createGain(), comp = c.createDynamicsCompressor();
    bus.gain.value = level;
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.25;
    bus.connect(comp); comp.connect(audio.output());
    return { c: c, bus: bus, comp: comp };
  }
  return {
    playIntro: playIntro,                                    // sting, score, then the menu loop
    playSting: playSting,                                    // reduced motion: sting, then the menu loop
    playMenu: playMenu,
    ensureMenu: function () { if (!chain) playMenu(); },
    stop: stop,
    tick: tick,
    introClock: function () {                                // seconds since the intro started, on the audio clock, or null
      if (!chain || (mode !== 'intro' && mode !== 'sting') || chain.c.state !== 'running') return null;
      return chain.c.currentTime - t0;
    },
    state: function () {
      const sec = !chain ? null : (TRACK.buf ? ((mode === 'menu' || chain.c.currentTime - t0 > (mode === 'sting' ? 4.3 : 24.7)) ? 'menu' : 'score')
        : (nextStep >= introSteps ? 'menu' : 'score'));
      return { mode: mode, section: sec, step: nextStep, voices: voices, running: !!(chain && chain.c.state === 'running'), track: !!TRACK.buf };
    }
  };
})();

// ---------------------------------------------------------------- procedural sprites
// Every image is drawn once at start-up onto an offscreen canvas. w = width in world units.
const SPR = {};
function drawCarSprite(color, lean, isPlayer) {
  const w = 200, h = 128, c = makeCanvas(w, h), g = c.getContext('2d');
  const sh = lean * 10;
  // soft ground shadow
  const sg = g.createRadialGradient(w / 2, h - 8, 4, w / 2, h - 8, w * 0.5);
  sg.addColorStop(0, 'rgba(0,0,0,0.65)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  g.save(); g.translate(0, h - 8); g.scale(1, 0.14); g.translate(0, -(h - 8));
  g.fillStyle = sg; g.beginPath(); g.arc(w / 2, h - 8, w * 0.5, 0, Math.PI * 2); g.fill(); g.restore();
  // tyres with sidewall shine
  [14, w - 48].forEach(function (x) {
    const t = g.createLinearGradient(x, 0, x + 34, 0);
    t.addColorStop(0, '#0b0a0e'); t.addColorStop(0.5, '#2a2730'); t.addColorStop(1, '#0b0a0e');
    g.fillStyle = t; rr(g, x, h - 42, 34, 36, 8); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.08)'; rr(g, x + 4, h - 40, 6, 30, 3); g.fill();
  });
  // rear wing: supports, plane, end plates
  g.fillStyle = shade(color, -0.65);
  g.fillRect(w / 2 - 38, 34, 6, 22); g.fillRect(w / 2 + 32, 34, 6, 22);
  const wing = g.createLinearGradient(0, 22, 0, 36);
  wing.addColorStop(0, shade(color, 0.15)); wing.addColorStop(1, shade(color, -0.55));
  g.fillStyle = wing; rr(g, 16, 22, w - 32, 13, 3); g.fill();
  g.fillStyle = shade(color, -0.7); rr(g, 12, 18, 7, 24, 2); g.fill(); rr(g, w - 19, 18, 7, 24, 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(24, 23, w - 48, 2);
  // body
  const body = g.createLinearGradient(0, 46, 0, h - 12);
  body.addColorStop(0, shade(color, 0.4)); body.addColorStop(0.35, color); body.addColorStop(1, shade(color, -0.65));
  g.fillStyle = body;
  g.beginPath();
  g.moveTo(10, h - 22); g.quadraticCurveTo(4, 74, 20, 58); g.lineTo(w - 20, 58); g.quadraticCurveTo(w - 4, 74, w - 10, h - 22);
  g.quadraticCurveTo(w / 2, h - 8, 10, h - 22); g.closePath(); g.fill();
  // cabin
  g.fillStyle = shade(color, -0.35);
  g.beginPath(); g.moveTo(38 + sh, 60); g.lineTo(56 + sh, 38); g.lineTo(w - 56 + sh, 38); g.lineTo(w - 38 + sh, 60); g.closePath(); g.fill();
  const glass = g.createLinearGradient(0, 40, 0, 60);
  glass.addColorStop(0, '#c7d8f0'); glass.addColorStop(0.5, '#4a5a80'); glass.addColorStop(1, '#161b2e');
  g.fillStyle = glass;
  g.beginPath(); g.moveTo(46 + sh, 58); g.lineTo(60 + sh, 42); g.lineTo(w - 60 + sh, 42); g.lineTo(w - 46 + sh, 58); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath(); g.moveTo(64 + sh, 42); g.lineTo(84 + sh, 42); g.lineTo(70 + sh, 58); g.lineTo(54 + sh, 58); g.closePath(); g.fill();
  // body shine line and rear panel
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(22, 61, w - 44, 2);
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(20, 66, w - 40, 2);
  // LED tail light bar with glow
  const tl = g.createLinearGradient(0, 70, 0, 82);
  tl.addColorStop(0, '#ff7a7a'); tl.addColorStop(0.5, '#ff2a2a'); tl.addColorStop(1, '#8a0010');
  g.save(); g.shadowColor = '#ff2030'; g.shadowBlur = 10; g.fillStyle = tl;
  rr(g, 16, 70, 46, 12, 4); g.fill(); rr(g, w - 62, 70, 46, 12, 4); g.fill();
  g.fillRect(62, 74, w - 124, 3); g.restore();
  g.fillStyle = 'rgba(255,230,230,0.95)'; g.fillRect(22, 74, 30, 3); g.fillRect(w - 52, 74, 30, 3);
  if (isPlayer) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(w / 2 - 12, 24, 24, 3); }
  // diffuser and exhausts
  g.fillStyle = '#100d14'; g.beginPath(); g.moveTo(38, h - 28); g.lineTo(w - 38, h - 28); g.lineTo(w - 30, h - 12); g.lineTo(30, h - 12); g.closePath(); g.fill();
  g.fillStyle = '#2b2733'; for (let i = 0; i < 5; i++) g.fillRect(48 + i * 24, h - 26, 3, 12);
  [34, w - 34].forEach(function (x) {
    const e = g.createRadialGradient(x, h - 20, 1, x, h - 20, 7);
    e.addColorStop(0, '#111'); e.addColorStop(0.7, '#555'); e.addColorStop(1, '#bbb');
    g.fillStyle = e; g.beginPath(); g.arc(x, h - 20, 6, 0, Math.PI * 2); g.fill();
  });
  // number plate
  g.fillStyle = '#f2ead8'; rr(g, w / 2 - 24, 86, 48, 16, 3); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 1; rr(g, w / 2 - 24, 86, 48, 16, 3); g.stroke();
  g.fillStyle = '#1a1420'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(isPlayer ? 'YOU' : 'DCR', w / 2, 94.5);
  return c;
}
function drawCypress() {
  const w = 96, h = 280, c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(w / 2, h - 6, w * 0.4, 6, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4a3226'; g.fillRect(w / 2 - 6, h - 40, 12, 36);
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, '#1c3326'); gr.addColorStop(0.6, '#2d4b2f'); gr.addColorStop(1, '#66603a');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(w / 2, 4);
  g.quadraticCurveTo(w * 0.97, h * 0.45, w * 0.78, h - 34);
  g.quadraticCurveTo(w / 2, h - 22, w * 0.22, h - 34);
  g.quadraticCurveTo(w * 0.03, h * 0.45, w / 2, 4);
  g.fill();
  return c;
}
function drawPalm() {
  const w = 220, h = 300, c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(w / 2, h - 6, 40, 6, 0, 0, Math.PI * 2); g.fill();
  const cx = w * 0.56, cy = h * 0.24;
  g.lineCap = 'round';
  g.strokeStyle = '#6b4a32'; g.lineWidth = 13;
  g.beginPath(); g.moveTo(w / 2, h - 6); g.quadraticCurveTo(w * 0.4, h * 0.55, cx, cy); g.stroke();
  g.strokeStyle = '#8a6444'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(w / 2 + 3, h - 8); g.quadraticCurveTo(w * 0.43, h * 0.55, cx + 2, cy + 4); g.stroke();
  const angles = [192, 218, 246, 272, 298, 326, 350];
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i] * Math.PI / 180, len = 92;
    const ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len * 0.3 + 34;
    const qx = cx + Math.cos(a) * len * 0.6, qy = cy + Math.sin(a) * len * 0.6 - 16;
    g.strokeStyle = i % 2 ? '#2f5a34' : '#3f6d3b'; g.lineWidth = 11;
    g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(qx, qy, ex, ey); g.stroke();
    g.strokeStyle = 'rgba(230,190,110,0.45)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(qx, qy, ex, ey); g.stroke();
  }
  return c;
}
function drawRoundTree() {
  const w = 200, h = 220, c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(w / 2, h - 6, 70, 8, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4d3527'; g.fillRect(w / 2 - 9, h - 70, 18, 66);
  const blobs = [[100, 78, 62], [58, 104, 44], [142, 104, 46], [100, 126, 50], [72, 58, 36], [130, 56, 38]];
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    const rg = g.createRadialGradient(b[0] + b[2] * 0.35, b[1] - b[2] * 0.35, b[2] * 0.1, b[0], b[1], b[2]);
    rg.addColorStop(0, '#6f7a3e'); rg.addColorStop(0.5, '#3b5a33'); rg.addColorStop(1, '#22382a');
    g.fillStyle = rg; g.beginPath(); g.arc(b[0], b[1], b[2], 0, Math.PI * 2); g.fill();
  }
  return c;
}
function drawRock() {
  const w = 160, h = 96, c = makeCanvas(w, h), g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#9a8496'); gr.addColorStop(0.5, '#5e5068'); gr.addColorStop(1, '#342b3c');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(6, h - 4); g.lineTo(20, 40); g.lineTo(54, 14); g.lineTo(96, 8); g.lineTo(134, 30); g.lineTo(156, h - 4); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,210,170,0.35)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(54, 14); g.lineTo(96, 8); g.lineTo(134, 30); g.stroke();
  return c;
}
function drawLamp(dir) { // dir +1: arm reaches right (lamp stands on the left of the road)
  const w = 160, h = 320, c = makeCanvas(w, h), g = c.getContext('2d');
  const px = w / 2, lx = px + dir * 60;
  const rg = g.createRadialGradient(lx, 50, 2, lx, 50, 46);
  rg.addColorStop(0, 'rgba(255,238,175,0.95)'); rg.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = rg; g.fillRect(lx - 46, 4, 92, 92);
  g.fillStyle = '#2b2733'; g.fillRect(px - 3, 40, 6, h - 44); g.fillRect(px - 8, h - 12, 16, 10);
  g.strokeStyle = '#2b2733'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(px, 46); g.quadraticCurveTo(px + dir * 30, 26, lx, 40); g.stroke();
  g.fillStyle = '#3a3542'; rr(g, lx - 14, 38, 28, 8, 3); g.fill();
  g.fillStyle = '#fff3c4'; g.fillRect(lx - 10, 45, 20, 3);
  return c;
}
function drawBillboard(top, bottom, bgA, bgB, fg) {
  const w = 320, h = 210, c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#2a2430'; g.fillRect(70, 110, 12, 100); g.fillRect(w - 82, 110, 12, 100);
  const gr = g.createLinearGradient(0, 10, 0, 130); gr.addColorStop(0, bgA); gr.addColorStop(1, bgB);
  g.fillStyle = gr; rr(g, 10, 10, w - 20, 120, 10); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.65)'; g.lineWidth = 3; rr(g, 10, 10, w - 20, 120, 10); g.stroke();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 40px sans-serif'; g.fillText(top, w / 2, 56, w - 44);
  g.font = '700 24px sans-serif'; g.fillText(bottom, w / 2, 100, w - 44);
  return c;
}
function drawChevron(dir) { // dir +1: the road bends right
  const w = 110, h = 150, c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#3a3542'; g.fillRect(52, 70, 6, 80);
  g.fillStyle = '#1d1a22'; rr(g, 6, 8, 98, 66, 6); g.fill();
  g.strokeStyle = '#ffe066'; g.lineWidth = 3; rr(g, 6, 8, 98, 66, 6); g.stroke();
  g.save();
  if (dir < 0) { g.translate(w, 0); g.scale(-1, 1); }
  g.fillStyle = '#ffd23f';
  for (let i = 0; i < 2; i++) {
    const x = 30 + i * 30;
    g.beginPath(); g.moveTo(x - 8, 18); g.lineTo(x + 12, 41); g.lineTo(x - 8, 64); g.lineTo(x - 18, 64); g.lineTo(x + 2, 41); g.lineTo(x - 18, 18); g.closePath(); g.fill();
  }
  g.restore();
  return c;
}
function drawGantry() {
  const w = 640, h = 260, c = makeCanvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#3a3344'; g.fillRect(0, 40, 26, h - 40); g.fillRect(w - 26, 40, 26, h - 40);
  g.fillStyle = '#1d1a22'; rr(g, 0, 8, w, 70, 8); g.fill();
  for (let i = 0; i < w / 16; i++) {
    g.fillStyle = i % 2 ? '#f4f0e8' : '#1d1a22'; g.fillRect(i * 16, 8, 16, 10);
    g.fillStyle = i % 2 ? '#1d1a22' : '#f4f0e8'; g.fillRect(i * 16, 68, 16, 10);
  }
  g.fillStyle = '#ffd27a'; g.font = '900 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('START  -  FINISH', w / 2, 44);
  return c;
}
function drawLighthouse() {
  const w = 120, h = 340, c = makeCanvas(w, h), g = c.getContext('2d');
  const rg = g.createRadialGradient(60, 42, 4, 60, 42, 58);
  rg.addColorStop(0, 'rgba(255,245,200,0.9)'); rg.addColorStop(1, 'rgba(255,220,150,0)');
  g.fillStyle = rg; g.fillRect(0, 0, w, 110);
  for (let i = 0; i < 6; i++) {
    const y0 = 70 + i * 44, y1 = y0 + 44;
    const hw0 = 18 + i * 4, hw1 = 22 + i * 4;
    g.fillStyle = i % 2 ? '#c8353b' : '#f1ece4';
    g.beginPath(); g.moveTo(60 - hw0, y0); g.lineTo(60 + hw0, y0); g.lineTo(60 + hw1, y1); g.lineTo(60 - hw1, y1); g.closePath(); g.fill();
  }
  g.fillStyle = '#2b2733'; g.fillRect(36, 60, 48, 10); g.fillRect(44, 30, 32, 6);
  g.fillStyle = '#fff1b8'; g.fillRect(46, 36, 28, 24);
  return c;
}
const RIVAL_DEFS = [
  { name: 'Marisol', color: '#2ec4d6' }, { name: 'Okafor', color: '#c86bff' }, { name: 'Lindgren', color: '#8fd14f' },
  { name: 'Takeda', color: '#ff9f1c' }, { name: 'Ferreira', color: '#ececec' }, { name: 'Novak', color: '#ffd23f' },
  { name: 'Halloran', color: '#4f7cff' }
];
const PLAYER_COLOR = '#e0313b';
const CAR_WORLD_W = 2 * CAR_HALF * ROAD_HALF / 0.92; // the body fills 92% of the sprite width
function buildSprites() {
  SPR.cypress = { c: drawCypress(), w: 700 };
  SPR.palm = { c: drawPalm(), w: 1700 };
  SPR.tree = { c: drawRoundTree(), w: 1500 };
  SPR.rock = { c: drawRock(), w: 1100 };
  SPR.lampOnLeft = { c: drawLamp(1), w: 900 };
  SPR.lampOnRight = { c: drawLamp(-1), w: 900 };
  SPR.chevRight = { c: drawChevron(1), w: 800 };
  SPR.chevLeft = { c: drawChevron(-1), w: 800 };
  SPR.gantry = { c: drawGantry(), w: 2 * 1.27 * ROAD_HALF };
  SPR.lighthouse = { c: drawLighthouse(), w: 900 };
  SPR.boards = [
    { c: drawBillboard('WANTED', 'FOR GRAND THEFT AUTO', '#3a0d10', '#16080a', '#f4f1ea'), w: 2600 },
    { c: drawBillboard('HARBOR VIEW', 'DINER  2 KM', '#2ec4d6', '#1b5f8a', '#fff7ee'), w: 2600 },
    { c: drawBillboard('SLOW FOR', 'CLIFF BENDS', '#ffd23f', '#d9891c', '#1a0f1f'), w: 2600 },
    { c: drawBillboard('SUNSET FM', '98.4  COAST RADIO', '#6b3fa0', '#2b1b55', '#ffcf7a'), w: 2600 },
    { c: drawBillboard('LIGHTHOUSE', 'POINT  5 KM', '#f1ece4', '#b9b2a8', '#c8353b'), w: 2600 }
  ];
  SPR.player = [drawCarSprite(PLAYER_COLOR, -1, true), drawCarSprite(PLAYER_COLOR, 0, true), drawCarSprite(PLAYER_COLOR, 1, true)];
  SPR.rivals = RIVAL_DEFS.map(function (d) { return drawCarSprite(d.color, 0, false); });
}

// ---------------------------------------------------------------- track (an original layout)
const track = { segs: [] };
let NSEG = 0, L = 0;
let zoneName = 'harbor';
function lastY() { const s = track.segs; return s.length ? s[s.length - 1].p2y : 0; }
function addSeg(curve, y) {
  const s = track.segs, i = s.length;
  s.push({ index: i, z1: i * SEG_LEN, curve: curve, p1y: lastY(), p2y: y,
    light: Math.floor(i / RUMBLE_SEGS) % 2 === 0, start: false, sprites: [], zone: zoneName });
}
function addRoad(enter, hold, leave, curve, hill) {
  const y0 = lastY(), y1 = y0 + hill * SEG_LEN, total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSeg(easeIn(0, curve, n / enter), easeInOut(y0, y1, (n + 1) / total));
  for (let n = 0; n < hold; n++) addSeg(curve, easeInOut(y0, y1, (enter + n + 1) / total));
  for (let n = 0; n < leave; n++) addSeg(easeInOut(curve, 0, n / leave), easeInOut(y0, y1, (enter + hold + n + 1) / total));
}
function buildTrack() {
  track.segs = [];
  zoneName = 'harbor';
  addRoad(0, 40, 0, 0, 0);          // start-finish straight
  addRoad(25, 50, 25, 0, 10);       // rise out of the harbor
  addRoad(30, 70, 30, -3, 0);       // sweeping left along the bay
  addRoad(20, 40, 20, 2, -10);
  zoneName = 'cliff';
  addRoad(15, 25, 15, -4, 0);       // cliff S-bends
  addRoad(15, 25, 15, 4, 6);
  addRoad(15, 25, 15, -4, 0);
  addRoad(15, 25, 15, 3, -6);
  addRoad(30, 80, 30, 5, 25);       // long climbing right-hander
  addRoad(0, 50, 0, 0, 0);          // cliff-top straight
  addRoad(20, 35, 20, -6, 0);       // hairpin left: lift off here
  addRoad(25, 70, 25, 0, -25);      // plunge to the beach
  zoneName = 'beach';
  addRoad(35, 110, 35, 2, 0);       // fast beach sweeper
  for (let i = 0; i < 6; i++) addRoad(8, 4, 8, 0, i % 2 ? -0.5 : 0.5); // dune rollers, 1 m high: the springs work, the tyres stay down
  addRoad(25, 40, 25, -4, 12);
  zoneName = 'pines';
  addRoad(20, 30, 20, 6, -6);       // tight right through the pines
  addRoad(30, 90, 30, -2, 10);
  addRoad(25, 50, 25, 3, 0);
  addRoad(30, 70, 30, 0, -lastY() / SEG_LEN); // back down to sea level
  zoneName = 'harbor';
  addRoad(20, 40, 20, -2, 0);
  addRoad(0, 40, 0, 0, 0);          // run to the line
  const segs = track.segs;
  segs[segs.length - 1].p2y = 0;    // close the loop exactly
  NSEG = segs.length;
  L = NSEG * SEG_LEN;
}
function decorate() {
  const rnd = mulberry32(20261217);
  const segs = track.segs;
  function put(i, def, offset, hit) { segs[mod(i, NSEG)].sprites.push({ def: def, offset: offset, hit: hit || 0 }); }
  put(START_SEG, SPR.gantry, 0, 0);
  put(START_SEG, null, -1.22, 0.06);   // invisible collision boxes for the gantry posts
  put(START_SEG, null, 1.22, 0.06);
  segs[START_SEG].start = true; segs[START_SEG + 1].start = true;
  const density = { harbor: 0.09, cliff: 0.13, beach: 0.07, pines: 0.2 };
  for (let i = 0; i < NSEG; i++) {
    const s = segs[i];
    if (i > START_SEG + 4 && i < NSEG - 4 && i % 24 === 0) {
      const left = (i / 24) % 2 === 1;
      put(i, left ? SPR.lampOnLeft : SPR.lampOnRight, left ? -1.25 : 1.25, 0.05);
    }
    if (Math.abs(s.curve) >= 4 && i % 8 === 4) {
      const right = s.curve > 0; // signs stand on the outside of the bend
      put(i, right ? SPR.chevRight : SPR.chevLeft, right ? -1.4 : 1.4, 0.07);
    }
    if (i > START_SEG + 6 && i < NSEG - 6) {
      for (let side = -1; side <= 1; side += 2) {
        if (rnd() < density[s.zone]) {
          const off = side * (1.6 + rnd() * 2.6);
          let def = SPR.tree, hit = 0.2;
          if (s.zone === 'cliff' || (s.zone === 'pines' && rnd() < 0.6)) { def = SPR.cypress; hit = 0.12; }
          else if (s.zone === 'beach' || (s.zone === 'harbor' && rnd() < 0.4)) { def = SPR.palm; hit = 0.1; }
          put(i, def, off, hit);
        }
      }
      if (rnd() < 0.015) put(i, SPR.rock, (rnd() < 0.5 ? -1 : 1) * (1.6 + rnd() * 1.4), 0.24);
    }
    if (i % 240 === 120) { const k = (i / 240) | 0; put(i, SPR.boards[k % SPR.boards.length], k % 2 ? 2.05 : -2.05, 0.55); }
    if (s.zone === 'beach' && i % 260 === 130) put(i, SPR.lighthouse, -6.5, 0);
  }
}
function segAt(z) { return track.segs[Math.floor(mod(z, L) / SEG_LEN) % NSEG]; }
function roadHeightAt(z) {
  const zz = mod(z, L), s = track.segs[Math.floor(zz / SEG_LEN) % NSEG];
  return lerp(s.p1y, s.p2y, (zz - s.z1) / SEG_LEN);
}
function zOf(dist) { return mod(START_SEG * SEG_LEN + dist, L); }
function wrapDz(d) { return mod(d + L / 2, L) - L / 2; }
function curveAhead(z, count) {
  const s = segAt(z);
  let m = 0;
  for (let i = 0; i < count; i += 2) m = Math.max(m, Math.abs(track.segs[(s.index + i) % NSEG].curve));
  return m;
}

// ---------------------------------------------------------------- cars and race state
function makeCar(name, color, isPlayer) {
  return { name: name, color: color, isPlayer: isPlayer, dist: 0, z: 0, x: 0, speed: 0, top: MAX_SPEED,
    targetX: 0, laneTimer: 0, autoLane: 0, lapsDone: 0, finished: false, finishTime: null,
    offroad: false, lean: 0, bumpCool: 0, sprite: null };
}
const player = makeCar('You', PLAYER_COLOR, true);
const rivals = RIVAL_DEFS.map(function (d) { return makeCar(d.name, d.color, false); });
const allCars = [player].concat(rivals);
const TOPS = [0.975, 0.96, 0.945, 0.93, 0.915, 0.9, 0.885]; // rival top speeds as a share of the player's
const LANE_X = [-0.6, 0, 0.6];

const S = {
  phase: 'title', paused: false, laps: 3, countdown: 0, lastBeep: 0, raceTime: 0, lapStart: 0,
  lastLap: null, raceBestLap: null, finishOrder: [], finishPos: 0, finishTime: null, finishDelay: 0,
  finishShown: false, newLapRecord: false, newRaceRecord: false, msg: '', msgT: 0, msgColor: '#ffffff',
  shake: 0, flash: 0
};
const bgOff = { sky: 0, far: 0, mid: 0, near: 0 };

function place(c, slot) {
  const row = Math.floor(slot / 2), col = slot % 2;
  c.dist = -((3 + row * 5) * SEG_LEN + col * SEG_LEN * 1.5);
  c.x = col ? 0.42 : -0.42;
  c.z = zOf(c.dist);
}
function setupGrid() {
  const tops = TOPS.slice();
  for (let i = tops.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = tops[i]; tops[i] = tops[j]; tops[j] = t;
  }
  rivals.forEach(function (r, i) {
    place(r, i);
    r.top = MAX_SPEED * tops[i];
    r.sprite = SPR.rivals[i];
    r.laneTimer = 0.5 + Math.random();
  });
  place(player, rivals.length); // the player starts last
  for (const c of allCars) {
    c.speed = 0; c.targetX = c.x; c.autoLane = c.x > 0 ? LANE_X[2] : LANE_X[0];
    c.lapsDone = 0; c.finished = false; c.finishTime = null; c.offroad = false; c.lean = 0; c.bumpCool = 0;
    if (c.ride) c.ride.init = false;
    resetDrive(c);                                // facing up the road, wheels straight, stopped
  }
}
function showMsg(text, dur, color) { S.msg = text; S.msgT = dur; S.msgColor = color || '#ffffff'; }
function currentPosition() {
  if (S.finishPos) return S.finishPos;
  let p = 1;
  for (const r of rivals) if (r.dist > player.dist) p++;
  return p;
}
function currentLap() { return Math.min(S.laps, Math.max(1, player.lapsDone + 1)); }

// ---------------------------------------------------------------- physics
// ---- the player's car drives freely: a heading, a steering angle and a speed (negative in reverse).
// Turning follows the bicycle model (yaw rate = speed * tan(steer) / wheelbase), limited by tyre grip, so the
// car turns tightly when slow, can spin a full circle on the spot, and widens its line when fast.
// Its position is then projected back onto the track (z along it, x across it in road half-widths), which
// keeps laps, positions, rivals and collisions working as before.
const DRV = {
  wheelbase: 2.7,        // m
  maxSteer: 0.62,        // rad at the wheels at walking pace (about 35 degrees): a turning circle of about 4 m
  yawMax: 0.7,           // rad/s: from 10 m/s up to about 81 m/s a held key turns the car at most this fast (40 deg/s)...
  curveMax: 0.0086,      // ...and above that it may follow a path this curved (1/m), 1.3 times the tightest bend (151 m
                         // radius): 1.03 rad/s at top speed, so a held key still takes every bend flat out (124 m/s2 of grip)
  fullLockBelow: 5,      // m/s: the full lock (a 4 m turning circle) is there at walking pace for turning round; the turn
                         // rate then falls steadily to yawMax by 10 m/s
  steerIn: 0.4,          // seconds for a held key to take the wheels to full lock: a tap is a small correction
  steerOut: 0.2,         // seconds for the wheels to come back to straight when the key is let go
  grip: 150,             // m/s^2 of sideways grip on asphalt (arcade: the tightest bend at top speed needs 95)
  gripOff: 45,           // on grass, so a car that runs wide keeps running wide
  reverseMax: 0.22,      // of top speed
  wall: 2.35             // soft barrier, road half-widths from the centre line
};
const K_TURN = 0.0022;   // road heading change per segment per unit of curve (as in buildCenterline)
// The road's real bends, without the very gentle bend spread over the whole lap so the loop closes (TR.bias,
// a 653 m radius even on the straights). A car's heading is kept against this: with no key held it runs
// true down a straight instead of slowly pointing left of it, and on a real bend it runs wide unless steered.
function bendKappa(z) { return segAt(z).curve * K_TURN / (SEG_LEN * WS); }
function steerLock(sp) {
  const v = Math.max(0.1, sp), k = clamp((sp - DRV.fullLockBelow) / DRV.fullLockBelow, 0, 1);
  const low = DRV.fullLockBelow * Math.tan(DRV.maxSteer) / DRV.wheelbase;       // the full lock's turn rate at walking pace
  const yaw = Math.max(lerp(low, DRV.yawMax, k), DRV.curveMax * v);              // allowed turn rate: falls steadily with speed
  return Math.min(DRV.maxSteer, Math.atan(yaw * DRV.wheelbase / v));
}
// Steering command, in units of the current lock, that turns the car toward yawWant relative to the road
// within about a quarter of a second, plus what it takes to follow the road's bend.
function steerToward(c, yawWant) {
  const d = c.drive, v = d.v * WS, lim = steerLock(Math.abs(v));
  let gain = v * lim / DRV.wheelbase;                         // yaw rate per unit of command
  if (Math.abs(gain) < 0.3) gain = (gain < 0 ? -1 : 1) * 0.3;
  const ff = bendKappa(c.z) * DRV.wheelbase / Math.max(0.02, lim);
  let err = yawWant - d.yaw; err -= Math.round(err / (2 * Math.PI)) * 2 * Math.PI;
  return clamp(4 * err / gain + ff, -1, 1);
}
function updatePlayer(h, inp) {
  const p = player, d = p.drive || (p.drive = { yaw: 0, steer: 0, v: 0, init: false });
  if (!d.init) { d.yaw = 0; d.steer = 0; d.v = p.speed; d.init = true; }
  if (Math.abs(Math.abs(d.v) - p.speed) > 1e-6) d.v = (d.v < 0 ? -1 : 1) * p.speed;   // a collision changed the speed
  // throttle, brake and reverse: brake slows a moving car; held at a standstill it reverses
  if (inp.accel && !inp.brake) {
    if (d.v >= 0) d.v += ACCEL * (1 - 0.4 * d.v / MAX_SPEED) * h; else d.v = Math.min(0, d.v + BRAKE * h);
  } else if (inp.brake && !inp.accel) {
    if (d.v > 0) d.v = Math.max(0, d.v - BRAKE * h);
    else d.v = Math.max(-MAX_SPEED * DRV.reverseMax, d.v - ACCEL * 0.55 * h);
  } else {
    const c = COAST * h; d.v = d.v > 0 ? Math.max(0, d.v - c) : Math.min(0, d.v + c);
  }
  p.offroad = Math.abs(p.x) > OFFROAD_X;
  if (p.offroad && d.v > OFFROAD_LIMIT) d.v = Math.max(OFFROAD_LIMIT, d.v - OFFROAD_DECEL * h);
  d.v = clamp(d.v, -MAX_SPEED * DRV.reverseMax, MAX_SPEED);
  // steering: a held key turns the wheels toward full lock over steerIn seconds and they come back over
  // steerOut (the autopilot turns in quicker). Nothing steers for the driver on a bend: with no key held the
  // car keeps its line along the road's gentle loop-closing curve (so it runs true on the straights) and runs
  // wide on any real bend unless it is steered.
  const v = d.v * WS, sp = Math.abs(v), lim = steerLock(sp), want = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  const cmd = typeof inp.steer === 'number' ? clamp(inp.steer, -1, 1) : want;
  const tgt = cmd * lim, more = Math.abs(tgt) > Math.abs(d.steer) && tgt * d.steer >= 0;
  const rate = lim / (more ? (typeof inp.steer === 'number' ? DRV.steerOut : DRV.steerIn) : DRV.steerOut);   // the autopilot turns in quicker
  d.steer = clamp(d.steer + clamp(tgt - d.steer, -rate * h, rate * h), -lim, lim);   // the lock shrinks as the car speeds up
  // yaw: the kinematic turn, capped by what the tyres can hold (sideways acceleration = v * yaw rate)
  let yawRate = v * Math.tan(d.steer) / DRV.wheelbase;
  const aMax = p.offroad ? DRV.gripOff : DRV.grip;
  if (sp > 0.5 && Math.abs(yawRate) * sp > aMax) yawRate = Math.sign(yawRate) * aMax / sp;
  // move: along the road by cos(yaw), across it by sin(yaw); the road's real bends turn under the car (track
  // frame), its gentle loop-closing curve does not (see bendKappa)
  const vs = d.v * h, along = vs * Math.cos(d.yaw), across = vs * Math.sin(d.yaw) / (ROAD_HALF * LAT);
  d.yaw += yawRate * h - along * WS * bendKappa(p.z);
  if (d.yaw > Math.PI) d.yaw -= 2 * Math.PI; else if (d.yaw < -Math.PI) d.yaw += 2 * Math.PI;
  p.dist += along;
  p.x += across;
  // soft barriers at the edge of the verge. A car driving into one loses speed with how square it hits and is
  // turned to run along it, unless the driver is already steering away; backing away always works.
  if (Math.abs(p.x) > DRV.wall) {
    const sgn = Math.sign(p.x), dir = d.v < 0 ? -1 : 1, into = Math.sin(d.yaw) * sgn * dir;
    p.x = sgn * DRV.wall;
    if (into > 0) {
      const hit = Math.abs(d.v) * into;
      // steering whose turn takes the car off the wall: d(into)/dt has the sign of cos(yaw) * side * steer
      const away = Math.abs(d.steer) > lim * 0.2 && Math.cos(d.yaw) * sgn * d.steer < 0;
      if (!away && Math.abs(d.v) * WS > 0.5) {      // a moving car turns toward the nearer heading that runs along the barrier
        const tgt = Math.abs(d.yaw) < Math.PI / 2 ? 0 : (d.yaw > 0 ? Math.PI : -Math.PI);
        d.yaw += clamp(tgt - d.yaw, -3 * h, 3 * h);
      }
      d.v *= 1 - Math.min(0.5, into) * Math.min(1, h * 10);
      if (hit > MAX_SPEED * 0.12 && p.bumpCool <= 0) contact(Math.min(1, hit / MAX_SPEED), hit > MAX_SPEED * 0.45, sgn);
    }
  }
  p.lean = Math.abs(d.steer) > lim * 0.2 ? Math.sign(d.steer) : 0;   // the brake lights and nose-swing read this
  p.speed = Math.abs(d.v);
  p.reverse = d.v < -1;
  p.heading = d.yaw;
  p.wrongWay = Math.abs(d.yaw) > 1.9 && sp > 3;
  p.z = zOf(p.dist);
  if (p.bumpCool > 0) p.bumpCool -= h;
}
// A car's half-size along the road (world units) and across it (road half-widths), for its heading: a car
// turned sideways is long across the road and short along it. Rivals always point along the road.
function carExtent(c) {
  const halfLen = CAR_LEN / 2;
  if (!c.drive || !c.drive.init) return { lat: CAR_HALF, len: halfLen };
  const perHalf = ROAD_HALF * LAT;                // world units per road half-width (LAT is declared further down)
  const ca = Math.abs(Math.cos(c.drive.yaw)), sa = Math.abs(Math.sin(c.drive.yaw));
  return { lat: ca * CAR_HALF + sa * halfLen / perHalf, len: ca * halfLen + sa * CAR_HALF * perHalf };
}
function resetDrive(c) {
  if (c.drive) { c.drive.init = false; c.drive.v = 0; c.drive.steer = 0; c.drive.yaw = 0; }
  c.reverse = false; c.wrongWay = false; c.heading = 0;
}
// Speed along the road (positive toward the finish): the player's free heading, the rivals' road-following.
function alongSpeed(c) { return c.drive ? c.drive.v * Math.cos(c.drive.yaw) : c.speed; }
function laneBlocked(self, lx, ahead) {
  for (const o of allCars) {
    if (o === self) continue;
    const dz = wrapDz(o.z - self.z);
    if (dz > -CAR_LEN * 1.6 && dz < ahead && Math.abs(o.x - lx) < CAR_HALF * 1.6 + carExtent(o).lat) return true;
  }
  return false;
}
function updateRival(r, h, racing) {
  let target = r.top * (1 - 0.035 * Math.max(0, curveAhead(r.z, 24) - 2));
  if (racing && !player.finished) { // gentle catch-up so the pack stays in reach
    target *= clamp(1 + (player.dist - r.dist) / (SEG_LEN * 300) * 0.05, 0.95, 1.05);
  }
  let blocker = null, bdz = Infinity;
  for (const o of allCars) {
    if (o === r) continue;
    const dz = wrapDz(o.z - r.z);
    if (dz > 0 && dz < SEG_LEN * 14 && dz < bdz && Math.abs(o.x - r.x) < CAR_HALF * 1.4 + carExtent(o).lat) { blocker = o; bdz = dz; }
  }
  r.laneTimer -= h;
  const bspeed = blocker ? Math.max(0, alongSpeed(blocker)) : 0;
  if (blocker && bspeed < target) {
    if (r.laneTimer <= 0) {
      r.laneTimer = 0.8;
      let best = null, bestD = Infinity;
      for (const lx of LANE_X) {
        const d = Math.abs(lx - r.x);
        if (d < 0.3 || d >= bestD) continue;
        if (!laneBlocked(r, lx, SEG_LEN * 12)) { best = lx; bestD = d; }
      }
      if (best !== null) r.targetX = best;
    }
    if (bdz < SEG_LEN * 5) target = Math.min(target, bspeed * 0.98);
  }
  if (r.speed < target) r.speed = Math.min(target, r.speed + ACCEL * 0.9 * (1 - 0.4 * r.speed / MAX_SPEED) * h);
  else r.speed = Math.max(target, r.speed - BRAKE * 0.5 * h);
  const rate = 0.9 * h * Math.max(0.25, r.speed / MAX_SPEED);
  r.x = clamp(r.x + clamp(r.targetX - r.x, -rate, rate), -0.85, 0.85);
  r.dist += r.speed * h;
  r.z = zOf(r.dist);
}
function separateRivals() {
  for (let i = 0; i < rivals.length; i++) {
    for (let j = i + 1; j < rivals.length; j++) {
      const a = rivals[i], b = rivals[j];
      const dz = wrapDz(b.z - a.z), dx = b.x - a.x;
      if (Math.abs(dz) >= CAR_LEN || Math.abs(dx) >= CAR_HALF * 2) continue;
      if (Math.abs(dz) < CAR_LEN * 0.45) {
        const dir = dx >= 0 ? 1 : -1, push = (CAR_HALF * 2 - Math.abs(dx)) / 2 + 0.01;
        a.x = clamp(a.x - dir * push, -0.85, 0.85);
        b.x = clamp(b.x + dir * push, -0.85, 0.85);
      } else {
        const back = dz > 0 ? a : b, front = dz > 0 ? b : a;
        back.speed = Math.min(back.speed, front.speed * 0.97);
        back.dist -= CAR_LEN - Math.abs(dz);
        back.z = zOf(back.dist);
      }
    }
  }
}
function contact(strength, crash, side) {
  if (S.phase === 'title') return; // the attract-mode demo stays quiet
  queueSparks(side || 0, crash ? 1 : Math.min(0.85, strength + 0.25));
  S.shake = Math.max(S.shake, crash ? 1 : 0.2 + strength * 0.6);
  if (crash) { S.flash = 1; showMsg('CRASH!', 0.9, '#ff9a9a'); }
  if (player.bumpCool <= 0) { audio.hit(crash ? 1 : strength + 0.15); player.bumpCool = 0.25; }
}
function collideRivals() {
  const p = player;
  for (const r of rivals) {
    const dz = wrapDz(r.z - p.z), dx = r.x - p.x;
    const ext = carExtent(p), lenT = CAR_LEN / 2 + ext.len, latT = CAR_HALF + ext.lat;
    if (Math.abs(dz) >= lenT || Math.abs(dx) >= latT) continue;
    const across = p.drive && p.drive.init && Math.abs(Math.cos(p.drive.yaw)) < 0.5;
    if (across && Math.abs(dz) >= lenT * 0.45) {
      // the player is turned across the road and the rival is at its nose or tail: part them along the road,
      // the rival stops behind a car blocking the road, and the hit counts once
      if (dz > 0) { p.dist -= lenT - dz; p.z = zOf(p.dist); if (alongSpeed(p) > r.speed) setAlong(p, r.speed * 0.85); }
      else { r.dist -= lenT + dz; r.z = zOf(r.dist); r.speed = Math.min(r.speed, Math.max(0, alongSpeed(p))) * 0.9; }
      if (p.bumpCool <= 0) contact(0.25, false, dx > 0 ? 1 : -1);
      continue;
    }
    if (Math.abs(dz) < lenT * 0.45) { // side by side: push apart
      const dir = dx > 0 ? 1 : (dx < 0 ? -1 : (p.x > 0 ? -1 : 1));
      const push = (latT - Math.abs(dx)) / 2 + 0.01;
      p.x = clamp(p.x - dir * push, -X_LIMIT, X_LIMIT);
      r.x = clamp(r.x + dir * push, -0.85, 0.85);
      p.speed *= 0.985; if (p.drive) p.drive.v *= 0.985;
      contact(0.2, false, dx > 0 ? 1 : -1);
    } else if (dz > 0) { // we ran into the back of a rival
      const va = alongSpeed(p);
      if (va > r.speed) {
        const v = (va - r.speed) / MAX_SPEED;
        setAlong(p, r.speed * 0.85);
        p.dist -= lenT - dz; p.z = zOf(p.dist);
        r.speed = Math.min(r.top * 1.08, r.speed + v * MAX_SPEED * 0.15);
        contact(v, v > 0.35);
      }
    } else if (r.speed > alongSpeed(p)) { // a rival ran into our back (or we reversed into it)
      const va = alongSpeed(p), v = (r.speed - va) / MAX_SPEED;
      r.speed = Math.max(0, va) * 0.9;
      r.dist -= lenT + dz; r.z = zOf(r.dist);
      setAlong(p, Math.min(MAX_SPEED, Math.max(0, va) + v * MAX_SPEED * 0.1));
      contact(v * 0.6, false);
    }
  }
}
// Set the player's speed along the road to va, keeping its heading (a car turned across the road only slows).
function setAlong(p, va) {
  const d = p.drive, cs = d ? Math.cos(d.yaw) : 1;
  if (!d || Math.abs(cs) < 0.3) { p.speed = Math.max(0, p.speed * 0.6); if (d) d.v *= 0.6; return; }
  d.v = clamp(va / cs, -MAX_SPEED * DRV.reverseMax, MAX_SPEED);
  p.speed = Math.abs(d.v);
}
function checkScenery() {
  const p = player;
  if (Math.abs(p.x) <= 1) return; // roadside objects only stand off the road
  const seg = segAt(p.z);
  for (const sp of seg.sprites) {
    const lat = carExtent(p).lat;
    if (!sp.hit || Math.abs(p.x - sp.offset) >= lat + sp.hit) continue;
    const v = p.speed / MAX_SPEED, back = alongSpeed(p) >= 0;
    p.speed = Math.min(p.speed, MAX_SPEED * 0.12);
    if (p.drive) p.drive.v = clamp(p.drive.v, -p.speed, p.speed);
    const into = mod(p.z - seg.z1, L);                // back to just outside the obstacle's segment, on the side we came from
    p.dist += back ? -(into + 5) : (SEG_LEN - into + 5);
    p.z = zOf(p.dist);
    const side = sp.offset > 0 ? -1 : 1;    // and beside it, on the road side, so we cannot get stuck
    p.x = clamp(sp.offset + side * (lat + sp.hit + 0.03), -X_LIMIT, X_LIMIT);
    contact(v, v > 0.3, sp.offset > 0 ? 1 : -1);
    return;
  }
}
function updateLaps(c) {
  const done = Math.floor(c.dist / L);
  if (done <= c.lapsDone) return;
  c.lapsDone = done;
  if (c.finished) return;
  const over = c.dist - done * L;
  const cross = clamp(S.raceTime - (c.speed > 1 ? over / c.speed : 0), 0, S.raceTime);
  if (c.isPlayer) onPlayerLap(done, cross);
  if (done >= S.laps) {
    c.finished = true; c.finishTime = cross; S.finishOrder.push(c);
    if (c.isPlayer) finishRace();
  }
}
function onPlayerLap(done, cross) {
  const lapTime = cross - S.lapStart;
  S.lapStart = cross; S.lastLap = lapTime;
  if (S.raceBestLap === null || lapTime < S.raceBestLap) S.raceBestLap = lapTime;
  let rec = false;
  if (records.bestLap === null || lapTime < records.bestLap) {
    records.bestLap = lapTime; S.newLapRecord = true; rec = true; saveRecords();
  }
  if (done >= S.laps) return;
  const label = S.laps - done === 1 ? 'FINAL LAP' : 'LAP ' + (done + 1);
  showMsg(rec ? label + '  -  RECORD ' + fmtTime(lapTime) : label, 2.2, rec ? '#ffd27a' : '#ffffff');
  audio.tone(660, 0, 0.15, 0.16); audio.tone(990, 0.12, 0.25, 0.16);
  announce('Lap ' + (done + 1) + ' of ' + S.laps + '. Position ' + ordinal(currentPosition()) +
    '. Last lap ' + fmtTime(lapTime) + (rec ? ', a new record.' : '.'));
}
function finishRace() {
  S.phase = 'finished'; S.finishDelay = 1.6; S.finishShown = false;
  S.finishPos = S.finishOrder.indexOf(player) + 1;
  S.finishTime = player.finishTime;
  const prev = records.bestRace[S.laps];
  S.newRaceRecord = prev === null || S.finishTime < prev;
  if (S.newRaceRecord) records.bestRace[S.laps] = S.finishTime;
  saveRecords();
  showMsg(S.finishPos === 1 ? 'YOU WIN!' : 'FINISHED ' + ordinal(S.finishPos).toUpperCase(), 2.4, '#ffd27a');
  audio.tone(523, 0, 0.18, 0.18); audio.tone(659, 0.15, 0.18, 0.18); audio.tone(784, 0.3, 0.45, 0.18);
  updateChrome();
}
// Simple driver used for the title-screen demo and the cool-down lap after the finish.
function autopilot(c, pace) {
  const ahead = curveAhead(c.z, 30);
  const target = MAX_SPEED * pace * (ahead >= 6 ? 0.82 : (ahead >= 5 ? 0.9 : 1));
  let wi = LANE_X.indexOf(c.autoLane);
  if (wi < 0) wi = 1;
  if (laneBlocked(c, LANE_X[wi], SEG_LEN * 10)) {
    let best = -1, bd = 9;
    for (let i = 0; i < LANE_X.length; i++) {
      if (Math.abs(i - wi) < bd && !laneBlocked(c, LANE_X[i], SEG_LEN * 10)) { best = i; bd = Math.abs(i - wi); }
    }
    if (best >= 0) wi = best;
  }
  c.autoLane = LANE_X[wi];
  // aim at a point on the chosen lane some distance ahead, and steer smoothly toward it
  let steer;
  if (c.drive && c.drive.init) {
    const look = Math.max(8, Math.abs(c.drive.v) * WS * 0.6), dx = (c.autoLane - c.x) * LATU;
    steer = steerToward(c, clamp(Math.atan2(dx, look), -0.35, 0.35));
  }
  const err = c.autoLane - c.x;
  return { accel: c.speed < target, brake: c.speed > target * 1.1, left: err < -0.06, right: err > 0.06, steer: steer };
}
function stepCars(h, inp, racing) {
  updatePlayer(h, inp);
  for (const r of rivals) updateRival(r, h, racing);
  separateRivals();
  collideRivals();
  checkScenery();
  if (racing) for (const c of allCars) updateLaps(c);
  for (const c of allCars) rideStep(c, h);          // suspension and jumps, at the fixed physics rate
  const seg = segAt(player.z), adv = alongSpeed(player) * h / SEG_LEN;
  bgOff.sky = mod(bgOff.sky + 0.0002 * seg.curve * adv, 1);
  bgOff.far = mod(bgOff.far + 0.0006 * seg.curve * adv, 1);
  bgOff.mid = mod(bgOff.mid + 0.0011 * seg.curve * adv, 1);
  bgOff.near = mod(bgOff.near + 0.0017 * seg.curve * adv, 1);
}

// ---------------------------------------------------------------- input state
const keys = { accel: false, brake: false, left: false, right: false };
const touchKeys = { accel: false, brake: false, left: false, right: false };
const touchIds = {};
function readInput() {
  return { accel: keys.accel || touchKeys.accel, brake: keys.brake || touchKeys.brake,
    left: keys.left || touchKeys.left, right: keys.right || touchKeys.right };
}
function clearInput() {
  for (const k in keys) keys[k] = false;
  for (const k in touchKeys) touchKeys[k] = false;
  for (const k in touchIds) touchIds[k].clear();
  Array.prototype.forEach.call(document.querySelectorAll('.tbtn.on'), function (b) { b.classList.remove('on'); });
}

// ---------------------------------------------------------------- rendering
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 1, H = 1, DPR = 1, F = 1, HORIZON = 0, CAR_Y = 0, needResize = true, bg = null, vignette = null;
let reducedMotion = false;
try {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion = mq.matches;
  const onMotion = function (e) { reducedMotion = e.matches; };
  if (mq.addEventListener) mq.addEventListener('change', onMotion);
  else if (mq.addListener) mq.addListener(onMotion);
} catch (e) { reducedMotion = false; }

// ---------------------------------------------------------------- 3D renderer (Three.js)
const WS = 0.01;        // world units -> metres-ish scene units
const TREE_TOTAL = 23000;
const LAT = 0.3;        // road half-widths -> scene units multiplier is ROAD_HALF * LAT * WS... see latU()
const LATU = ROAD_HALF * WS * LAT / 1;   // scene units per road half-width (x = 1 is the road edge)
const SUN = new THREE.Vector3(-0.45, 0.17, -0.87).normalize();
const CAR_VIS_W = CAR_HALF * 2 * LATU;   // visible car width in scene units

// ---- weather clock (rain, wet road, lightning); T cycles the mode
const WX = { clock: 12, rain: 0, wet: 0, flash: 0, mode: 'auto', hold: null };
// Cinematic cameras look back along the road, so they need trees and cars behind the player too.
const VIEW = { wide: false };
try { const m = /[?&]weather=(rain|wet|dry)/.exec(location.search); if (m) WX.mode = m[1]; } catch (e) { /* no query string */ }
let sparkCool = 0;
function weatherStep(h) {
  WX.clock += h;
  if (sparkCool > 0) sparkCool -= h;
  const t = WX.clock % 90; // 0-30 dry, 30-36 rain builds, 36-62 downpour, 62-68 eases, 68-86 mirror road dries
  let rainT = t < 30 ? 0 : t < 36 ? (t - 30) / 6 : t < 62 ? 1 : t < 68 ? 1 - (t - 62) / 6 : 0;
  let wetT = t < 30 ? 0 : t < 40 ? (t - 30) / 10 : t < 68 ? 1 : t < 86 ? 1 - (t - 68) / 18 : 0;
  if (WX.mode === 'rain') { rainT = 1; wetT = 1; } else if (WX.mode === 'wet') { rainT = 0; wetT = 1; } else if (WX.mode === 'dry') { rainT = 0; wetT = 0; }
  if (WX.hold) { rainT = WX.hold.rain; wetT = WX.hold.wet; }
  WX.rain += (rainT - WX.rain) * Math.min(1, h * 1.5);
  WX.wet += (wetT - WX.wet) * Math.min(1, h * 0.8);
  if (WX.rain > 0.7 && Math.random() < h * 0.12) WX.flash = 1;
  if (WX.flash > 0) WX.flash = Math.max(0, WX.flash - h * 3.2);
}
window.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !e.key || e.key.toLowerCase() !== 't') return;
  const order = ['auto', 'rain', 'wet', 'dry'];
  WX.mode = order[(order.indexOf(WX.mode) + 1) % order.length];
  showMsg('WEATHER: ' + WX.mode.toUpperCase(), 1.1, '#bcd4ff');
});

// ---- the road as a 3D ribbon: heading and height per segment
const TR = { x: null, y: null, z: null, th: null };
function buildCenterline() {
  const n = NSEG, segs = track.segs, K = 0.0022;
  const th = new Float64Array(n + 1), x = new Float64Array(n + 1), z = new Float64Array(n + 1), y = new Float64Array(n + 1);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += segs[i].curve * K;
  const bias = (Math.PI * 2 - sum) / n;       // the lap must turn once round, so the loop closes
  for (let i = 0; i < n; i++) {
    th[i + 1] = th[i] + segs[i].curve * K + bias;
    const mid = (th[i] + th[i + 1]) / 2;
    x[i + 1] = x[i] + Math.sin(mid) * SEG_LEN * WS;
    z[i + 1] = z[i] - Math.cos(mid) * SEG_LEN * WS;
    y[i] = segs[i].p1y * WS;
  }
  y[n] = segs[n - 1].p2y * WS;
  const ex = x[n], ez = z[n];
  for (let i = 0; i <= n; i++) { x[i] -= ex * i / n; z[i] -= ez * i / n; }
  TR.x = x; TR.y = y; TR.z = z; TR.th = th; TR.bias = bias;
}
const _tp = { x: 0, y: 0, z: 0, fx: 0, fz: 0, rx: 0, rz: 0 };
function trackAt(zw, o) {
  const zz = mod(zw, L) / SEG_LEN;
  let i = Math.floor(zz); if (i >= NSEG) i = NSEG - 1;
  const t = zz - i;
  o.x = TR.x[i] + (TR.x[i + 1] - TR.x[i]) * t;
  o.y = TR.y[i] + (TR.y[i + 1] - TR.y[i]) * t;
  o.z = TR.z[i] + (TR.z[i + 1] - TR.z[i]) * t;
  const a = TR.th[i] + (TR.th[i + 1] - TR.th[i]) * t;
  o.fx = Math.sin(a); o.fz = -Math.cos(a); o.rx = -o.fz; o.rz = o.fx;
  return o;
}
// scene position at track distance zw (world units) and lateral x (road half-widths)
function worldPos(zw, xl, o) {
  trackAt(zw, _tp);
  const lat = xl * LATU;
  o.x = _tp.x + _tp.rx * lat; o.y = _tp.y; o.z = _tp.z + _tp.rz * lat;
  return o;
}

function h01(a, b) {
  let x = (a * 374761393 + b * 668265263) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
// ---- procedural textures
function noiseCanvas(w, h, seed, fn) {
  const c = makeCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), rnd = mulberry32(seed);
  fn(im.data, w, h, rnd);
  g.putImageData(im, 0, 0);
  return c;
}
function heightToNormal(hf, w, h, strength) {
  const c = makeCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const l = hf[y * w + (x + w - 1) % w], r = hf[y * w + (x + 1) % w], u = hf[((y + h - 1) % h) * w + x], dn = hf[((y + 1) % h) * w + x];
      let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
      const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const o = (y * w + x) * 4;
      d[o] = (nx * il * 0.5 + 0.5) * 255; d[o + 1] = (ny * il * 0.5 + 0.5) * 255; d[o + 2] = (nz * il * 0.5 + 0.5) * 255; d[o + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}
function smoothNoise(w, h, cell, rnd) { // tileable value noise in 0..1
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), grid = new Float32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = y / cell, y0 = Math.floor(fy) % gh, y1 = (y0 + 1) % gh, ty = fy - Math.floor(fy), sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < w; x++) {
      const fx = x / cell, x0 = Math.floor(fx) % gw, x1 = (x0 + 1) % gw, tx = fx - Math.floor(fx), sx = tx * tx * (3 - 2 * tx);
      const a = grid[y0 * gw + x0], b = grid[y0 * gw + x1], c = grid[y1 * gw + x0], d = grid[y1 * gw + x1];
      out[y * w + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}
function makeRoadTextures() {
  const w = 512, h = 1024, rnd = mulberry32(99);
  const fine = new Float32Array(w * h);
  for (let i = 0; i < fine.length; i++) fine[i] = rnd();
  const n1 = smoothNoise(w, h, 3, rnd), n2 = smoothNoise(w, h, 16, rnd), n3 = smoothNoise(w, h, 64, rnd);
  // rubber mask: dark carbon in the wheel tracks of each lane
  const rub = new Float32Array(w * h);
  for (let x = 0; x < w; x++) {
    const u = x / w;
    let m = 0;
    for (let i = 0; i < LANES; i++) {
      for (let sd = -1; sd <= 1; sd += 2) {
        const c = (i + 0.5 + sd * 0.21) / LANES, d = Math.abs(u - c);
        m = Math.max(m, 1 - Math.min(1, Math.max(0, (d - 0.012) / 0.026)));
      }
    }
    for (let y = 0; y < h; y++) rub[y * w + x] = m;
  }
  const hf = new Float32Array(w * h);
  const alb = noiseCanvas(w, h, 1, function (d) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 4, r = rub[i] * (0.55 + 0.45 * n2[i]);
        const stone = fine[i] * 0.55 + n1[i] * 0.45;
        let v = 118 + 50 * (stone - 0.5) + 14 * (n3[i] - 0.5) + 8 * (n2[i] - 0.5);
        v *= 1 - 0.78 * r;                         // carbon rubber
        d[o] = v * 0.98; d[o + 1] = v * 0.97; d[o + 2] = v * 1.04; d[o + 3] = 255;
        hf[i] = (stone * 1.0 + n1[i] * 0.3) * (1 - 0.7 * r);
      }
    }
  });
  const g = alb.getContext('2d');
  g.fillStyle = 'rgba(236,230,210,0.92)';
  const lw = Math.round(w * 0.012);
  g.fillRect(Math.round(w * 0.03), 0, lw, h); g.fillRect(Math.round(w * 0.97) - lw, 0, lw, h);
  for (let i = 1; i < LANES; i++) g.fillRect(Math.round(w * i / LANES) - lw / 2, 0, lw, Math.round(h * 0.5)); // dashed dividers
  const rough = noiseCanvas(w, h, 2, function (d) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = i * 4, r = rub[i];
        const dry = 0.86 - 0.22 * r + 0.1 * (fine[i] - 0.5);
        const pud = Math.min(1, Math.max(0, (n3[i] * 0.7 + n2[i] * 0.3 - 0.42) * 6)); // puddle mask
        d[o] = dry * 255; d[o + 1] = Math.min(1, pud + 0.25 * r) * 255; d[o + 2] = 0; d[o + 3] = 255;
      }
    }
  });
  // mark the painted lines as rough and dry
  const rg = rough.getContext('2d');
  rg.fillStyle = 'rgb(235,0,0)';
  rg.fillRect(Math.round(w * 0.03), 0, lw, h); rg.fillRect(Math.round(w * 0.97) - lw, 0, lw, h);
  for (let i = 1; i < LANES; i++) rg.fillRect(Math.round(w * i / LANES) - lw / 2, 0, lw, Math.round(h * 0.5));
  const nm = heightToNormal(hf, w, h, 5.0);
  function tex(c, srgb) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  return { map: tex(alb, true), normal: tex(nm, false), rough: tex(rough, false) };
}
function makeGrassTextures() {
  const w = 256, h = 256, rnd = mulberry32(5), a = smoothNoise(w, h, 2, rnd), b = smoothNoise(w, h, 16, rnd), hf = new Float32Array(w * h);
  const alb = noiseCanvas(w, h, 3, function (d) {
    for (let i = 0; i < w * h; i++) {
      const v = 0.62 + 0.5 * (a[i] - 0.5) + 0.4 * (b[i] - 0.5), o = i * 4;
      d[o] = 255 * v; d[o + 1] = 255 * v; d[o + 2] = 255 * v; d[o + 3] = 255; hf[i] = a[i];
    }
  });
  const nm = heightToNormal(hf, w, h, 3.0);
  const t1 = new THREE.CanvasTexture(alb), t2 = new THREE.CanvasTexture(nm);
  [t1, t2].forEach(function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; });
  t1.colorSpace = THREE.SRGBColorSpace;
  return { map: t1, normal: t2 };
}

// ---- renderer, scene, lights
let GL_OK = true, renderer = null, scene = null, cam = null, glc = null;
const U = { uWet: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 } };
let sunLight = null, hemi = null, fillLight = null, flashLight = null, lampLight = null, spotL = null, spotR = null, pmrem = null, envScene = null, envRT = null, envStamp = -9;
let skyMesh = null, envSky = null, skyMat = null;
const FOGC = new THREE.Color(0x93607a);
try {
  glc = document.createElement('canvas');
  glc.id = 'gl';
  glc.setAttribute('aria-hidden', 'true');
  glc.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block';
  canvas.parentNode.insertBefore(glc, canvas);
  renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x93607a, 0.0042);
  cam = new THREE.PerspectiveCamera(62, 1, 0.1, 1600);
} catch (e) { GL_OK = false; }

function patchRoad(mat) {
  mat.onBeforeCompile = function (sh) {
    sh.uniforms.uWet = U.uWet;
    sh.fragmentShader = 'uniform float uWet;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(1.0, 0.5, uWet);')
      .replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n float wetPud = texelRoughness.g;\n float wetR = mix(0.2, 0.025, wetPud);\n roughnessFactor = mix(texelRoughness.r, wetR, uWet);')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a = 1.0 - uWet * (0.5 + 0.5 * wetPud);');
  };
}
function patchSway(mat) {
  mat.onBeforeCompile = function (sh) {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uRain = U.uRain;
    sh.vertexShader = 'uniform float uTime; uniform float uRain;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n float sw = clamp(position.y / 10.0, 0.0, 1.0); sw *= sw;\n' +
      ' float ph = instanceMatrix[3][0] * 0.31 + instanceMatrix[3][2] * 0.17;\n' +
      ' transformed.x += sin(uTime * 1.3 + ph) * 0.35 * sw * (1.0 + uRain * 2.0);\n transformed.z += cos(uTime * 1.1 + ph * 1.7) * 0.25 * sw * (1.0 + uRain * 2.0);');
  };
}

// ---- sky dome: gradient, sun, mountains and shaded, drifting cloud layers (also the reflection source)
const SKY_FRAG = [
  'varying vec3 vDir; uniform float uTime; uniform vec3 uSun; uniform float uStorm; uniform float uFlash; uniform vec3 uFog;',
  'uniform vec3 uCH; uniform vec3 uCL; uniform vec3 uCM; uniform vec3 uCZ; uniform vec3 uSunCol; uniform vec3 uCB; uniform vec3 uCR; uniform vec3 uM0; uniform vec3 uM1; uniform float uStars;',
  'float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }',
  'float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }',
  'float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return s; }',
  'vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }',
  'void main(){',
  ' vec3 d = normalize(vDir); float hgt = d.y;',
  ' vec3 cH = lin(uCH), cL = lin(uCL), cM = lin(uCM), cZ = lin(uCZ);',
  ' vec3 col = mix(cH, cL, smoothstep(0.0, 0.14, hgt)); col = mix(col, cM, smoothstep(0.1, 0.45, hgt)); col = mix(col, cZ, smoothstep(0.4, 1.0, hgt));',
  ' float sd = max(dot(d, uSun), 0.0);',
  ' vec3 sunCol = lin(uSunCol);',
  ' col += sunCol * (pow(sd, 6.0) * 0.35 + pow(sd, 40.0) * 0.7);',
  ' col += sunCol * 14.0 * smoothstep(0.9993, 0.9998, sd);',
  ' vec3 storm = lin(vec3(0.20,0.22,0.27)) * (0.6 + 0.8*smoothstep(0.0,0.5,hgt));',
  ' col = mix(col, storm, uStorm * 0.85);',
  ' float az = atan(d.x, d.z);',
  ' if (hgt > 0.0) {',
  '  vec2 p = d.xz / (hgt + 0.22);',
  '  if (uStars > 0.01) { vec2 sc = p * 180.0; float st = step(0.996, h21(floor(sc))) * smoothstep(0.45, 0.0, length(fract(sc) - 0.5)); col += vec3(0.85, 0.9, 1.0) * st * smoothstep(0.06, 0.35, hgt) * uStars * (0.35 + 0.65 * h21(floor(sc) + 3.1)); }',
  '  for (int L = 0; L < 2; L++) {',
  '   float sc = L == 0 ? 0.55 : 1.15; vec2 q = p * sc + vec2(uTime * (L==0?0.006:0.012), float(L)*7.3);',
  '   float dens = fbm(q);',
  '   float c0 = mix(0.52, 0.30, uStorm);',
  '   float cl = smoothstep(c0, c0 + 0.22, dens) * smoothstep(0.0, 0.10, hgt);',
  '   float dl = fbm(q + uSun.xz * 0.28);',
  '   float lit = clamp((dens - dl) * 3.2 + 0.55, 0.0, 1.0);',
  '   vec3 body = lin(uCB), rim = lin(uCR);',
  '   vec3 cc = mix(body, rim, lit * (1.0 - uStorm*0.85));',
  '   cc += sunCol * pow(sd, 5.0) * (1.0 - dens) * 1.5 * (1.0 - uStorm);',
  '   cc = mix(cc, storm * 0.55, uStorm*0.7);',
  '   cc += uFlash * lin(vec3(0.5,0.55,0.8));',
  '   col = mix(col, cc, cl * (L==0 ? 0.55 : 0.92));',
  '  }',
  ' }',
  ' for (int M = 0; M < 2; M++) {',
  '  float r = (M==0 ? 0.03 : 0.012) + (M==0 ? 0.07 : 0.035) * fbm(vec2(az * (M==0?2.0:4.0) + float(M)*5.0, 1.7));',
  '  vec3 mc = mix(lin(uM0), lin(uM1), float(M)); mc = mix(mc, cH, M==0 ? 0.55 : 0.25); mc = mix(mc, storm*0.5, uStorm*0.8);',
  '  col = mix(col, mc, smoothstep(r + 0.004, r - 0.004, hgt));',
  ' }',
  ' col = mix(col, uFog, smoothstep(0.0, -0.05, hgt) );',
  ' gl_FragColor = vec4(col, 1.0);',
  '}'
].join('\n');
if (GL_OK) {
  skyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uSun: { value: SUN }, uStorm: { value: 0 }, uFlash: { value: 0 }, uFog: { value: new THREE.Color(0x93607a) },
      uCH: { value: new THREE.Vector3() }, uCL: { value: new THREE.Vector3() }, uCM: { value: new THREE.Vector3() }, uCZ: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Vector3() },
      uCB: { value: new THREE.Vector3() }, uCR: { value: new THREE.Vector3() }, uM0: { value: new THREE.Vector3() }, uM1: { value: new THREE.Vector3() }, uStars: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false
  });
  skyMat.uniforms.uFog.value.convertSRGBToLinear();
  const sg = new THREE.SphereGeometry(50, 48, 32);
  skyMesh = new THREE.Mesh(sg, skyMat); skyMesh.frustumCulled = false; skyMesh.renderOrder = -100;
  scene.add(skyMesh);
  envScene = new THREE.Scene();
  envSky = new THREE.Mesh(sg, skyMat); envSky.frustumCulled = false;
  envScene.add(envSky);
  pmrem = new THREE.PMREMGenerator(renderer);

  hemi = new THREE.HemisphereLight(0x8a70c0, 0x7a4a30, 0.55);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xffa868, 3.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const sc = sunLight.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 1; sc.far = 220;
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.06;
  scene.add(sunLight); scene.add(sunLight.target);
  fillLight = new THREE.DirectionalLight(0xff7a50, 0.45);   // light bouncing back off the warm horizon
  fillLight.position.set(SUN.x * -1, 0.25, SUN.z * -1);
  scene.add(fillLight);
  flashLight = new THREE.PointLight(0xffa040, 0, 26, 2);
  scene.add(flashLight);
  lampLight = new THREE.PointLight(0xffc489, 0, 34, 2);    // at night: a street lamp at the roadside above the car
  scene.add(lampLight);
}

// ---- world meshes: road, kerbs, verge, start line, scenery, forest
const ZONE_COL = { harbor: 0x55704a, cliff: 0x4b5d3a, beach: 0xc2ac7a, pines: 0x3a5230 };
let roadMat = null;
function ribbon(off0, off1, y0, color, zoneCols, uvScale, doubleSide, extra) {
  // strip between lateral offsets off0..off1 (scene units, signed) along the whole lap
  const n = NSEG, pos = new Float32Array((n + 1) * 2 * 3), uv = new Float32Array((n + 1) * 2 * 2), col = new Float32Array((n + 1) * 2 * 3), idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const a = TR.th[i], rx = Math.cos(a), rz = Math.sin(a);
    for (let k = 0; k < 2; k++) {
      const o = k ? off1 : off0, p = (i * 2 + k);
      pos[p * 3] = TR.x[i] + rx * o; pos[p * 3 + 1] = TR.y[i] + y0; pos[p * 3 + 2] = TR.z[i] + rz * o;
      uv[p * 2] = o / uvScale; uv[p * 2 + 1] = i * SEG_LEN * WS / uvScale;
      c.set(zoneCols ? ZONE_COL[track.segs[Math.min(i, n - 1)].zone] : color);
      const sh = zoneCols && (Math.floor(i / RUMBLE_SEGS) % 2) ? 0.93 : 1;
      col[p * 3] = c.r * sh; col[p * 3 + 1] = c.g * sh; col[p * 3 + 2] = c.b * sh;
    }
    if (i < n) { const p = i * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  if (extra) extra(g);
  return g;
}
function buildWorld() {
  const n = NSEG, half = LATU, rt = makeRoadTextures(), gt = makeGrassTextures();
  // road surface
  const rg = ribbon(-half, half, 0, 0xffffff, false, 1, false, null);
  const ruv = rg.attributes.uv;
  for (let i = 0; i <= n; i++) for (let k = 0; k < 2; k++) { ruv.setXY(i * 2 + k, k, i / 8); }
  roadMat = new THREE.MeshStandardMaterial({ map: rt.map, normalMap: rt.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: rt.rough, roughness: 1, metalness: 0, envMapIntensity: 1.0 });
  patchRoad(roadMat);
  const road = new THREE.Mesh(rg, roadMat); road.receiveShadow = true; scene.add(road);
  // verge both sides
  const gm = new THREE.MeshStandardMaterial({ map: gt.map, normalMap: gt.normal, vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const kerbOut = half + 1.0;
  [[kerbOut, 420], [-420, -kerbOut]].forEach(function (r) {
    const m = new THREE.Mesh(ribbon(r[0], r[1], -0.06, 0xffffff, true, 9, true, null), gm);
    m.receiveShadow = true; scene.add(m);
  });
  // kerbs, striped every few segments
  const kp = [], kc = [], red = new THREE.Color(0xc4403f), wht = new THREE.Color(0xece6da);
  for (let i = 0; i < n; i++) {
    const c = (Math.floor(i / RUMBLE_SEGS) % 2) ? red : wht, a0 = TR.th[i], a1 = TR.th[i + 1];
    for (let s = -1; s <= 1; s += 2) {
      const o0 = s * half, o1 = s * kerbOut;
      const p = [
        [TR.x[i] + Math.cos(a0) * o0, TR.y[i] + 0.03, TR.z[i] + Math.sin(a0) * o0], [TR.x[i] + Math.cos(a0) * o1, TR.y[i] + 0.03, TR.z[i] + Math.sin(a0) * o1],
        [TR.x[i + 1] + Math.cos(a1) * o0, TR.y[i + 1] + 0.03, TR.z[i + 1] + Math.sin(a1) * o0], [TR.x[i + 1] + Math.cos(a1) * o1, TR.y[i + 1] + 0.03, TR.z[i + 1] + Math.sin(a1) * o1]
      ];
      [0, 1, 2, 1, 3, 2].forEach(function (q) { kp.push(p[q][0], p[q][1], p[q][2]); kc.push(c.r, c.g, c.b); });
    }
  }
  const kg = new THREE.BufferGeometry();
  kg.setAttribute('position', new THREE.Float32BufferAttribute(kp, 3)); kg.setAttribute('color', new THREE.Float32BufferAttribute(kc, 3));
  kg.computeVertexNormals();
  const kerb = new THREE.Mesh(kg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }));
  kerb.receiveShadow = true; scene.add(kerb);
  // chequered start line, two segments long
  const cc = makeCanvas(256, 64), cg = cc.getContext('2d');
  for (let y = 0; y < 2; y++) for (let x = 0; x < 10; x++) { cg.fillStyle = (x + y) % 2 ? '#1d1a22' : '#f4f0e8'; cg.fillRect(x * 25.6, y * 32, 26, 32); }
  const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 8;
  const sg = ribbon(-half, half, 0.02, 0xffffff, false, 1, false, null);
  const sidx = []; for (let i = START_SEG; i < START_SEG + 2; i++) sidx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  sg.setIndex(sidx);
  const suv = sg.attributes.uv; for (let i = 0; i <= n; i++) for (let k = 0; k < 2; k++) suv.setXY(i * 2 + k, k, (i - START_SEG) / 2);
  const start = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: ct, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  start.receiveShadow = true; scene.add(start);
}

// ---- trees (instanced, in chunks of the lap) with low-poly geometry
function mergeParts(parts) {
  const P = [], N = [], C = [];
  for (const pt of parts) {
    const g = pt.geo.index ? pt.geo.toNonIndexed() : pt.geo.clone();
    if (pt.m) g.applyMatrix4(pt.m);
    if (pt.jit) {
      const p = g.attributes.position, nn = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const hsh = h01(Math.round(p.getX(i) * 40), Math.round(p.getY(i) * 40) * 7 + Math.round(p.getZ(i) * 40)) - 0.5;
        p.setXYZ(i, p.getX(i) + nn.getX(i) * hsh * pt.jit, p.getY(i) + nn.getY(i) * hsh * pt.jit, p.getZ(i) + nn.getZ(i) * hsh * pt.jit);
      }
    }
    const pos = g.attributes.position, nor = g.attributes.normal, col = new THREE.Color(pt.color);
    for (let i = 0; i < pos.count; i++) {
      P.push(pos.getX(i), pos.getY(i), pos.getZ(i)); N.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      const j = 1 + (h01(i * 31 + 7, P.length) - 0.5) * (pt.vj || 0.25);
      C.push(col.r * j, col.g * j, col.b * j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
function M4(x, y, z, sx, sy, sz, rx, ry, rz) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
  return m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx || 1, sy || 1, sz || 1));
}
const FOREST = { chunks: [], size: 48, geos: null };
function plantForest() {
  const rnd = mulberry32(777), segs = track.segs, wz = { harbor: 0.5, cliff: 0.9, beach: 0.45, pines: 2.4 };
  const cum = new Float64Array(NSEG);
  let acc = 0;
  for (let i = 0; i < NSEG; i++) { acc += (i > START_SEG + 6 && i < NSEG - 6) ? wz[segs[i].zone] : 0; cum[i] = acc; }
  for (let t = 0; t < TREE_TOTAL; t++) {
    const r = rnd() * acc;
    let lo = 0, hi = NSEG - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; }
    const s = segs[lo], side = rnd() < 0.5 ? -1 : 1, off = side * (2.7 + Math.pow(rnd(), 1.4) * 22), q = rnd();
    let ty = 0;
    if (s.zone === 'cliff' || s.zone === 'pines') ty = q < 0.72 ? 1 : 0;
    else if (s.zone === 'beach') ty = q < 0.7 ? 2 : 0;
    else ty = q < 0.45 ? 2 : 0;
    (s.inst || (s.inst = [])).push(off, 0.7 + rnd() * 0.8, ty);
  }
  document.documentElement.setAttribute('data-trees', String(TREE_TOTAL));
}
const TREE_VAR = [];
async function loadTreeModels() {
  const g = await gltfLoader.loadAsync('models/trees/scene.gltf');
  g.scene.updateMatrixWorld(true);
  const groups = [];
  g.scene.traverse(function (o) {
    if (!o.isMesh) return;
    let grp = groups.find(function (x) { return x.parent === o.parent; });
    if (!grp) { grp = { parent: o.parent, bark: null, leaf: null }; groups.push(grp); }
    if (/leaf/i.test(matName(o))) grp.leaf = o; else grp.bark = o;
  });
  groups.forEach(function (grp) {
    const bg = grp.bark.geometry.clone().applyMatrix4(grp.bark.matrixWorld), lg = grp.leaf.geometry.clone().applyMatrix4(grp.leaf.matrixWorld);
    bg.computeBoundingBox(); lg.computeBoundingBox();
    const box = bg.boundingBox.clone().union(lg.boundingBox), cx = (bg.boundingBox.min.x + bg.boundingBox.max.x) / 2, cz = (bg.boundingBox.min.z + bg.boundingBox.max.z) / 2;
    const k = 13 / (box.max.y - box.min.y), m = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
    bg.applyMatrix4(m); lg.applyMatrix4(m);
    const bm = grp.bark.material.clone(), lm = grp.leaf.material.clone();
    lm.alphaTest = 0.35; lm.alphaToCoverage = true; lm.transparent = false; lm.side = THREE.DoubleSide; lm.envMapIntensity = 0.5; bm.envMapIntensity = 0.4;
    [bm, lm].forEach(function (mat) { ['map', 'normalMap', 'roughnessMap'].forEach(function (key) { if (mat[key]) mat[key].anisotropy = 4; }); patchSway(mat); });
    TREE_VAR.push({ bark: { geo: bg, mat: bm }, leaf: { geo: lg, mat: lm } });
  });
}
function buildForest() {
  const segs = track.segs, size = FOREST.size, nCh = Math.ceil(NSEG / size), nV = TREE_VAR.length;
  const lists = [];
  for (let c = 0; c < nCh; c++) { const a = []; for (let v = 0; v < nV; v++) a.push([]); lists.push(a); }
  const tmp = { x: 0, y: 0, z: 0 }, rnd = mulberry32(4242);
  let count = 0;
  for (let i = 0; i < NSEG; i++) {
    const s = segs[i];
    if (!s.inst) continue;
    for (let k = 0; k < s.inst.length; k += 3) {
      worldPos(i * SEG_LEN + rnd() * SEG_LEN, s.inst[k], tmp);
      lists[Math.floor(i / size)][s.inst[k + 2] % nV].push(tmp.x, tmp.y - 0.05, tmp.z, s.inst[k + 1], rnd() * 6.283, rnd());
      count++;
    }
  }
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color();
  for (let c = 0; c < nCh; c++) {
    for (let ty = 0; ty < nV; ty++) {
      const a = lists[c][ty], cnt = a.length / 6;
      if (!cnt) continue;
      ['bark', 'leaf'].forEach(function (part) {
        const im = new THREE.InstancedMesh(TREE_VAR[ty][part].geo, TREE_VAR[ty][part].mat, cnt);
        for (let j = 0; j < cnt; j++) {
          const o = j * 6;
          e.set(0, a[o + 4], 0); q.setFromEuler(e);
          sv.set(a[o + 3], a[o + 3] * (0.9 + 0.3 * a[o + 5]), a[o + 3]); pv.set(a[o], a[o + 1], a[o + 2]);
          mt.compose(pv, q, sv); im.setMatrixAt(j, mt);
          if (part === 'leaf') { col.setRGB(0.82 + 0.18 * a[o + 5], 0.9 + 0.1 * (1 - a[o + 5]), 0.78 + 0.22 * a[o + 5]); im.setColorAt(j, col); }
        }
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.receiveShadow = false; im.castShadow = false; im.visible = false; im.frustumCulled = true;
        scene.add(im);
        FOREST.chunks.push({ mesh: im, chunk: c });
      });
    }
  }
  FOREST.count = count; FOREST.nCh = nCh;
}
function updateForest() {
  const pc = Math.floor(segAt(player.z).index / FOREST.size), nCh = FOREST.nCh, back = VIEW.wide ? 3 : 1;
  for (const c of FOREST.chunks) {
    let d = c.chunk - pc; if (d > nCh / 2) d -= nCh; if (d < -nCh / 2) d += nCh;
    c.mesh.visible = d >= -back && d <= 7;
    c.mesh.castShadow = d >= -1 && d <= 1;
  }
}

// ---- other scenery from the original layout: lamps, signs, billboards, gantry, rocks, lighthouse
const decor = { rocks: [] };
function buildScenery() {
  const segs = track.segs, tmp = { x: 0, y: 0, z: 0 };
  const lampGeo = mergeParts([
    { geo: new THREE.CylinderGeometry(0.1, 0.14, 7, 6), m: M4(0, 3.5, 0), color: 0x3a3a46 },
    { geo: new THREE.BoxGeometry(2.4, 0.12, 0.14), m: M4(1.1, 7.0, 0), color: 0x3a3a46 }
  ]);
  const lampHead = new THREE.BoxGeometry(0.9, 0.16, 0.4);
  const lamps = [], chev = [], boards = [];
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6a6670, roughness: 0.95, flatShading: true });
  const tex = {};
  function canvasTex(c) { if (!tex[c._k]) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; tex[c._k] = t; } return tex[c._k]; }
  let kk = 0;
  function key(c) { if (!c._k) c._k = 'k' + (kk++); return c; }
  function yawOf(zw, o) { trackAt(zw, _tp); o.yaw = Math.atan2(_tp.fx, -_tp.fz); return o; }
  for (let i = 0; i < NSEG; i++) {
    const s = segs[i], zw = i * SEG_LEN + SEG_LEN / 2;
    for (const sp of s.sprites) {
      const d = sp.def;
      if (d === SPR.tree || d === SPR.cypress || d === SPR.palm) { // collidable roadside trees join the forest
        (s.inst || (s.inst = [])).push(sp.offset, 1.0, d === SPR.tree ? 0 : d === SPR.cypress ? 1 : 2);
      } else if (d === SPR.lampOnLeft || d === SPR.lampOnRight) {
        worldPos(zw, sp.offset, tmp); const o = yawOf(zw, { x: tmp.x, y: tmp.y, z: tmp.z });
        o.flip = d === SPR.lampOnRight; lamps.push(o);
      } else if (d === SPR.chevRight || d === SPR.chevLeft) {
        worldPos(zw, sp.offset, tmp); chev.push(yawOf(zw, { x: tmp.x, y: tmp.y, z: tmp.z, c: d === SPR.chevRight ? SPR.chevRight.c : SPR.chevLeft.c }));
      } else if (d === SPR.rock) {
        worldPos(zw, sp.offset, tmp); decor.rocks.push({ x: tmp.x, y: tmp.y, z: tmp.z, s: 1.2 + h01(i, 3) * 1.4 });
      } else if (SPR.boards.indexOf(d) >= 0) {
        worldPos(zw, sp.offset, tmp); boards.push(yawOf(zw, { x: tmp.x, y: tmp.y, z: tmp.z, c: d.c }));
      } else if (d === SPR.lighthouse) {
        worldPos(zw, sp.offset, tmp);
        const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.3, 26, 14), new THREE.MeshStandardMaterial({ color: 0xece8e0, roughness: 0.7 }));
        body.position.y = 13; body.castShadow = true; g.add(body);
        for (let b = 0; b < 3; b++) { const band = new THREE.Mesh(new THREE.CylinderGeometry(1.72 - b * 0.28, 1.86 - b * 0.28, 3.0, 14), new THREE.MeshStandardMaterial({ color: 0xc8353b, roughness: 0.7 })); band.position.y = 4 + b * 8; g.add(band); }
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.2, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5, 2.4) }));
        lamp.position.y = 27.4; g.add(lamp);
        g.position.set(tmp.x, tmp.y, tmp.z); scene.add(g);
      } else if (d === SPR.gantry) {
        worldPos(zw, 0, tmp); const o = yawOf(zw, {});
        const g = new THREE.Group(), pm = new THREE.MeshStandardMaterial({ color: 0x35313f, roughness: 0.5, metalness: 0.4 });
        const w = 1.27 * LATU * 1.0;
        [-1, 1].forEach(function (sd) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 8, 0.5), pm); p.position.set(sd * w, 4, 0); p.castShadow = true; g.add(p); });
        const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * w + 0.5, 0.7, 0.6), pm); beam.position.y = 8; beam.castShadow = true; g.add(beam);
        const ban = new THREE.Mesh(new THREE.PlaneGeometry(2 * w, 2 * w * SPR.gantry.c.height / SPR.gantry.c.width), new THREE.MeshBasicMaterial({ map: canvasTex(key(SPR.gantry.c)), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
        ban.position.set(0, 8 - 0.35 - (w * SPR.gantry.c.height / SPR.gantry.c.width), 0.35); g.add(ban);
        g.position.set(tmp.x, tmp.y, tmp.z); g.rotation.y = -o.yaw; scene.add(g);
      }
    }
  }
  // lamps (instanced)
  const lm = new THREE.InstancedMesh(lampGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 }), Math.max(1, lamps.length));
  const hm = new THREE.InstancedMesh(lampHead, new THREE.MeshBasicMaterial({ color: new THREE.Color(5.0, 3.4, 1.8) }), Math.max(1, lamps.length));
  const mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  lamps.forEach(function (o, j) {
    e.set(0, -o.yaw + (o.flip ? Math.PI : 0), 0); q.setFromEuler(e);
    mt.compose(new THREE.Vector3(o.x, o.y, o.z), q, one); lm.setMatrixAt(j, mt);
    const hp = new THREE.Vector3(2.2, 6.9, 0).applyQuaternion(q).add(new THREE.Vector3(o.x, o.y, o.z));
    mt.compose(hp, q, one); hm.setMatrixAt(j, mt);
  });
  lm.castShadow = true; scene.add(lm); scene.add(hm);
  // chevrons and billboards: a textured plane on posts facing oncoming traffic
  function board(o, w, h, y0) {
    const g = new THREE.Group();
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTex(key(o.c)), transparent: true, alphaTest: 0.35, roughness: 0.6, emissive: 0x222222, emissiveMap: canvasTex(key(o.c)), side: THREE.DoubleSide }));
    pl.position.y = y0 + h / 2; pl.castShadow = true; g.add(pl);
    const pm = new THREE.MeshStandardMaterial({ color: 0x35313f, roughness: 0.6 });
    [-0.38, 0.38].forEach(function (f) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, y0 + 0.2, 6), pm); p.position.set(f * w, (y0 + 0.2) / 2, 0); g.add(p); });
    g.position.set(o.x, o.y, o.z); g.rotation.y = -o.yaw; scene.add(g);
  }
  chev.forEach(function (o) { board(o, 2.2, 1.8, 1.3); });
  boards.forEach(function (o) { board(o, 11, 11 * o.c.height / o.c.width, 4.2); });
  decor.rocks.forEach(function (r) {
    const m = new THREE.Mesh(rockGeo, rockMat); m.position.set(r.x, r.y + r.s * 0.4, r.z); m.scale.set(r.s * 1.3, r.s * 0.9, r.s); m.rotation.y = r.s * 7; m.castShadow = true; scene.add(m);
  });
}

// ---- cars: the McLaren F1 only, tinted per driver, with simple jump physics
const CAR_INFO = { mclaren: { url: 'models/mclaren_f1/scene.gltf' } };
const CARS = {};
const HIDE_RE = /^(floor|floormat|red_carpet|glas_sign|w_s_sign|carshadow|suport|supportlogo|McLaren_supportlogo|needforspeed|material)$/i;
const HEAD_RE = /^(headlight_1|headlight_2|headlightglass|headlight_glass)$/i;
const TAIL_RE = /^(rear_lamp|brakelight|brakelight_glass)$/i;
const BRAKE_RE = /^(rear_lamp|brakelight|brakelight_glass)$/i;
const TIRE_RE = /^(tire|tire_side)$/i;
const PAINT_RE = /^McLaren_F1_1993_By_Alex_Ka$/;
const gltfLoader = new GLTFLoader();
async function loadCarModels() {
  boot.phase(0.02, 0.5, 'Loading the McLaren F1');
  const g = await gltfLoader.loadAsync(CAR_INFO.mclaren.url);
  boot.phase(0.52, 0.02, 'Preparing the car');
  await boot.yieldFrame();
  CARS.mclaren = prepTexturedCar(g.scene);
  boot.phase(0.55, 0.28, 'Loading the coast road trees');
  await loadTreeModels();
  boot.phase(0.83, 0.05, 'Loading the soundtrack');
  await loadTrack();
}
function matName(o) { return (o.material && o.material.name) || ''; }
function prepTexturedCar(root) {
  const inner = new THREE.Group(), holder = new THREE.Group();
  inner.add(root); holder.add(inner);
  root.updateMatrixWorld(true);
  const drop = [], heads = new THREE.Box3(), tails = new THREE.Box3(), tires = new THREE.Box3(), mb = new THREE.Box3();
  root.traverse(function (o) {
    if (!o.isMesh) return;
    const n = matName(o);
    if (HIDE_RE.test(n)) { drop.push(o); return; }
    mb.setFromObject(o);
    if (HEAD_RE.test(n)) heads.union(mb);
    if (TAIL_RE.test(n)) tails.union(mb);
  });
  drop.forEach(function (o) { o.parent.remove(o); });
  const hc = heads.getCenter(new THREE.Vector3()), tc = tails.getCenter(new THREE.Vector3());
  const a = Math.atan2(hc.x - tc.x, hc.z - tc.z);       // turn the nose to +Z
  inner.rotation.y = -a; holder.updateMatrixWorld(true);
  root.traverse(function (o) {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach(function (m) {
      m.envMapIntensity = 1.25;
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach(function (k) { if (m[k]) m[k].anisotropy = 8; });
    });
    if (TIRE_RE.test(matName(o))) tires.union(new THREE.Box3().setFromObject(o));
  });
  const box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const minY = tires.isEmpty() ? box.min.y : tires.min.y;
  inner.position.set(-c.x, -minY, -c.z);
  holder.updateMatrixWorld(true);
  const wheelR = splitWheels(holder, inner);
  holder.scale.setScalar(1 / size.x);
  return { holder: holder, dims: { w: 1, l: size.z / size.x, h: (box.max.y - minY) / size.x, wheelR: wheelR / size.x } };
}
// The model has all four wheels merged into a few meshes. Cut them apart, so each wheel can turn on its own pivot.
function splitWheels(holder, inner) {
  const meshes = [], tireV = [[], [], [], []];
  inner.traverse(function (o) { if (o.isMesh) meshes.push(o); });
  const v = new THREE.Vector3();
  meshes.forEach(function (m) {
    if (!TIRE_RE.test(matName(m))) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); tireV[(v.x > 0 ? 1 : 0) + (v.z > 0 ? 2 : 0)].push(v.x, v.y, v.z); }
  });
  const wheels = [];
  tireV.forEach(function (a) {
    if (a.length < 9) return;
    const b = new THREE.Box3();
    for (let i = 0; i < a.length; i += 3) b.expandByPoint(v.set(a[i], a[i + 1], a[i + 2]));
    const ct = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    wheels.push({ c: ct, r: Math.max(sz.y, sz.z) / 2, hw: sz.x / 2, tris: [] });
  });
  if (wheels.length !== 4) return 0.3;
  const body = new THREE.Group();
  const pivots = wheels.map(function (w) { const g = new THREE.Group(); g.position.copy(w.c); g.userData.wheel = true; return g; });
  meshes.forEach(function (m) {
    let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const p = geo.attributes.position, n = p.count / 3, buckets = [[], [], [], [], []];
    for (let t = 0; t < n; t++) {
      const cx = (p.getX(t * 3) + p.getX(t * 3 + 1) + p.getX(t * 3 + 2)) / 3, cy = (p.getY(t * 3) + p.getY(t * 3 + 1) + p.getY(t * 3 + 2)) / 3, cz = (p.getZ(t * 3) + p.getZ(t * 3 + 1) + p.getZ(t * 3 + 2)) / 3;
      let k = 0;
      for (let w = 0; w < 4; w++) {
        const W = wheels[w];
        if (Math.abs(cx - W.c.x) < W.hw * 1.25 && Math.hypot(cy - W.c.y, cz - W.c.z) < W.r * 1.03) { k = w + 1; break; }
      }
      buckets[k].push(t);
    }
    const names = Object.keys(geo.attributes);
    function sub(tris, shift) {
      const g = new THREE.BufferGeometry();
      names.forEach(function (nm) {
        const a = geo.attributes[nm], arr = new a.array.constructor(tris.length * 3 * a.itemSize);
        for (let i = 0; i < tris.length; i++) for (let k = 0; k < 3; k++) for (let j = 0; j < a.itemSize; j++) arr[(i * 3 + k) * a.itemSize + j] = a.array[(tris[i] * 3 + k) * a.itemSize + j];
        if (nm === 'position' && shift) for (let i = 0; i < arr.length; i += 3) { arr[i] -= shift.x; arr[i + 1] -= shift.y; arr[i + 2] -= shift.z; }
        g.setAttribute(nm, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
      });
      return g;
    }
    function add(parent, tris, shift) {
      if (!tris.length) return;
      const mm = new THREE.Mesh(sub(tris, shift), m.material); mm.castShadow = true; mm.receiveShadow = true; parent.add(mm);
    }
    add(body, buckets[0], null);
    for (let w = 0; w < 4; w++) add(pivots[w], buckets[w + 1], wheels[w].c);
  });
  pivots.forEach(function (g) { body.add(g); });
  holder.remove(inner); holder.add(body);
  return wheels[0].r;
}
function makeCarObj(colorHex, isPlayer) {
  const t = CARS.mclaren, g = new THREE.Group(), brakeMats = [];
  g.matrixAutoUpdate = false;
  const h = t.holder.clone(true);
  h.traverse(function (o) {
    if (!o.isMesh) return;
    const n = matName(o);
    if (PAINT_RE.test(n)) { o.material = o.material.clone(); o.material.color.set(colorHex); }   // each driver gets a paint colour
    else if (isPlayer && BRAKE_RE.test(n)) {                                                        // brake lamps glow when braking
      o.material = o.material.clone(); o.material.emissive = new THREE.Color(1, 0.04, 0.03); o.material.emissiveIntensity = 0.4; brakeMats.push(o.material);
    }
  });
  g.add(h);
  const wheels = [];
  h.traverse(function (o) { if (o.userData && o.userData.wheel) wheels.push(o); });
  // axle positions in scene units, from the wheel pivots (model space, nose toward +Z), and a scale from
  // scene metres to the model's units, so the wheels can move along the body as the springs work
  const toScene = CAR_VIS_W * h.scale.x;
  let zf = 0, zr = 0, nf = 0, nr = 0;
  wheels.forEach(function (w) {
    w.userData.baseY = w.position.y;
    w.userData.front = w.position.z > 0;
    if (w.userData.front) { zf += w.position.z; nf++; } else { zr += w.position.z; nr++; }
  });
  const axF = nf ? zf / nf * toScene : 1.43, axR = nr ? -zr / nr * toScene : 1.43;
  g.userData = { brakeMats: brakeMats, dims: t.dims, wheels: wheels, R: t.dims.wheelR || 0.17, spin: 0,
    axF: clamp(axF, 0.6, 2.4), axR: clamp(axR, 0.6, 2.4), toModel: 1 / toScene };
  g.visible = false;
  return g;
}
function assignCars() {
  allCars.forEach(function (c) {
    if (c.obj) scene.remove(c.obj);
    c.obj = makeCarObj(c.isPlayer ? PLAYER_COLOR : c.color, c.isPlayer);
    scene.add(c.obj);
  });
}
function initCars() {
  assignCars();
  spotL = new THREE.SpotLight(0xfff0d8, 90, 90, 0.45, 0.6, 1.2); spotR = new THREE.SpotLight(0xfff0d8, 90, 90, 0.45, 0.6, 1.2);
  scene.add(spotL); scene.add(spotR); scene.add(spotL.target); scene.add(spotR.target);
}
const _pa = { x: 0, y: 0, z: 0 }, _pb = { x: 0, y: 0, z: 0 }, _pc = { x: 0, y: 0, z: 0 };
const _f = new THREE.Vector3(), _l = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0), _h = new THREE.Vector3();
const _m = new THREE.Matrix4();
// ---- the ride: every car is a body on two axles with springs and dampers (heave and pitch), run in the
// fixed physics step so it behaves the same at any frame rate. A tyre only pushes while it touches the road,
// so the car leaves the ground only where the road falls away faster than gravity and downforce pull it down.
const RIDE = {
  d0: 0.07,          // static spring deflection, m: also how far a wheel can drop before the tyre unloads
  comp: 0.10,        // bump-stop travel, m: the body never sinks further onto an axle
  droop: 0.09,       // how far a wheel hangs below its rest position when the tyre leaves the road, m
  zeta: 0.42,        // damping ratio
  g: 9.81 * 1.5,     // gravity, scaled for a weighty arcade feel
  down: 2.2,         // downforce at top speed, as a share of the car's weight
  hcg: 0.3,          // centre-of-mass height, m: the nose dips under braking and the tail squats under power
  wtBrake: 22,       // the weight transfer follows at most this much braking (m/s^2): the game's brakes are far
  wtPower: 12,       // stronger than a car's, and passing all of it through tipped the body like a see-saw
  wtTau: 0.22        // s: the transfer builds and fades this slowly, so stopping does not spring the nose up
};
function rideG(c) { const q = c.speed / MAX_SPEED; return RIDE.g * (1 + RIDE.down * q * q); }
// Smooth road height (Catmull-Rom through the segment points) and its slope per metre: no kinks under the tyres.
function groundAt(zw, o) {
  const zz = mod(zw, L) / SEG_LEN;
  let i = Math.floor(zz); if (i >= NSEG) i = NSEG - 1;
  const u = zz - i, y = TR.y;
  const p0 = y[(i + NSEG - 1) % NSEG], p1 = y[i], p2 = y[i + 1], p3 = y[(i + 2) % NSEG];
  const A = -p0 + 3 * p1 - 3 * p2 + p3, B = 2 * p0 - 5 * p1 + 4 * p2 - p3, C = p2 - p0;
  o.y = 0.5 * (((A * u + B) * u + C) * u + 2 * p1);
  o.slope = 0.5 * ((3 * A * u + 2 * B) * u + C) / (SEG_LEN * WS);
  return o;
}
const _gf = { y: 0, slope: 0 }, _gr = { y: 0, slope: 0 }, _g0 = { y: 0, slope: 0 }, _gc0 = { y: 0, slope: 0 };
function axles(c) {
  const ud = c.obj && c.obj.userData;
  return [(ud && ud.axF) || 1.43, (ud && ud.axR) || 1.43];
}
// Put the car on the road at rest: both tyres touching, springs at their static deflection.
// The ride follows the car's own heading: for the player that can point anywhere, for rivals it is the road's.
// v is the car's signed speed (m/s, negative in reverse); the axles sit a and b along that heading.
function rideFrame(c) {
  const d = c.drive && c.drive.init ? c.drive : null;
  const yaw = d ? d.yaw : 0, v = (d ? d.v : c.speed) * WS;
  return { cy: Math.cos(yaw), sy: Math.sin(yaw), v: v };
}
function groundAlong(c, off, f, o) {          // road height and slope (per metre along the car) at off metres ahead
  const zx = c.z + off * f.cy / WS, xx = c.x + off * f.sy / LATU;
  groundAt(zx, o);
  o.slope *= f.cy;                            // across the road it is level, so only the along-road part counts
  return o;
}
function rideSeat(c) {
  const R = c.ride, ax = axles(c), a = ax[0], b = ax[1], f = rideFrame(c), v = f.v;
  groundAlong(c, a, f, _gf); groundAlong(c, -b, f, _gr);
  R.th = Math.asin(clamp((_gf.y - _gr.y) / (a + b), -0.9, 0.9));
  R.y = _gr.y + b * Math.sin(R.th);
  R.vy = v * (_gf.slope * b + _gr.slope * a) / (a + b);
  R.w = v * (_gf.slope - _gr.slope) / (a + b);
  R.df = 0; R.dr = 0; R.wf = 0; R.wr = 0; R.z = c.z; R.pv = v; R.acc = 0; R.init = true;
  c.air = false; c.jy = 0;
}
function rideStep(c, h) {
  if (!TR.y) { c.air = false; c.jy = 0; return; }        // no 3D road without WebGL: nothing to ride on, nothing to draw
  const R = c.ride || (c.ride = { init: false });
  const f = rideFrame(c), v = f.v;
  if (!R.init || Math.abs(wrapDz(c.z - R.z)) * WS > Math.abs(v) * h + 0.5) { rideSeat(c); return; }   // first step, or the car was moved (crash push-back)
  R.z = c.z;
  const ax = axles(c), a = ax[0], b = ax[1], ab = a + b, G = rideG(c);
  groundAlong(c, a, f, _gf); groundAlong(c, -b, f, _gr);
  // the road was sampled where the car is now (after this step's move), so move the body first, then
  // compare body and road at the same instant
  R.y += h * R.vy; R.th = clamp(R.th + h * R.w, -0.6, 0.6);
  // springs scale with gravity plus downforce, so the car rides at the same height at every speed
  const k = G / RIDE.d0, kf = k * b / ab, kr = k * a / ab, cd = 2 * RIDE.zeta * Math.sqrt(k), cf = cd * b / ab, cr = cd * a / ab;
  let sn = Math.sin(R.th), cs = Math.cos(R.th);
  const df = R.y + a * sn - _gf.y, dr = R.y - b * sn - _gr.y;                         // spring deflection at each axle
  const vf = R.vy + a * cs * R.w - _gf.slope * v, vr = R.vy - b * cs * R.w - _gr.slope * v;
  const Ff = df < RIDE.d0 ? Math.max(0, kf * (RIDE.d0 - df) - cf * vf) : 0;             // per unit mass
  const Fr = dr < RIDE.d0 ? Math.max(0, kr * (RIDE.d0 - dr) - cr * vr) : 0;
  let tq = a * Ff - b * Fr;
  const raw = clamp((v - (R.pv === undefined ? v : R.pv)) / h, -60, 60); R.pv = v;
  R.acc = (R.acc || 0) + (clamp(raw, -RIDE.wtBrake, RIDE.wtPower) - (R.acc || 0)) * (1 - Math.exp(-h / RIDE.wtTau));   // limited and eased: no kicks
  if (Ff > 0 || Fr > 0) tq += R.acc * RIDE.hcg;                                          // weight transfer: braking dips the nose, power squats the tail
  if (Ff === 0 && Fr === 0) tq += 5 * (Math.atan2(R.vy * (v < 0 ? -1 : 1), Math.max(1, Math.abs(v))) - R.th) - 3 * R.w;   // in the air: aero keeps the nose near the flight path
  R.vy += h * (Ff + Fr - G);
  R.w += h * tq / (a * b);                                                               // pitch inertia m*a*b
  // bump stops: the body cannot sink more than comp onto an axle (an impulse at one axle leaves the other still)
  sn = Math.sin(R.th); cs = Math.cos(R.th);
  let d = R.y + a * sn - _gf.y;
  if (d < -RIDE.comp) {
    const D = -RIDE.comp - d, rel = R.vy + a * cs * R.w - _gf.slope * v;
    R.y += D * b / ab; R.th += D / ab;
    if (rel < 0) { R.vy -= rel * b / ab; R.w -= rel / ab; }
  }
  sn = Math.sin(R.th); cs = Math.cos(R.th);
  d = R.y - b * sn - _gr.y;
  if (d < -RIDE.comp) {
    const D = -RIDE.comp - d, rel = R.vy - b * cs * R.w - _gr.slope * v;
    R.y += D * a / ab; R.th -= D / ab;
    if (rel < 0) { R.vy -= rel * a / ab; R.w += rel / ab; }
  }
  sn = Math.sin(R.th);
  R.df = R.y + a * sn - _gf.y; R.dr = R.y - b * sn - _gr.y;
  R.wf = -clamp(R.df, -RIDE.comp, RIDE.droop); R.wr = -clamp(R.dr, -RIDE.comp, RIDE.droop);   // wheels stay on the road
  const wasAir = c.air;
  c.air = R.df > RIDE.droop + 0.02 && R.dr > RIDE.droop + 0.02;                           // both tyres visibly off the road
  groundAt(c.z, _g0); c.jy = R.y - _g0.y;
  if (wasAir && !c.air) {                                                                  // landing thump
    const impact = -Math.min(R.vy + a * cs * R.w - _gf.slope * v, R.vy - b * cs * R.w - _gr.slope * v);
    if (impact > 5 && c.isPlayer && S.phase !== 'title') {
      S.shake = Math.max(S.shake, Math.min(0.8, impact / 22));
      queueSparks(0, Math.min(0.6, impact / 40));
      audio.hit(Math.min(0.8, impact / 25));
    }
  }
}
// The chase camera's height. It rides on the road under the car, plus the car's own rise above the road
// slowed right down (0.45 s), so the springs' quick bob (about 2 Hz) no longer shakes the whole view while a
// jump still lifts it. cut: jump straight to the new heights (a new race, or after a cinematic).
const _gcc = { y: 0, slope: 0 };
function chaseHeights(ch, p, dt, back, cyy, cut) {
  groundAt(p.z, _gcc); groundAt(p.z - back * cyy / WS, _gc0);
  const rise = p.ride && p.ride.init ? (p.jy || 0) : 0;
  if (cut || ch.lift === undefined) ch.lift = rise;
  ch.lift += (rise - ch.lift) * (1 - Math.exp(-dt / 0.45));
  ch.lift = Math.max(ch.lift, rise - 1.0);                // a big jump: never let the car rise out of the frame
  const wantY = Math.max(_gcc.y + ch.lift + 2.7, _gc0.y + 1.6), wantL = _gcc.y + ch.lift + 1.2;
  if (cut) { ch.y = wantY; ch.l = wantL; return; }
  ch.y += (wantY - ch.y) * (1 - Math.exp(-dt / 0.14));
  ch.l += (wantL - ch.l) * (1 - Math.exp(-dt / 0.18));
}
function placeCar(c, dt) {
  const o = c.obj, rel = wrapDz(c.z - player.z);
  const vis = rel > (VIEW.wide ? -SEG_LEN * 160 : -1200) && rel < SEG_LEN * DRAW_DIST && (c.isPlayer || !director.solo());
  c._camHid = false;
  o.visible = vis;
  if (!o.visible) return;
  const R = c.ride || (c.ride = { init: false });
  if (!R.init) rideSeat(c);
  worldPos(c.z, c.x, _pc); trackAt(c.z, _tp);
  // body pitch from the ride model; heading from the road, turned by the player's own yaw (rivals follow the road)
  const cs = Math.cos(R.th), yaw = c.drive && c.drive.init ? c.drive.yaw : 0, cy = Math.cos(yaw), sy = Math.sin(yaw);
  const hx = _tp.fx * cy + _tp.rx * sy, hz = _tp.fz * cy + _tp.rz * sy;   // _tp.r* points to the road's right
  _f.set(hx * cs, Math.sin(R.th), hz * cs);
  c.vis = (c.vis || 0) + ((c.lean || 0) - (c.vis || 0)) * Math.min(1, dt * 8);
  _l.crossVectors(_Y, _f).normalize();
  if (!c.drive) _f.addScaledVector(_l, -c.vis * 0.1).normalize();   // rivals: the nose swings a little into lane changes
  _l.crossVectors(_Y, _f).normalize();
  _u.crossVectors(_f, _l).normalize();
  const s = CAR_VIS_W;
  _m.makeBasis(_l.clone().multiplyScalar(s), _u.clone().multiplyScalar(s), _f.clone().multiplyScalar(s));
  _m.setPosition(_pc.x, R.y + 0.02, _pc.z);
  o.matrix.copy(_m); o.matrixWorldNeedsUpdate = true;
  const ud = o.userData;
  ud.spin += (c.drive ? c.drive.v : c.speed) * WS * dt / (ud.R * CAR_VIS_W);   // backward in reverse
  ud.wheels.forEach(function (w) {
    w.rotation.order = 'YXZ';                                                       // steer about the upright first, then roll
    w.rotation.x = ud.spin;
    w.rotation.y = w.userData.front && c.drive ? -c.drive.steer : 0;
    if (w.userData.baseY !== undefined) w.position.y = w.userData.baseY + (w.userData.front ? R.wf : R.wr) * ud.toModel;
  });
  const brake = c.isPlayer && (keys.brake || touchKeys.brake);
  ud.brakeMats.forEach(function (m) { m.emissiveIntensity = brake ? 5 : 0.4 + 1.6 * NIGHT.t; });   // tail lights on at night
  (c._pos || (c._pos = new THREE.Vector3())).set(_pc.x, R.y, _pc.z);
  (c._l2 || (c._l2 = new THREE.Vector3())).copy(_l); (c._f2 || (c._f2 = new THREE.Vector3())).copy(_f);
}

// ---- sparks (3D line particles), rain streaks and road ripples
const MAXS = 800, spk = { p: new Float32Array(MAXS * 3), v: new Float32Array(MAXS * 3), life: new Float32Array(MAXS), max: new Float32Array(MAXS), n: 0 };
let sparkLines = null, sparkPos = null, sparkCol = null, rainLines = null, rippleMesh = null, rippleData = null;
const ripples = [];
function initFx() {
  sparkPos = new Float32Array(MAXS * 6); sparkCol = new Float32Array(MAXS * 6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
  g.setDrawRange(0, 0);
  sparkLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  sparkLines.frustumCulled = false; scene.add(sparkLines);
  // rain: wraps around the camera on the GPU
  const N = 9000, p = new Float32Array(N * 2 * 3), e = new Float32Array(N * 2), r = new Float32Array(N * 2), rnd = mulberry32(31);
  for (let i = 0; i < N; i++) {
    const x = rnd(), y = rnd(), z = rnd(), q = rnd();
    for (let k = 0; k < 2; k++) { const j = i * 2 + k; p[j * 3] = x; p[j * 3 + 1] = y; p[j * 3 + 2] = z; e[j] = k; r[j] = q; }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(p, 3)); rg.setAttribute('aEnd', new THREE.BufferAttribute(e, 1)); rg.setAttribute('aRnd', new THREE.BufferAttribute(r, 1));
  rainLines = new THREE.LineSegments(rg, new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uRain: U.uRain, uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() } },
    vertexShader: 'attribute float aEnd; attribute float aRnd; uniform float uTime; uniform float uRain; uniform vec3 uCam; uniform vec3 uVel; varying float vA;\n' +
      'void main(){ vec3 BOX = vec3(70.0, 36.0, 70.0); vec3 fall = vec3(3.0, -26.0, 1.0);\n' +
      ' vec3 p = position * BOX + fall * uTime * (0.85 + 0.3 * aRnd);\n p = mod(p - uCam + BOX * 0.5, BOX) - BOX * 0.5 + uCam;\n' +
      ' vec3 rel = fall - uVel; p -= normalize(rel) * (0.9 + 0.8 * aRnd) * aEnd;\n' +
      ' vA = (1.0 - aEnd) * 0.4 * step(aRnd, uRain);\n' +
      ' vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; if (aRnd > uRain) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(0.72, 0.8, 0.95) * 1.2, vA); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  rainLines.frustumCulled = false; rainLines.visible = false; scene.add(rainLines);
  // ripples: rings that spread on the wet tarmac
  const RN = 320, pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
  rippleData = new Float32Array(RN);
  pg.setAttribute('aPh', new THREE.InstancedBufferAttribute(rippleData, 1).setUsage(THREE.DynamicDrawUsage));
  rippleMesh = new THREE.InstancedMesh(pg, new THREE.ShaderMaterial({
    uniforms: { uRain: U.uRain },
    vertexShader: 'attribute float aPh; varying vec2 vUv; varying float vPh; void main(){ vUv = uv; vPh = aPh; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; varying float vPh; uniform float uRain; void main(){ float r = length(vUv - 0.5) * 2.0; float ring = smoothstep(0.12, 0.0, abs(r - vPh)); float a = ring * (1.0 - vPh) * 0.4 * uRain; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * 1.3, a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  }), RN);
  rippleMesh.frustumCulled = false; rippleMesh.count = 0; scene.add(rippleMesh);
}
function queueSparks(side, power) {
  if (sparkCool > 0 && power < 0.9) return;
  sparkCool = 0.05;
  sparkQ.push({ side: side, power: power });
  if (sparkQ.length > 6) sparkQ.shift();
}
const sparkQ = [];
let flashT = 0;
function emitSparks(q) {
  const c = player, o = c.obj;
  if (!o || !o.visible || !c._pos || !c._f2) return;
  const n = Math.round(24 + q.power * 120), fw = player.speed * WS * 0.8;
  const rx = -c._l2.x, rz = -c._l2.z;     // right-hand vector of the car
  const sx = c._pos.x + rx * q.side * CAR_VIS_W * 0.5 + c._f2.x * (q.side ? 0.4 : -1.6), sy = c._pos.y + 0.45, sz = c._pos.z + rz * q.side * CAR_VIS_W * 0.5 + c._f2.z * (q.side ? 0.4 : -1.6);
  for (let i = 0; i < n && spk.n < MAXS; i++) {
    const k = spk.n++, sp = (3 + Math.random() * 14) * (0.5 + q.power);
    const a = Math.random() * 6.283, up = 2 + Math.random() * 8;
    spk.p[k * 3] = sx; spk.p[k * 3 + 1] = sy + Math.random() * 0.3; spk.p[k * 3 + 2] = sz;
    spk.v[k * 3] = c._f2.x * fw + rx * q.side * sp * 0.8 + Math.cos(a) * sp * 0.3;
    spk.v[k * 3 + 1] = up;
    spk.v[k * 3 + 2] = c._f2.z * fw + rz * q.side * sp * 0.8 + Math.sin(a) * sp * 0.3;
    spk.life[k] = 0; spk.max[k] = 0.3 + Math.random() * 0.7;
  }
  flashLight.position.set(sx, sy + 0.3, sz); flashT = 0.22 + 0.12 * q.power; flashLight.userData.pow = q.power;
}
function stepFx(dt) {
  while (sparkQ.length) emitSparks(sparkQ.shift());
  // sparks
  let w = 0;
  const fwdLoss = Math.exp(-1.6 * dt);
  for (let i = 0; i < spk.n; i++) {
    spk.life[i] += dt;
    if (spk.life[i] > spk.max[i]) { // remove by swapping the last one in
      const l = spk.n - 1;
      if (i !== l) { for (let j = 0; j < 3; j++) { spk.p[i * 3 + j] = spk.p[l * 3 + j]; spk.v[i * 3 + j] = spk.v[l * 3 + j]; } spk.life[i] = spk.life[l]; spk.max[i] = spk.max[l]; }
      spk.n--; i--; continue;
    }
    const px = spk.p[i * 3], py = spk.p[i * 3 + 1], pz = spk.p[i * 3 + 2];
    spk.v[i * 3 + 1] -= 24 * dt; spk.v[i * 3] *= fwdLoss; spk.v[i * 3 + 2] *= fwdLoss;
    spk.p[i * 3] += spk.v[i * 3] * dt; spk.p[i * 3 + 1] += spk.v[i * 3 + 1] * dt; spk.p[i * 3 + 2] += spk.v[i * 3 + 2] * dt;
    if (spk.p[i * 3 + 1] < player._pos.y && spk.v[i * 3 + 1] < 0) { spk.p[i * 3 + 1] = player._pos.y; spk.v[i * 3 + 1] *= -0.35; }
    const k = spk.life[i] / spk.max[i], a = 1 - k;
    const r = k < 0.35 ? 6 : 5, gg = k < 0.35 ? 4.4 : (k < 0.7 ? 1.9 : 0.7), bb = k < 0.35 ? 2.6 : 0.3;
    const o = w * 6, tx = px - spk.v[i * 3] * 0.02, ty = py - spk.v[i * 3 + 1] * 0.02, tz = pz - spk.v[i * 3 + 2] * 0.02;
    sparkPos[o] = tx; sparkPos[o + 1] = ty; sparkPos[o + 2] = tz; sparkPos[o + 3] = spk.p[i * 3]; sparkPos[o + 4] = spk.p[i * 3 + 1]; sparkPos[o + 5] = spk.p[i * 3 + 2];
    sparkCol[o] = 0; sparkCol[o + 1] = 0; sparkCol[o + 2] = 0; sparkCol[o + 3] = r * a; sparkCol[o + 4] = gg * a; sparkCol[o + 5] = bb * a;
    w++;
  }
  sparkLines.geometry.setDrawRange(0, w * 2);
  sparkLines.geometry.attributes.position.needsUpdate = true; sparkLines.geometry.attributes.color.needsUpdate = true;
  if (flashT > 0) { flashT -= dt; flashLight.intensity = Math.max(0, flashT / 0.3) * 450 * (0.5 + flashLight.userData.pow); } else flashLight.intensity = 0;
  // rain streaks and ripples
  const rn = WX.rain;
  rainLines.visible = rn > 0.02;
  if (rainLines.visible) {
    rainLines.material.uniforms.uCam.value.copy(cam.position);
    rainLines.material.uniforms.uVel.value.set(_f.x * player.speed * WS * 0.0, 0, 0);
  }
  let spawn = rn * 150 * dt + Math.random();
  while (spawn >= 1 && ripples.length < 320) {
    spawn -= 1;
    const zw = player.z + (-200 + Math.pow(Math.random(), 1.7) * 4500), xl = (Math.random() * 2 - 1) * 0.95;
    worldPos(zw, xl, _pc);
    ripples.push({ x: _pc.x, y: _pc.y + 0.03, z: _pc.z, age: 0, life: 0.45 + Math.random() * 0.4, s: 0.5 + Math.random() * 0.9 });
  }
  let cnt = 0;
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]; r.age += dt;
    if (r.age > r.life) { ripples.splice(i, 1); }
  }
  for (let i = 0; i < ripples.length; i++) {
    const r = ripples[i], ph = r.age / r.life, sc = r.s * 0.8;
    _m.makeScale(sc, 1, sc); _m.setPosition(r.x, r.y, r.z);
    rippleMesh.setMatrixAt(cnt, _m); rippleData[cnt] = ph; cnt++;
  }
  rippleMesh.count = cnt; rippleMesh.instanceMatrix.needsUpdate = true; rippleMesh.geometry.attributes.aPh.needsUpdate = true;
  rippleMesh.visible = rn > 0.02 && cnt > 0;
}

// ---- post-processing: screen-space reflections + ambient occlusion, bloom, sun shafts, tone mapping
const POST = { ok: false };
const QV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function postMat(frag, uniforms) {
  return new THREE.ShaderMaterial({ vertexShader: QV, fragmentShader: frag, uniforms: uniforms, depthTest: false, depthWrite: false });
}
const SSR_FRAG = [
  'varying vec2 vUv; uniform sampler2D tColor; uniform sampler2D tDepth; uniform mat4 uProj; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uAO; uniform float uSSR;',
  'float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
  'vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 c = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return c.xyz / c.w; }',
  'void main(){',
  ' vec4 col = texture2D(tColor, vUv); float d0 = texture2D(tDepth, vUv).x;',
  ' if (d0 >= 0.99999) { gl_FragColor = vec4(col.rgb, 1.0); return; }',
  ' vec3 P = vpos(vUv); vec2 px = 1.0 / uRes;',
  ' vec3 Pr = vpos(vUv + vec2(px.x, 0.0)), Pl = vpos(vUv - vec2(px.x, 0.0)), Pu = vpos(vUv + vec2(0.0, px.y)), Pd = vpos(vUv - vec2(0.0, px.y));',
  ' vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? Pr - P : P - Pl;',
  ' vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? Pu - P : P - Pd;',
  ' vec3 N = normalize(cross(dx, dy)); if (dot(N, -P) < 0.0) N = -N;',
  ' vec3 rgb = col.rgb;',
  // ambient occlusion
  ' float occ = 0.0; float rot = hh(vUv * uRes) * 6.2831;',
  ' for (int i = 0; i < 10; i++) {',
  '  float fi = float(i); float a = rot + fi * 2.399; float rr = (0.25 + 0.75 * (fi + 1.0) / 10.0);',
  '  vec3 rv = vec3(cos(a) * rr, sin(a) * rr, 0.0); vec3 T = normalize(cross(N, vec3(0.0, 1.0, 0.1))); vec3 B = cross(N, T);',
  '  vec3 sp = P + (T * rv.x + B * rv.y + N * (0.35 + 0.65 * rr)) * 1.4;',
  '  vec4 pc = uProj * vec4(sp, 1.0); vec2 suv = pc.xy / pc.w * 0.5 + 0.5;',
  '  float sz = vpos(suv).z; float dz = sz - sp.z;',
  '  occ += (dz > 0.06 && dz < 1.6) ? 1.0 : 0.0;',
  ' }',
  ' rgb *= 1.0 - uAO * occ / 10.0;',
  // screen-space reflection (alpha carries how reflective the surface is)
  ' float refl = clamp(1.0 - col.a, 0.0, 1.0) * uSSR;',
  ' if (refl > 0.01) {',
  '  vec3 V = normalize(P); vec3 R = reflect(V, N);',
  '  vec3 pos = P + N * 0.05; float stepL = 0.22; float conf = 0.0; vec2 huv = vec2(0.0);',
  '  for (int i = 0; i < 64; i++) {',
  '   pos += R * stepL; stepL *= 1.07;',
  '   vec4 pc = uProj * vec4(pos, 1.0); if (pc.w <= 0.0) break;',
  '   vec2 suv = pc.xy / pc.w * 0.5 + 0.5; if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) break;',
  '   float sz = vpos(suv).z; float diff = sz - pos.z;',
  '   if (diff > 0.0 && diff < stepL * 1.6 + 0.35) { huv = suv; conf = 1.0 - float(i) / 64.0; break; }',
  '  }',
  '  vec2 e = min(huv, 1.0 - huv); conf *= smoothstep(0.0, 0.08, min(e.x, e.y));',
  '  float nv = clamp(dot(N, -V), 0.0, 1.0); float fr = 0.2 + 0.8 * pow(1.0 - nv, 3.0);',
  '  vec3 hit = texture2D(tColor, huv).rgb;',
  '  rgb = mix(rgb, hit, clamp(conf * refl * fr * 1.05, 0.0, 1.0));',
  ' }',
  ' gl_FragColor = vec4(rgb, 1.0);',
  '}'
].join('\n');
const BRIGHT_FRAG = 'varying vec2 vUv; uniform sampler2D tColor; void main(){ vec3 c = texture2D(tColor, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.0, 2.6, l), 1.0); }';
const BLUR_FRAG = 'varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir; void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.227027; vec2 o1 = uDir * 1.3846153846, o2 = uDir * 3.2307692308; c += (texture2D(tSrc, vUv + o1).rgb + texture2D(tSrc, vUv - o1).rgb) * 0.3162162162; c += (texture2D(tSrc, vUv + o2).rgb + texture2D(tSrc, vUv - o2).rgb) * 0.0702702703; gl_FragColor = vec4(c, 1.0); }';
const COMP_FRAG = [
  'varying vec2 vUv; uniform sampler2D tColor; uniform sampler2D tB0; uniform sampler2D tB1; uniform sampler2D tB2; uniform sampler2D tB3;',
  'uniform vec2 uSun; uniform float uRays; uniform float uBloom; uniform float uRain; uniform float uTime; uniform float uFlash; uniform float uGrade;',
  'vec3 aces(vec3 x){ x *= 0.62; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
  // the grade, applied after tone mapping (display-referred, 0..1): colours blend into one another instead of
  // standing apart. Saturation and contrast come down a little, blacks lift, highlights go a touch warm and
  // shadows a touch cool, and a wide bloom haze ties bright areas into their surroundings.
  'vec3 grade(vec3 c, vec3 haze, float k){',
  ' float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
  ' c = mix(vec3(l), c, 1.0 - 0.12 * k);',
  ' c = mix(c, (c - 0.5) * 0.95 + 0.5, k);',
  ' vec3 sh = vec3(0.16, 0.19, 0.27), hi = vec3(1.0, 0.93, 0.82);',
  ' c = mix(c, c * mix(sh * 2.4, hi, smoothstep(0.0, 0.75, l)), 0.2 * k);',
  ' c = c * (1.0 - 0.02 * k) + vec3(0.014, 0.016, 0.024) * k;',
  ' c = 1.0 - (1.0 - c) * (1.0 - haze * 0.12 * k);',
  ' return clamp(c, 0.0, 1.0);',
  '}',
  'void main(){',
  ' vec3 c = texture2D(tColor, vUv).rgb;',
  ' vec3 b = texture2D(tB0, vUv).rgb * 0.5 + texture2D(tB1, vUv).rgb * 0.55 + texture2D(tB2, vUv).rgb * 0.6 + texture2D(tB3, vUv).rgb * 0.7;',
  ' c += b * uBloom;',
  ' if (uRays > 0.001) {',
  '  vec2 dir = (uSun - vUv) * 0.92 / 28.0; vec2 uv = vUv; float dec = 1.0; vec3 acc = vec3(0.0);',
  '  for (int i = 0; i < 28; i++) { uv += dir; acc += texture2D(tB0, uv).rgb * dec; dec *= 0.94; }',
  '  c += acc / 28.0 * uRays;',
  ' }',
  ' c += uFlash * vec3(0.08, 0.09, 0.14);',
  ' c = aces(c);',
  ' c = grade(c, aces(texture2D(tB3, vUv).rgb * 1.6 + texture2D(tB2, vUv).rgb * 0.6), uGrade);',
  ' vec2 q = vUv - 0.5; float vig = 1.0 - dot(q, q) * 1.15; c *= clamp(vig, 0.0, 1.0);',
  ' c += (fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;',
  ' gl_FragColor = linearToOutputTexel(vec4(c, 1.0));',
  '}'
].join('\n');
let pQuad = null, pScene = null, pCam = null, mSSR = null, mBright = null, mBlur = null, mComp = null;
function rtOpts(extra) { return Object.assign({ type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, extra || {}); }
function buildPost(w, h) {
  if (POST.sc) { POST.sc.dispose(); POST.sc.depthTexture.dispose(); POST.ssr.dispose(); POST.A.forEach(function (t) { t.dispose(); }); POST.B.forEach(function (t) { t.dispose(); }); }
  const dt = new THREE.DepthTexture(w, h); dt.type = THREE.UnsignedIntType;
  POST.sc = new THREE.WebGLRenderTarget(w, h, rtOpts({ depthBuffer: true, depthTexture: dt, samples: 4 }));
  POST.ssr = new THREE.WebGLRenderTarget(w, h, rtOpts());
  POST.A = []; POST.B = [];
  for (let l = 0; l < 4; l++) {
    const lw = Math.max(2, w >> (l + 1)), lh = Math.max(2, h >> (l + 1));
    POST.A.push(new THREE.WebGLRenderTarget(lw, lh, rtOpts())); POST.B.push(new THREE.WebGLRenderTarget(lw, lh, rtOpts()));
  }
  if (!pQuad) {
    pQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); pQuad.frustumCulled = false;
    pScene = new THREE.Scene(); pScene.add(pQuad); pCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    mSSR = postMat(SSR_FRAG, { tColor: { value: null }, tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uAO: { value: 0.55 }, uSSR: { value: 1 } });
    mBright = postMat(BRIGHT_FRAG, { tColor: { value: null } });
    mBlur = postMat(BLUR_FRAG, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    mComp = postMat(COMP_FRAG, { tColor: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uRays: { value: 0 }, uBloom: { value: 0.9 }, uRain: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uGrade: { value: 1 } });
  }
  POST.w = w; POST.h = h; POST.ok = true;
}
function pass(mat, target) {
  pQuad.material = mat; renderer.setRenderTarget(target); renderer.render(pScene, pCam);
}
const _sv = new THREE.Vector3();
// o (optional, for other scenes such as the studio logo): { ssr, ao, bloom, rays, flash, grade }
function renderPost(sc2, cam2, o) {
  const S2 = sc2 || scene, C2 = cam2 || cam;
  const w = POST.w, h = POST.h;
  renderer.setRenderTarget(POST.sc); renderer.clear(); renderer.render(S2, C2);
  mSSR.uniforms.tColor.value = POST.sc.texture; mSSR.uniforms.tDepth.value = POST.sc.depthTexture;
  mSSR.uniforms.uProj.value.copy(C2.projectionMatrix); mSSR.uniforms.uInvProj.value.copy(C2.projectionMatrixInverse);
  mSSR.uniforms.uRes.value.set(w, h); mSSR.uniforms.uSSR.value = o ? o.ssr : 0.6 + 0.4 * WX.wet;
  mSSR.uniforms.uAO.value = o ? o.ao : 0.55;
  pass(mSSR, POST.ssr);
  mBright.uniforms.tColor.value = POST.ssr.texture; pass(mBright, POST.A[0]);
  for (let l = 0; l < 4; l++) {
    const A = POST.A[l], B = POST.B[l], s = l ? POST.A[l - 1] : A;
    mBlur.uniforms.tSrc.value = s.texture; mBlur.uniforms.uDir.value.set((l ? 1.5 : 1) / s.width, 0); pass(mBlur, B);
    mBlur.uniforms.tSrc.value = B.texture; mBlur.uniforms.uDir.value.set(0, 1 / B.height); pass(mBlur, A);
  }
  // composite to the screen
  _sv.copy(SUN).multiplyScalar(500).add(C2.position).project(C2);
  const behind = new THREE.Vector3(); C2.getWorldDirection(behind);
  const facing = behind.dot(SUN);
  mComp.uniforms.tColor.value = POST.ssr.texture;
  mComp.uniforms.tB0.value = POST.A[0].texture; mComp.uniforms.tB1.value = POST.A[1].texture; mComp.uniforms.tB2.value = POST.A[2].texture; mComp.uniforms.tB3.value = POST.A[3].texture;
  mComp.uniforms.uSun.value.set(_sv.x * 0.5 + 0.5, _sv.y * 0.5 + 0.5);
  mComp.uniforms.uRays.value = o ? o.rays : Math.max(0, facing) * (1 - WX.rain) * 0.9 * (1 - NIGHT.t);
  mComp.uniforms.uBloom.value = o ? o.bloom : 0.85 + 0.35 * WX.rain; mComp.uniforms.uTime.value = WX.clock; mComp.uniforms.uFlash.value = o ? (o.flash || 0) : WX.flash;
  mComp.uniforms.uGrade.value = o && o.grade !== undefined ? o.grade : 1;
  pass(mComp, null);
}

// ---- time of day: dusk or morning
const TOD = { t: 0, target: 0 };
const TODP = [
  { CH: [1.0, 0.69, 0.44], CL: [0.77, 0.35, 0.48], CM: [0.29, 0.17, 0.42], CZ: [0.08, 0.10, 0.28], SC: [1.0, 0.72, 0.42], CB: [0.20, 0.12, 0.30], CR: [1.0, 0.50, 0.30], M0: [0.33, 0.2, 0.43], M1: [0.16, 0.12, 0.24],
    sun: [-0.45, 0.17, -0.87], sunCol: [1.0, 0.66, 0.41], sunI: 3.2, hs: [0.54, 0.44, 0.75], hg: [0.48, 0.29, 0.19], hI: 0.3, fog: [0.58, 0.38, 0.48], fogD: 0.0042 },
  { CH: [0.96, 0.86, 0.74], CL: [0.66, 0.78, 0.92], CM: [0.36, 0.58, 0.9], CZ: [0.16, 0.34, 0.74], SC: [1.0, 0.92, 0.72], CB: [0.52, 0.56, 0.68], CR: [1.0, 0.94, 0.84], M0: [0.45, 0.55, 0.72], M1: [0.32, 0.42, 0.6],
    sun: [0.5, 0.30, -0.81], sunCol: [1.0, 0.9, 0.72], sunI: 3.8, hs: [0.62, 0.74, 0.95], hg: [0.5, 0.46, 0.38], hI: 0.5, fog: [0.72, 0.80, 0.88], fogD: 0.0030 }
];
// Night, for the title and the menu (races keep dusk or morning): a dark navy sky with a moon and stars, low
// blue moonlight, dark fog. Blended over the time of day by NIGHT.t; it switches on the cuts into and out of them.
const NIGHTP = { CH: [0.27, 0.22, 0.3], CL: [0.11, 0.11, 0.2], CM: [0.035, 0.05, 0.11], CZ: [0.012, 0.02, 0.05], SC: [0.62, 0.68, 0.86], CB: [0.06, 0.07, 0.11],
  CR: [0.2, 0.23, 0.32], M0: [0.05, 0.06, 0.1], M1: [0.035, 0.04, 0.07], sun: [0.3, 0.45, -0.84], sunCol: [0.55, 0.64, 0.95], sunI: 1.1, hs: [0.26, 0.3, 0.46],
  hg: [0.07, 0.065, 0.08], hI: 0.34, fog: [0.065, 0.075, 0.12], fogD: 0.0046 };
const NIGHT = { t: 0, hold: null };   // hold: a fixed value while the loading screen warms up the daylight look
function setNight(on) { const v = on ? 1 : 0; if (NIGHT.t !== v) { NIGHT.t = v; envStamp = -9; } }   // on a cut, so the change is never seen
const todFog = new THREE.Color();
let todSunI = 3.2, todHemiI = 0.3, todFogD = 0.0042;
function mixA(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
function applyTod(dt) {
  const d = TOD.target - TOD.t;
  TOD.t += Math.abs(d) < 0.002 ? d : d * Math.min(1, dt * 0.9);
  const k = TOD.t, A = TODP[0], B = TODP[1], N = NIGHTP, n = NIGHT.t, u = skyMat.uniforms;
  [['uCH', 'CH'], ['uCL', 'CL'], ['uCM', 'CM'], ['uCZ', 'CZ'], ['uSunCol', 'SC'], ['uCB', 'CB'], ['uCR', 'CR'], ['uM0', 'M0'], ['uM1', 'M1']].forEach(function (p) {
    const v = mixA(mixA(A[p[1]], B[p[1]], k), N[p[1]], n); u[p[0]].value.set(v[0], v[1], v[2]);
  });
  u.uStars.value = n;
  const s = mixA(mixA(A.sun, B.sun, k), N.sun, n); SUN.set(s[0], s[1], s[2]).normalize();
  let v = mixA(mixA(A.sunCol, B.sunCol, k), N.sunCol, n); sunLight.color.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
  v = mixA(mixA(A.hs, B.hs, k), N.hs, n); hemi.color.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
  v = mixA(mixA(A.hg, B.hg, k), N.hg, n); hemi.groundColor.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
  v = mixA(mixA(A.fog, B.fog, k), N.fog, n); todFog.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
  todSunI = lerp(lerp(A.sunI, B.sunI, k), N.sunI, n); todHemiI = lerp(lerp(A.hI, B.hI, k), N.hI, n); todFogD = lerp(lerp(A.fogD, B.fogD, k), N.fogD, n);
  fillLight.position.set(-SUN.x, 0.25, -SUN.z);
}
const TOD_FORCED = /[?&]tod=(morning|dusk)/.exec(location.search);
if (TOD_FORCED) TOD.t = TOD.target = TOD_FORCED[1] === 'morning' ? 1 : 0;
function pickTimeOfDay() { if (!TOD_FORCED) TOD.target = Math.random() < 0.5 ? 0 : 1; }
window.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !e.key || e.key.toLowerCase() !== 'n') return;
  TOD.target = TOD.target ? 0 : 1;
  showMsg(TOD.target ? 'MORNING' : 'DUSK', 1.1, '#ffe4a8');
});

// ---- frame
function resize() {
  needResize = false;
  const cw = Math.max(1, window.innerWidth || 1), ch = Math.max(1, window.innerHeight || 1);
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = cw; H = ch; DPR = dpr;
  canvas.width = Math.max(1, Math.round(cw * dpr)); canvas.height = Math.max(1, Math.round(ch * dpr));
  if (!GL_OK) return;
  const pr = Math.min(dpr, 1.5);
  renderer.setPixelRatio(pr);
  renderer.setSize(cw, ch, false);
  cam.aspect = cw / ch; cam.updateProjectionMatrix();
  buildPost(renderer.domElement.width, renderer.domElement.height);
}
let lastR = 0;
const _lab = new THREE.Vector3();
function render() {
  const nowMs = performance.now();
  let dt = Math.min(0.05, (nowMs - (lastR || nowMs)) / 1000);
  lastR = nowMs; if (S.paused) dt = 0;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!GL_OK) {
    hudText('3D graphics (WebGL) are not available in this browser.', W / 2, H / 2, 22, '#ffd27a', 'center', 800, W * 0.9);
    return;
  }
  // The studio logo is its own 3D scene; nothing of the world shows behind the boot screen (after its warm-up
  // frames) or the black parts of the intro.
  const lt = intro.logoTime();
  if (lt && logo3d.ready()) { logo3d.render(lt.t, lt.calm); render._skipped = true; return; }
  if (boot.covering() || intro.covering()) { render._skipped = true; return; }
  if (render._skipped) render._skipped = false;
  VIEW.wide = director.active() || !!(player.drive && player.drive.init && Math.abs(player.drive.yaw) > 1.2);
  const p = player, sp = p.speed / MAX_SPEED, rn = WX.rain;
  U.uTime.value = WX.clock; U.uWet.value = WX.wet; U.uRain.value = rn;
  // weather -> fog, sky, lights. Night for the intro's title and the menu, cut in with them.
  // (daylight until the player presses start: the loading screen warms up the intro's daylight look)
  setNight(NIGHT.hold !== null ? NIGHT.hold : (intro.night() || (S.phase === 'title' && !intro.active() && boot.state().started)));
  applyTod(dt);
  FOGC.copy(todFog).lerp(new THREE.Color(0x3a4252), rn * 0.85);
  scene.fog.color.copy(FOGC); scene.fog.density = todFogD * (1 + 1.5 * rn);
  renderer.setClearColor(FOGC);
  skyMat.uniforms.uStorm.value = rn; skyMat.uniforms.uFlash.value = WX.flash; skyMat.uniforms.uFog.value.copy(FOGC);
  sunLight.intensity = todSunI * (1 - 0.78 * rn);
  hemi.intensity = todHemiI + WX.flash * 2.0;
  fillLight.intensity = 0.45 * (1 - 0.6 * rn) * (1 - 0.75 * NIGHT.t);
  roadMat.normalScale.setScalar(1.1 - 0.7 * WX.wet);
  // sky environment for reflections: refresh while the weather changes
  if (envStamp < -1 || (WX.clock - envStamp > 0.8 && (Math.abs(rn - (render._envRain || 0)) > 0.03 || Math.abs(TOD.t - (render._envTod || 0)) > 0.04 || WX.flash > 0.2)) || WX.clock - envStamp > 6) {
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0, 0.1, 100); scene.environment = envRT.texture;
    envStamp = WX.clock; render._envRain = rn; render._envTod = TOD.t;
  }
  // cars
  for (const c of allCars) placeCar(c, dt);
  // camera: the director frames the intro shots and the menu showcase; otherwise it chases the player from
  // behind its own heading (eased), looking along it, so the car sits square in the middle of the screen
  if (!director.apply(cam, dt)) {
    let sx = 0, sy = 0;
    if (S.shake > 0 && !reducedMotion && !S.paused) {        // a knock: a short, smooth wobble (8 to 12 Hz), not a random jolt every frame
      const tt = nowMs / 1000;
      sx = (Math.sin(tt * 52) * 0.6 + Math.sin(tt * 77 + 1.3) * 0.4) * 0.16 * S.shake;
      sy = (Math.sin(tt * 61 + 0.7) * 0.6 + Math.sin(tt * 71 + 2.1) * 0.4) * 0.12 * S.shake;
    }
    const ch = render._chase || (render._chase = { y: 0, l: 0, z: p.z, yaw: 0, cut: true });
    const d = p.drive && p.drive.init ? p.drive : null;
    // in reverse the camera keeps looking the way the car faces; it swings round only when the car turns
    const yawWant = d ? d.yaw : 0;
    if (ch.cut || Math.abs(wrapDz(p.z - ch.z)) > 3000) ch.yaw = yawWant;
    let dy = yawWant - ch.yaw; dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
    ch.yaw += dy * (1 - Math.exp(-dt / 0.22));
    worldPos(p.z, p.x, _pc); trackAt(p.z, _tp);
    const cyy = Math.cos(ch.yaw), syy = Math.sin(ch.yaw);
    const fx = _tp.fx * cyy + _tp.rx * syy, fz = _tp.fz * cyy + _tp.rz * syy;
    const back = 7.6 + sp * 2.4, ahead = 22;
    chaseHeights(ch, p, dt, back, cyy, ch.cut || Math.abs(wrapDz(p.z - ch.z)) > 3000);
    ch.cut = false; ch.z = p.z;
    cam.position.set(_pc.x - fx * back + sx, ch.y + sy, _pc.z - fz * back);
    cam.lookAt(_pc.x + fx * ahead, ch.l, _pc.z + fz * ahead);
    cam.fov = 58 + 20 * sp; cam.updateProjectionMatrix();
  } else if (render._chase) render._chase.cut = true;                         // after a cinematic, the chase camera starts fresh
  skyMesh.position.copy(cam.position);
  // sun and shadows follow the player
  const pc = p._pos || _pc;
  sunLight.target.position.copy(pc); sunLight.position.set(pc.x + SUN.x * 120, pc.y + SUN.y * 120, pc.z + SUN.z * 120);
  sunLight.target.updateMatrixWorld();
  // headlights
  if (p._f2) {
    const f = p._f2, l = p._l2, hb = 0.55 + 0.45 * rn;
    [[spotL, 1], [spotR, -1]].forEach(function (s) {
      s[0].position.set(pc.x + f.x * 2.0 + l.x * 0.6 * s[1], pc.y + 0.75, pc.z + f.z * 2.0 + l.z * 0.6 * s[1]);
      s[0].target.position.set(pc.x + f.x * 30, pc.y - 0.5 + f.y * 30, pc.z + f.z * 30);
      s[0].intensity = 90 * hb * (S.phase === 'title' && !director.active() ? 0 : 1);
    });
  }
  if (lampLight) {
    lampLight.intensity = 300 * NIGHT.t;
    if (NIGHT.t > 0 && p._f2) lampLight.position.set(pc.x + p._f2.x * 2.5 + p._l2.x * 4.0, pc.y + 6.5, pc.z + p._f2.z * 2.5 + p._l2.z * 4.0);
  }
  updateForest();
  stepFx(dt);
  renderPost();
  // 2D overlay: names, hit flash, HUD
  if (S.phase !== 'title') {
    for (const c of rivals) {
      const rel = wrapDz(c.z - p.z);
      if (!c._pos || rel < 300 || rel > SEG_LEN * 28) continue;
      _lab.set(c._pos.x, c._pos.y + 1.9, c._pos.z).project(cam);
      if (_lab.z > 1 || _lab.x < -1 || _lab.x > 1) continue;
      hudText(c.name, (_lab.x * 0.5 + 0.5) * W, (-_lab.y * 0.5 + 0.5) * H, clamp(300 / Math.max(1, rel / 30 + 8), 10, 16), '#fff7ee', 'center', 700);
    }
  }
  if (S.flash > 0) { ctx.fillStyle = 'rgba(255,60,60,' + (S.flash * (reducedMotion ? 0.12 : 0.3)).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
  if (S.phase !== 'title') drawHUD();
}
async function initWorld() {
  if (!GL_OK) return;
  const steps = [
    ['Shaping the coast road', function () { buildCenterline(); plantForest(); buildWorld(); }],
    ['Placing lamps, signs and the lighthouse', buildScenery],
    ['Growing ' + TREE_TOTAL.toLocaleString('en-US') + ' trees', buildForest],
    ['Lining up the grid', function () { initCars(); initFx(); }],
    ['Polishing the studio logo', function () { logo3d.build(); }]
  ];
  try {
    for (let i = 0; i < steps.length; i++) {
      boot.phase(0.88 + 0.02 * i, 0.02, steps[i][0]);
      await boot.yieldFrame();
      steps[i][1]();
    }
  } catch (e) { GL_OK = false; if (window.console) console.error(e); }
}

// ---------------------------------------------------------------- studio logo: NEON STUDIO, a neon sign
// The NEON STUDIO lockup niyogs supplied, rebuilt as a real neon sign: NEON in hot-pink outline tubes and
// STUDIO in cyan, mounted on a dark wall. The animation is sober, in the manner of a publisher ident: from
// black, the tubes strike one after another with a brief flicker and a hum, their glow settles on the wall,
// a faint reflection catches the floor, and a slow push-in and light sweep hold the sign before a fade.
const logo3d = (function () {
  let ok = false, sc = null, camL = null, envRT2 = null, wall = null, floorM = null;
  const tubes = [], parts = [];                  // parts: { group, mats: [glass, core], halo, col, on: strike time }
  const PINK = new THREE.Color(1.0, 0.18, 0.86), CYAN = new THREE.Color(0.2, 0.92, 1.0);
  // NEON letter outlines on a 1-unit cap height (the tube runs round each outline, as in the supplied image)
  function rrect(x, y, w, h, r) {
    const p = new THREE.Path();
    p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.quadraticCurveTo(x + w, y, x + w, y + r);
    p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    p.lineTo(x + r, y + h); p.quadraticCurveTo(x, y + h, x, y + h - r);
    p.lineTo(x, y + r); p.quadraticCurveTo(x, y, x + r, y);
    return p;
  }
  function poly(pts) { const p = new THREE.Path(); pts.forEach(function (q, i) { if (i) p.lineTo(q[0], q[1]); else p.moveTo(q[0], q[1]); }); p.closePath(); return p; }
  const OUTLINES = {
    N: { w: 0.86, paths: function () { return [poly([[0, 0], [0.2, 0], [0.2, 0.62], [0.64, 0], [0.86, 0], [0.86, 1], [0.66, 1], [0.66, 0.38], [0.22, 1], [0, 1]])]; } },
    E: { w: 0.62, paths: function () { return [poly([[0, 0], [0.62, 0], [0.62, 0.16], [0.2, 0.16], [0.2, 0.42], [0.54, 0.42], [0.54, 0.58], [0.2, 0.58], [0.2, 0.84], [0.62, 0.84], [0.62, 1], [0, 1]])]; } },
    O: { w: 0.94, paths: function () {
      const o = new THREE.Path(); o.absellipse(0.47, 0.5, 0.47, 0.5, 0, Math.PI * 2, false, 0);
      const i = new THREE.Path(); i.absellipse(0.47, 0.5, 0.27, 0.32, 0, Math.PI * 2, false, 0);
      return [o, i];
    } }
  };
  function tubeFrom(path, r) {                    // a closed glass tube along an outline
    const pts = path.getSpacedPoints(160).map(function (q) { return new THREE.Vector3(q.x, q.y, 0); });
    const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.0);
    return new THREE.TubeGeometry(curve, 320, r, 10, true);
  }
  function textCanvas(str, px, col) {             // STUDIO as a soft-edged canvas texture, drawn as a cyan glow tube
    const c = makeCanvas(1024, 160), g = c.getContext('2d');
    g.font = '700 ' + px + 'px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left';
    const chars = Array.from(str), ws = chars.map(function (ch) { return g.measureText(ch).width; });
    const sp = 74, tot = ws.reduce(function (a, b) { return a + b; }, 0) + sp * (chars.length - 1);
    let x = (1024 - tot) / 2;
    g.fillStyle = col;
    chars.forEach(function (ch, i) { g.fillText(ch, x, 84); x += ws[i] + sp; });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function wallTexture() {                        // dark brick, so the glow has something to fall on
    const c = makeCanvas(512, 512), g = c.getContext('2d'), rnd = mulberry32(77);
    g.fillStyle = '#0d0c11'; g.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 9; col++) {
        const x = col * 60 + (row % 2 ? 30 : 0) - 30, y = row * 32, v = 18 + Math.floor(rnd() * 10);
        g.fillStyle = 'rgb(' + v + ',' + (v - 2) + ',' + (v + 3) + ')';
        g.fillRect(x + 2, y + 2, 56, 28);
      }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 3);
    return t;
  }
  function glowTexture() {
    const c = makeCanvas(256, 256), g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }
  // The logo is optional: if anything here fails, the intro uses its 2D logo and the game is unaffected.
  function build() {
    if (!GL_OK || ok) return;
    try { buildScene(); } catch (e) { ok = false; sc = null; if (window.console) console.warn('Studio logo: using the 2D version.', e); }
  }
  function buildScene() {
    sc = new THREE.Scene();
    sc.background = new THREE.Color(0x020204);
    const es = new THREE.Scene();
    const pan = new THREE.Mesh(new THREE.PlaneGeometry(12, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.4, 1.6), side: THREE.DoubleSide }));
    pan.position.set(0, 6, 3); pan.rotation.x = Math.PI / 2; es.add(pan);
    envRT2 = pmrem.fromScene(es, 0.04, 0.1, 50);
    sc.environment = envRT2.texture;
    // the wall and a dark floor
    wall = new THREE.Mesh(new THREE.PlaneGeometry(22, 12), new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.92, metalness: 0, color: 0xffffff }));
    wall.position.set(0, 0.6, -0.45); sc.add(wall);
    floorM = new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.28, metalness: 0.2 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 10), floorM); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -1.45, 2.5); sc.add(floor);
    sc.add(new THREE.AmbientLight(0x2a2838, 0.9));
    const halo = glowTexture();
    // NEON: one pink tube per letter, struck left to right
    const word = 'NEON', gap = 0.32, total = word.split('').reduce(function (a, ch) { return a + OUTLINES[ch].w; }, 0) + gap * (word.length - 1);
    let x = -total / 2;
    word.split('').forEach(function (ch, i) {
      const G = OUTLINES[ch], grp = new THREE.Group(), glass = new THREE.MeshStandardMaterial({ color: 0x220a1c, emissive: PINK.clone(), emissiveIntensity: 0, roughness: 0.25, metalness: 0 });
      const core = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) });
      G.paths().forEach(function (pth) {
        grp.add(new THREE.Mesh(tubeFrom(pth, 0.034), glass));
        const m = new THREE.Mesh(tubeFrom(pth, 0.013), core); m.position.z = 0.02; grp.add(m);
      });
      grp.position.set(x, 0.05, 0); x += G.w + gap;
      const light = new THREE.PointLight(PINK.clone(), 0, 3.2, 2); light.position.set(G.w / 2, 0.5, 0.35); grp.add(light);
      const hal = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: PINK.clone(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      hal.scale.set(2.2, 2.2, 1); hal.position.set(G.w / 2, 0.5, -0.3); grp.add(hal);
      sc.add(grp);
      parts.push({ grp: grp, glass: glass, core: core, light: light, halo: hal, col: PINK, on: 0.5 + i * 0.32, flick: i === 2 });
    });
    // STUDIO: cyan, below, struck last
    const stex = textCanvas('STUDIO', 104, '#ffffff');
    const studioMat = new THREE.MeshBasicMaterial({ map: stex, color: new THREE.Color(0, 0, 0), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const studio = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.66), studioMat); studio.position.set(0, -0.62, 0.02); sc.add(studio);
    const slight = new THREE.PointLight(CYAN.clone(), 0, 3.5, 2); slight.position.set(0, -0.62, 0.4); sc.add(slight);
    const shal = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: CYAN.clone(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    shal.scale.set(4.6, 1.6, 1); shal.position.set(0, -0.62, -0.3); sc.add(shal);
    parts.push({ studio: studioMat, light: slight, halo: shal, col: CYAN, on: 2.0, flick: false });
    camL = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 80);
    try { renderer.compile(sc, camL); } catch (e) { /* compiled on first use instead */ }
    ok = true;
  }
  function ease(u) { return u * u * (3 - 2 * u); }
  function ramp(x, a, b) { return clamp((x - a) / (b - a), 0, 1); }
  // brightness of a tube t seconds after it is struck: it comes up in 80 ms with a small overshoot and settles.
  // Only the O stutters, once, to 60% for 70 ms: a real-sign touch that stays far below a flash.
  function strike(t, flick) {
    if (t < 0) return 0;
    let k = t < 0.08 ? t / 0.08 : 1 + 0.12 * Math.exp(-(t - 0.08) * 12);
    if (flick && t > 0.2 && t < 0.27) k *= 0.6;
    return Math.min(1.12, k);
  }
  function pose(t, calm) {
    const aspect = W / Math.max(1, H), half = 3.0, tv = Math.tan(15 * Math.PI / 180);
    const dist = Math.max(half / (tv * aspect), 1.7 / tv);
    camL.aspect = aspect; camL.fov = 30;
    const push = calm ? 0 : ease(ramp(t, 0, 4.6));
    camL.position.set(0.25 * (1 - push), 0.05, dist * (1.1 - 0.08 * push));
    camL.lookAt(0, -0.1, 0); camL.updateProjectionMatrix();
    let glow = 0;
    parts.forEach(function (q) {
      const k = calm ? ramp(t, 0.3, 1.0) : strike(t - q.on, q.flick) * (0.92 + 0.08 * Math.sin(t * 50 + q.on * 9));   // a faint mains shimmer
      glow += k;
      if (q.glass) { q.glass.emissiveIntensity = 1.15 * k; q.core.color.setRGB(q.col.r * 1.7 * k + 0.02, q.col.g * 1.7 * k + 0.02, q.col.b * 1.7 * k + 0.02); }
      if (q.studio) q.studio.color.setRGB(q.col.r * 1.35 * k, q.col.g * 1.35 * k, q.col.b * 1.35 * k);
      q.light.intensity = 6.0 * k;                     // the glow that falls on the brick wall
      q.halo.material.opacity = 0.42 * k;
    });
    floorM.roughness = 0.28;
    return glow / parts.length;
  }
  // Render the sign at full glow and mid-strike while loading, so its shaders compile before the intro.
  function warm() {
    if (!ok) return;
    try { [1.0, 3.2].forEach(function (t) { pose(t, false); renderPost(sc, camL, { ssr: 0.6, ao: 0, bloom: 1.1, rays: 0, flash: 0, grade: 0 }); }); }
    catch (e) { /* compiled on first use instead */ }
  }
  const _p = new THREE.Vector3();
  return {
    warm: warm,
    build: build,
    ready: function () { return ok; },
    render: function (t, calm) {
      if (!ok) return;
      pose(t, calm);
      renderPost(sc, camL, { ssr: 0.6, ao: 0, bloom: 1.1, rays: 0, flash: 0, grade: 0 });
    },
    screen: function (x, y, z) {
      if (!ok) return null;
      _p.set(x, y, z).project(camL);
      return { x: (_p.x * 0.5 + 0.5) * W, y: (-_p.y * 0.5 + 0.5) * H };
    }
  };
})();

// ---------------------------------------------------------------- camera director: intro shots and the menu showcase
// Each shot places the camera relative to the hero car, using the road's heading so the framing stays steady.
const director = (function () {
  const P = new THREE.Vector3(), Fw = new THREE.Vector3(), Lf = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const C = new THREE.Vector3(), T = new THREE.Vector3(), V = new THREE.Vector3(), R = new THREE.Vector3(), FX = new THREE.Vector3();
  const tmp = { x: 0, y: 0, z: 0 }, _gc = { y: 0, slope: 0 };
  let mode = null, menuT = 0, menuFrom = 0, side = 1, run = 0, flyRun = -1, shot = -1, titleS = 0;
  function hero() {
    const p = player;
    worldPos(p.z, p.x, tmp); P.set(tmp.x, tmp.y + (p.jy || 0), tmp.z);
    trackAt(p.z, _tp);
    // frame around the car's own heading (the player can point anywhere), not just the road's
    const yaw = p.drive && p.drive.init ? p.drive.yaw : 0, cy = Math.cos(yaw), sy = Math.sin(yaw);
    Fw.set(_tp.fx * cy + _tp.rx * sy, 0, _tp.fz * cy + _tp.rz * sy).normalize(); Lf.crossVectors(Y, Fw).normalize();
  }
  // f: metres ahead of the car, l: metres to its left, u: metres up
  function put(v, f, l, u) { return v.copy(P).addScaledVector(Fw, f).addScaledVector(Lf, l).addScaledVector(Y, u); }
  function ease(u) { return u * u * (3 - 2 * u); }
  // true when no roadside object (tree, lamp, sign, rock or billboard) stands close to this spot
  function spotClear(z, x) {
    const i0 = segAt(z).index;
    for (let d = -2; d <= 2; d++) {
      for (const sp of track.segs[mod(i0 + d, NSEG)].sprites) {
        if (!sp.def) continue;
        const reach = SPR.boards.indexOf(sp.def) >= 0 ? 1.05 : 0.45;   // billboards are 11 m wide
        if (Math.abs(sp.offset - x) < reach) return false;
      }
    }
    return true;
  }
  const FL = new THREE.Vector3(), FD = new THREE.Vector3();
  function flyBy(u, dt) {
    put(T, 0.6, 0, 0.5);           // where the hero is now
    if (flyRun !== run) {          // first frame of this shot: a spot about a second ahead, on the verge across the road from the car
      flyRun = run;
      const p = player, sx = p.x >= 0 ? -1 : 1, xs = sx * 1.5;
      // 1.5 road half-widths: past the kerb, the lamp posts (1.25) and the bend signs (1.4); moved on if something stands there
      let zs = p.z + Math.max(MAX_SPEED * 0.5, p.speed);
      for (let k = 0; k < 6 && !spotClear(zs, xs); k++) zs += SEG_LEN * 3;
      worldPos(zs, xs, tmp);
      FX.set(tmp.x, tmp.y + 1.0, tmp.z);
      FL.subVectors(T, FX).normalize();
    }
    C.copy(FX);
    // pan like a camera operator: turn toward the car no faster than its bearing changes (at least 9 rad/s), so the pass sweeps
    FD.subVectors(T, C).normalize();
    const rate = Math.max(9, 1.15 * player.speed * WS / Math.max(2, C.distanceTo(P)));
    const ang = Math.acos(clamp(FL.dot(FD), -1, 1)), maxA = rate * Math.max(dt, 0.001);
    if (ang > maxA) FL.lerp(FD, maxA / ang).normalize(); else FL.copy(FD);
    T.copy(C).addScaledVector(FL, 10);
    return { fov: 44 };
  }
  // [start second, length, framing]; the score's bar 0 is at 6 s, the drop at 14 s and the title hit at 22 s
  const SHOTS = [
    [6, 2, function (u) { put(C, 9.5 - 3.4 * u, 0.9, 0.42); put(T, 0.6, 0, 0.6); return { fov: 30 }; }],                     // low, in front of the nose
    [8, 2, function (u) { put(C, 2.6 + 0.5 * u, 1.95, 0.38); put(T, -0.8, 0.9, 0.48); return { fov: 52, shake: 0.012 }; }],   // beside the front wheel
    [10, 2, function (u) { const x = lerp(-4.5, 4.5, ease(u)); put(C, x, -5.8, 1.0); put(T, x * 0.12, 0, 0.6); return { fov: 40 }; }], // tracking alongside
    [12, 2, flyBy],                                                                                                       // roadside fly-by
    [14, 2, function (u) { put(C, -15 + 5 * u, 4 - 7 * u, 8.5 - 1.5 * u); put(T, 14, 0, 0.5); return { fov: 52 }; }],          // crane over the pack
    [16, 2, function (u) { put(C, -7.0, 0.5 * Math.sin(u * Math.PI), 1.05); put(T, 14, 0, 0.9); return { fov: 50, roll: 0.025 * Math.sin(u * 3) }; }], // low chase into the sun
    [18, 2, function (u) { const a = lerp(0.7, -0.7, ease(u)); put(C, 7 * Math.cos(a), 7 * Math.sin(a), 0.9); put(T, 0.4, 0, 0.6); return { fov: 36 }; }], // orbit across the nose
    [20, 0.5, function () { put(C, -2.2, -1.9, 0.35); put(T, 0.6, -0.9, 0.42); return { fov: 55, shake: 0.01 }; }],           // quick cuts on the beat
    [20.5, 0.5, function () { put(C, 0.6, 0, 9.5); put(T, 1.4, 0, 0); return { fov: 50 }; }],
    [21, 0.5, function () { put(C, -5.0, 0.3, 0.5); put(T, 0, 0, 0.55); return { fov: 34 }; }],
    [21.5, 0.5, function () { put(C, 5.5, -0.8, 0.3); put(T, 0, 0, 0.6); return { fov: 62 }; }]
  ];
  // The title: low behind the car as it pulls away, tail lights in frame, the stencilled title above; over its
  // last 1.5 s it eases into the menu's showcase framing, so the hand-over to the menu is seamless.
  function titleShot(s) {
    const dist = 6.2 + 1.2 * s, l = side * 1.4;
    const lat = clamp(player.x * LATU - l, -LATU * 0.9, LATU * 0.9);
    put(C, -dist, player.x * LATU - lat, 0.55);
    put(T, 4, 0, 1.6);
    const k = ease(clamp((s - 1.2) / 1.5, 0, 1));
    if (k <= 0) return { fov: 50 };
    V.copy(C); R.copy(T);
    const sh = showcase(s, 0);                       // sets C and T to the showcase framing
    C.lerpVectors(V, C, k); T.lerpVectors(R, T, k);
    return { fov: lerp(50, sh.fov, k) };
  }
  // Front three-quarter view of the moving car. k = 1 moves the car to the right third (the menu sits on the left).
  function showcase(s, k) {
    const a = 0.62 + 0.28 * Math.sin(s * 0.11), dist = 6.8, h = 1.25 + 0.2 * Math.sin(s * 0.07), fov = 38;
    // keep the camera over the asphalt: lamps and signs stand just beyond the kerbs
    const l = side * dist * Math.sin(a), lat = clamp(player.x * LATU - l, -LATU * 0.9, LATU * 0.9);
    put(C, dist * Math.cos(a), player.x * LATU - lat, h);
    put(T, 0, 0, 0.62);
    if (k > 0 && W / H > 1.1) {    // aim left of the car, so it lands about a third of the way in from the right edge
      V.subVectors(T, C).normalize(); R.crossVectors(V, Y).normalize();
      T.addScaledVector(R, -0.34 * k * Math.tan(fov * Math.PI / 360) * (W / H) * C.distanceTo(T));
    }
    return { fov: fov };
  }
  function apply(camera, dt) {
    if (!active()) return false;
    hero();
    const want = player.x > 0.2 ? 1 : (player.x < -0.2 ? -1 : side);    // keep the camera over the road
    side += (want - side) * Math.min(1, dt * 0.6);
    let r;
    if (mode === 'intro') {
      const t = intro.time();
      let k = -1;
      for (let i = 0; i < SHOTS.length; i++) if (t >= SHOTS[i][0] && t < SHOTS[i][0] + SHOTS[i][1]) { k = i; break; }
      shot = k;
      if (k >= 0) r = SHOTS[k][2](clamp((t - SHOTS[k][0]) / SHOTS[k][1], 0, 1), dt);
      else { titleS = Math.max(0, t - 22); r = titleShot(titleS); }     // low, the sky behind the logotype
    } else {
      menuT += dt;
      r = showcase(menuFrom + menuT, Math.min(1, menuT / 1.2));
    }
    camera.position.copy(C);
    if (r.shake && !reducedMotion) {
      const n = performance.now() / 1000;
      camera.position.add(V.set(Math.sin(n * 61), Math.sin(n * 47 + 1.3), Math.sin(n * 53 + 2.1)).multiplyScalar(r.shake));
    }
    // never below the road: on hills the road behind or ahead of the car can be higher than the car itself
    V.subVectors(camera.position, P);
    groundAt(player.z + V.dot(Fw) / WS, _gc);
    if (camera.position.y < _gc.y + 0.35) camera.position.y = _gc.y + 0.35;
    camera.lookAt(T);
    if (r.roll && !reducedMotion) camera.rotateZ(r.roll);
    camera.fov = r.fov; camera.updateProjectionMatrix();
    // a rival this close to the lens would fill the frame with the inside of its body
    for (const c of rivals) {
      if (c.obj && c.obj.visible && c._pos && c._pos.distanceToSquared(camera.position) < 36) { c.obj.visible = false; c._camHid = true; }
    }
    return true;
  }
  function active() { return !!mode && S.phase === 'title' && GL_OK; }
  return {
    apply: apply,
    active: active,
    // the title shot and the menu show the hero alone: a rival driving through the camera would black out the view
    solo: function () { return active() && (mode === 'menu' || intro.time() >= 22); },
    startIntro: function () { mode = 'intro'; run++; shot = -1; titleS = 0; },
    startMenu: function (fromTitle) { mode = 'menu'; menuT = 0; menuFrom = fromTitle ? titleS : 0; shot = -1; },
    state: function () { return { mode: mode, shot: shot }; }
  };
})();

// ---------------------------------------------------------------- HUD
const FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
function hudText(str, x, y, size, color, align, weight, maxW) {
  ctx.font = (weight || 800) + ' ' + Math.round(size) + 'px ' + FONT;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size / 6);
  ctx.strokeStyle = 'rgba(12,6,24,0.85)';
  ctx.fillStyle = color;
  if (maxW) { ctx.strokeText(str, x, y, maxW); ctx.fillText(str, x, y, maxW); }
  else { ctx.strokeText(str, x, y); ctx.fillText(str, x, y); }
}
function hudPanel(x, y, w, h) {
  ctx.fillStyle = 'rgba(14,10,30,0.62)';
  rr(ctx, x, y, w, h, Math.min(12, h / 4));
  ctx.fill();
}
function drawHUD() {
  const u = clamp(Math.min(W, H) / 34, 11, 24), pad = 12;
  const pos = currentPosition();
  hudPanel(pad, pad, u * 6.4, u * 3.9);
  hudText('POSITION', pad + u * 0.6, pad + u * 1.2, u * 0.62, '#ddd2ea', 'left', 700);
  hudText(pos + '/' + allCars.length, pad + u * 0.6, pad + u * 3.3, u * 2.1, pos === 1 ? '#ffd27a' : '#ffffff', 'left', 900);
  hudText('LAP ' + currentLap() + '/' + S.laps, W / 2, pad + u * 1.45, u * 1.25, '#ffffff', 'center', 900);
  const bw = Math.min(W * 0.32, 360), bx = W / 2 - bw / 2, by = pad + u * 2.05, bh = Math.max(6, u * 0.42);
  hudPanel(bx - 5, by - 5, bw + 10, bh + 10);
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(bx, by, bw, bh);
  for (let i = allCars.length - 1; i >= 0; i--) { // the player (index 0) is drawn last, on top
    const c = allCars[i], cx = bx + mod(c.dist, L) / L * bw, cy = by + bh / 2;
    ctx.beginPath(); ctx.arc(cx, cy, c.isPlayer ? bh * 0.95 : bh * 0.6, 0, Math.PI * 2);
    ctx.fillStyle = c.color; ctx.fill();
    if (c.isPlayer) { ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff'; ctx.stroke(); }
  }
  const finished = S.phase === 'finished';
  const rows = [
    ['TIME', finished ? S.finishTime : S.raceTime],
    ['LAP', S.phase === 'racing' ? S.raceTime - S.lapStart : (finished ? S.lastLap : 0)],
    ['LAST', S.lastLap],
    ['BEST', records.bestLap]
  ];
  const tw = u * 9.4, tx = W - pad - tw, ty = 64, th = u * (rows.length * 1.15 + 0.6);
  hudPanel(tx, ty, tw, th);
  for (let i = 0; i < rows.length; i++) {
    const yy = ty + u * (1.25 + i * 1.15);
    hudText(rows[i][0], tx + u * 0.6, yy, u * 0.7, '#ddd2ea', 'left', 700);
    hudText(fmtTime(rows[i][1]), tx + tw - u * 0.6, yy, u * 0.95, '#ffffff', 'right', 800);
  }
  const pct = player.speed / MAX_SPEED, kmh = Math.round(pct * KMH_AT_MAX);
  const sw = u * 7.4, shh = u * 3.7, sx0 = W - pad - sw, sy0 = touchUI ? ty + th + 10 : H - pad - shh;
  hudPanel(sx0, sy0, sw, shh);
  hudText(String(kmh), sx0 + sw - u * 2.9, sy0 + u * 2.3, u * 2.1, '#ffffff', 'right', 900);
  hudText('km/h', sx0 + sw - u * 0.6, sy0 + u * 2.3, u * 0.75, '#ddd2ea', 'right', 700);
  hudText(player.reverse ? 'R' : 'D', sx0 + u * 0.6, sy0 + u * 1.15, u * 0.85, player.reverse ? '#ff8a7a' : '#9dff8a', 'left', 900);   // the gear, top left of the panel
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(sx0 + u * 0.6, sy0 + u * 2.8, sw - u * 1.2, u * 0.45);
  ctx.fillStyle = pct > 0.9 ? '#ff7a59' : (pct > 0.6 ? '#ffd27a' : '#9dff8a');
  ctx.fillRect(sx0 + u * 0.6, sy0 + u * 2.8, (sw - u * 1.2) * pct, u * 0.45);
  if (player.offroad && S.phase === 'racing') hudText('OFF ROAD', W / 2, H * 0.6, u * 0.9, '#ffd27a', 'center', 800);
  if (player.wrongWay && S.phase === 'racing') hudText('WRONG WAY', W / 2, H * 0.52, u * 1.5, '#ff5a4a', 'center', 900);
  if (S.phase === 'countdown') {
    const n = Math.max(1, Math.ceil(S.countdown)), frac = S.countdown - (n - 1);
    hudText(String(n), W / 2, H * 0.42, u * (4 + frac * 1.5), '#ffd27a', 'center', 900);
  }
  if (S.msgT > 0 && S.msg) {
    ctx.globalAlpha = clamp(S.msgT / 0.35, 0, 1);
    hudText(S.msg, W / 2, H * 0.3, u * 1.9, S.msgColor, 'center', 900, W * 0.9);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- screens
const $ = function (id) { return document.getElementById(id); };
const el = {
  title: $('screen-title'), pause: $('screen-pause'), finish: $('screen-finish'), start: $('start-btn'),
  lapBtns: Array.prototype.slice.call(document.querySelectorAll('#lap-choices button')),
  recLap: $('rec-lap'), recRace: $('rec-race'), recRaceLabel: $('rec-race-label'), storageNote: $('storage-note'),
  resume: $('resume-btn'), restart: $('restart-btn'), quit: $('quit-btn'), pauseInfo: $('pause-info'),
  finH: $('finish-h'), finPos: $('finish-pos'), finTime: $('fin-time'), finLap: $('fin-lap'),
  finRecLap: $('fin-rec-lap'), finRecRace: $('fin-rec-race'), finRecRaceLabel: $('fin-rec-race-label'), finBadges: $('fin-badges'),
  again: $('again-btn'), toTitle: $('title-btn'), pauseBtn: $('pause-btn'), muteBtn: $('mute-btn'),
  sndWaves: $('snd-waves'), sndX: $('snd-x'), touch: $('touch'), live: $('live')
};
// ---- main menu: Controls and Credits open as panels in the same column; Back or Esc closes them
const menu = (function () {
  const main = $('menu-main'), panels = { controls: $('menu-controls'), credits: $('menu-credits') };
  const openers = { controls: $('controls-btn'), credits: $('credits-btn') };
  let sub = null;
  function focusEl(e) { try { e.focus({ preventScroll: true }); } catch (err) { e.focus(); } }
  function show(name) {
    sub = name;
    main.hidden = !!name;
    for (const k in panels) { panels[k].hidden = k !== name; openers[k].setAttribute('aria-expanded', String(k === name)); }
  }
  function open(name) { if (!panels[name]) return; show(name); focusEl(panels[name].querySelector('h2')); }
  function close() { if (!sub) return; const name = sub; show(null); focusEl(openers[name]); }
  function move(d) {
    const scope = sub ? panels[sub] : main;
    const items = Array.prototype.filter.call(scope.querySelectorAll('button, a[href]'), function (b) { return !b.disabled && b.offsetParent !== null; });
    if (!items.length) return;
    let i = items.indexOf(document.activeElement);
    i = i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length;
    focusEl(items[i]);
    if (items[i].scrollIntoView) items[i].scrollIntoView({ block: 'nearest' });   // the column scrolls on short windows
  }
  openers.controls.addEventListener('click', function () { open('controls'); });
  openers.credits.addEventListener('click', function () { open('credits'); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-back]'), function (b) { b.addEventListener('click', close); });
  return { open: open, close: close, reset: function () { show(null); }, move: move, sub: function () { return sub; } };
})();
let screenName = 'title';
let touchUI = false;
try { touchUI = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { touchUI = false; }
let announceTimer = 0;
function announce(text) {
  el.live.textContent = '';
  clearTimeout(announceTimer);
  announceTimer = setTimeout(function () { el.live.textContent = text; }, 80);
}
function updateChrome() {
  const live = screenName === null && (S.phase === 'countdown' || S.phase === 'racing');
  el.pauseBtn.hidden = !live;
  el.touch.hidden = !(live && touchUI);
}
function showScreen(name) {
  screenName = name;
  el.title.hidden = name !== 'title';
  el.pause.hidden = name !== 'pause';
  el.finish.hidden = name !== 'finish';
  updateChrome();
  if (name === 'title') menu.reset();
  const target = name === 'title' ? el.start : (name === 'pause' ? el.resume : (name === 'finish' ? el.again : null));
  if (target) {
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
  } else {
    const a = document.activeElement;
    if (a && a !== document.body && a.closest && a.closest('.overlay, #screen-title') && a.blur) a.blur();
  }
}
function refreshTitle() {
  el.lapBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-laps')) === S.laps)); });
  el.recLap.textContent = fmtTime(records.bestLap);
  el.recRaceLabel.textContent = 'Best ' + S.laps + '-lap race';
  el.recRace.textContent = fmtTime(records.bestRace[S.laps]);
}
function setLaps(n) {
  if (LAP_CHOICES.indexOf(n) < 0) return;
  S.laps = n; records.laps = n; saveRecords(); refreshTitle();
}
function stepLaps(d) {
  const i = LAP_CHOICES.indexOf(S.laps);
  setLaps(LAP_CHOICES[clamp(i + d, 0, LAP_CHOICES.length - 1)]);
}
function setMuted(m, save) {
  records.muted = !!m;
  audio.setMuted(records.muted);
  el.muteBtn.setAttribute('aria-pressed', String(records.muted));
  el.sndWaves.style.display = records.muted ? 'none' : '';
  el.sndX.style.display = records.muted ? '' : 'none';
  if (save) saveRecords();
}
function toggleMute() { audio.unlock(); setMuted(!records.muted, true); }
function resetRaceState(phase) {
  S.phase = phase; S.paused = false; S.countdown = COUNTDOWN; S.lastBeep = COUNTDOWN + 1; S.raceTime = 0; S.lapStart = 0;
  S.lastLap = null; S.raceBestLap = null; S.finishOrder = []; S.finishPos = 0; S.finishTime = null; S.finishDelay = 0;
  S.finishShown = false; S.newLapRecord = false; S.newRaceRecord = false; S.msg = ''; S.msgT = 0; S.shake = 0; S.flash = 0;
}
function startRace() {
  audio.unlock();
  music.stop(0.8);
  pickTimeOfDay();
  setupGrid();
  resetRaceState('countdown');
  showScreen(null);
  announce('Race starting: ' + S.laps + (S.laps === 1 ? ' lap' : ' laps') + ' against ' + rivals.length + ' rivals. You start last.');
}
// silent: set up the title state without showing the menu (start-up, behind the boot screen)
function goTitle(silent) {
  setupGrid();
  resetRaceState('title');
  clearInput();
  refreshTitle();
  if (silent === true) { showScreen(null); return; }
  showScreen('title');
  director.startMenu(false);
  music.ensureMenu();
}
function pauseGame(auto) {
  if (S.paused || (S.phase !== 'countdown' && S.phase !== 'racing')) return;
  S.paused = true;
  clearInput();
  audio.silence();
  el.pauseInfo.textContent = (auto ? 'The game paused because the window lost focus. ' : '') +
    'Lap ' + currentLap() + ' of ' + S.laps + ', position ' + ordinal(currentPosition()) + ' of ' + allCars.length +
    ', time ' + fmtTime(S.raceTime) + '.';
  showScreen('pause');
  announce('Paused');
}
function resumeGame() {
  if (!S.paused) return;
  S.paused = false;
  showScreen(null);
  announce('Resumed');
}
function showFinish() {
  S.finishShown = true;
  S.msgT = 0; // the panel replaces the canvas banner
  const pos = S.finishPos;
  el.finH.textContent = pos === 1 ? 'You win!' : 'Finished ' + ordinal(pos);
  el.finPos.textContent = 'You finished ' + ordinal(pos) + ' of ' + allCars.length + ' after starting last.';
  el.finTime.textContent = fmtTime(S.finishTime);
  el.finLap.textContent = fmtTime(S.raceBestLap);
  el.finRecLap.textContent = fmtTime(records.bestLap);
  el.finRecRaceLabel.textContent = 'Record ' + S.laps + '-lap race';
  el.finRecRace.textContent = fmtTime(records.bestRace[S.laps]);
  while (el.finBadges.firstChild) el.finBadges.removeChild(el.finBadges.firstChild);
  function badge(text) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = text; el.finBadges.appendChild(b); }
  if (S.newRaceRecord) badge('New race record');
  if (S.newLapRecord) badge('New lap record');
  if (!store.available()) badge('Records last until this page closes: this browser blocks storage for local files');
  showScreen('finish');
  announce(el.finH.textContent + '. Race time ' + fmtTime(S.finishTime) + '.');
}
function step(h) {
  if (S.phase === 'title') {
    stepCars(h, autopilot(player, 0.93), false);
  } else if (S.phase === 'countdown') {
    S.countdown -= h;
    const n = Math.ceil(S.countdown);
    if (n > 0 && n < S.lastBeep) { S.lastBeep = n; audio.tone(440, 0, 0.2, 0.2); }
    if (S.countdown <= 0) {
      S.phase = 'racing'; S.raceTime = 0; S.lapStart = 0;
      showMsg('GO!', 1, '#9dff8a'); audio.tone(880, 0, 0.4, 0.22); announce('Go!');
      updateChrome();
    }
  } else if (S.phase === 'racing') {
    S.raceTime += h;
    stepCars(h, readInput(), true);
  } else if (S.phase === 'finished') {
    S.raceTime += h;
    stepCars(h, autopilot(player, 0.62), true);
    if (!S.finishShown) { S.finishDelay -= h; if (S.finishDelay <= 0) showFinish(); }
  }
  if (S.msgT > 0) S.msgT -= h;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - h * 2.5);
  if (S.flash > 0) S.flash = Math.max(0, S.flash - h * 2);
  weatherStep(h);
}

// ---------------------------------------------------------------- input wiring
const DRIVE = { ArrowUp: 'accel', KeyW: 'accel', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
const DRIVE_CHAR = { w: 'accel', s: 'brake', a: 'left', d: 'right', Up: 'accel', Down: 'brake', Left: 'left', Right: 'right' };
// Drive keys match the key position (WASD on any layout) and also the printed letter, so the
// instructions work on AZERTY too; both routes only ever map a key to a drive action.
function driveOf(e) {
  const k = typeof e.key === 'string' ? e.key : '';
  return DRIVE[e.code] || DRIVE[k] || DRIVE_CHAR[k.length === 1 ? k.toLowerCase() : k] || null;
}
// Shortcuts follow the letter printed on the key; non-Latin layouts fall back to the key position.
const SHORTCUT = { p: 'pause', m: 'mute', r: 'restart', q: 'quit' };
function shortcutOf(e) {
  const k = typeof e.key === 'string' ? e.key : '';
  if (k === 'Escape' || k === 'Esc') return 'escape';
  let ch = k.length === 1 ? k.toLowerCase() : '';
  const nonLatin = k.length !== 1 || k.charCodeAt(0) > 127; // e.g. Cyrillic letters, 'Process', 'Unidentified'
  if (!/^[a-z]$/.test(ch) && nonLatin && /^Key[A-Z]$/.test(e.code || '')) ch = e.code.charAt(3).toLowerCase();
  return SHORTCUT[ch] || null;
}
function shortcutUseful(sc) {
  const live = S.phase === 'countdown' || S.phase === 'racing';
  const done = S.phase === 'finished' && S.finishShown;
  if (sc === 'mute') return true;
  if (sc === 'pause' || sc === 'escape') return live || (sc === 'escape' && done);
  if (sc === 'restart') return S.paused || done;
  if (sc === 'quit') return S.paused;
  return false;
}
// Escape and lone modifier keys do not count as a user gesture for starting audio.
const NO_GESTURE = { Escape: 1, Esc: 1, Shift: 1, Control: 1, Alt: 1, Meta: 1, CapsLock: 1, Fn: 1, OS: 1 };
window.addEventListener('keydown', function (e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (!NO_GESTURE[k]) audio.unlock();
  // AltGr chords type characters (Linux reports no ctrl/alt for them), so they never fire shortcuts.
  const altGr = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
  const sc = altGr ? null : shortcutOf(e), act = driveOf(e);
  if (act && !(sc && shortcutUseful(sc))) {
    e.preventDefault();
    const onMenu = S.phase === 'title' && screenName === 'title';
    if (onMenu && (k === 'ArrowUp' || k === 'ArrowDown')) { menu.move(k === 'ArrowDown' ? 1 : -1); return; }
    keys[act] = true;
    if (onMenu && !menu.sub() && !e.repeat && (act === 'left' || act === 'right')) stepLaps(act === 'left' ? -1 : 1);
    return;
  }
  if (e.repeat) return;
  const onButton = !!(e.target && e.target.closest && e.target.closest('button, a[href], input, select, textarea, summary'));
  const isActivate = k === 'Enter' || k === ' ' || k === 'Spacebar';
  if (isActivate && onButton) return; // the focused control handles it
  if (sc === 'escape' && S.phase === 'title' && menu.sub()) { e.preventDefault(); menu.close(); return; }
  if (sc === 'pause' || sc === 'escape') {
    if (S.phase === 'countdown' || S.phase === 'racing') { e.preventDefault(); if (S.paused) resumeGame(); else pauseGame(false); }
    else if (sc === 'escape' && S.phase === 'finished' && S.finishShown) { e.preventDefault(); goTitle(); }
    return;
  }
  if (sc === 'mute') { toggleMute(); return; }
  if (sc === 'restart') { if (S.paused || (S.phase === 'finished' && S.finishShown)) startRace(); return; }
  if (sc === 'quit') { if (S.paused) goTitle(); return; }
  if (isActivate) {
    e.preventDefault();
    if ((S.phase === 'title' && screenName === 'title' && !menu.sub()) || (S.phase === 'finished' && S.finishShown)) startRace();
    else if (S.paused) resumeGame();
  }
});
window.addEventListener('keyup', function (e) {
  const act = driveOf(e);
  if (act) keys[act] = false;
});
// The frame loop stops in a hidden tab, so the engine is silenced here rather than left droning.
window.addEventListener('blur', function () { clearInput(); audio.silence(); pauseGame(true); });
document.addEventListener('visibilitychange', function () {
  if (document.hidden) { clearInput(); audio.silence(); audio.suspend(); pauseGame(true); }
  else audio.resume();
});
window.addEventListener('resize', function () { needResize = true; });
window.addEventListener('orientationchange', function () { needResize = true; });
window.addEventListener('pointerdown', function (e) {
  if (e.pointerType === 'touch' && !touchUI) { touchUI = true; updateChrome(); }
}, true);
Array.prototype.forEach.call(el.touch.querySelectorAll('.tbtn'), function (b) {
  const k = b.getAttribute('data-k');
  touchIds[k] = new Set();
  function on(e) {
    e.preventDefault();
    audio.unlock();
    touchIds[k].add(e.pointerId);
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* not every pointer can be captured */ }
    touchKeys[k] = true; b.classList.add('on');
  }
  function off(e) {
    touchIds[k].delete(e.pointerId);
    if (touchIds[k].size === 0) { touchKeys[k] = false; b.classList.remove('on'); }
  }
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off);
  b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
});
el.start.addEventListener('click', startRace);
el.lapBtns.forEach(function (b) { b.addEventListener('click', function () { setLaps(Number(b.getAttribute('data-laps'))); }); });
el.resume.addEventListener('click', resumeGame);
el.restart.addEventListener('click', startRace);
el.quit.addEventListener('click', goTitle);
el.again.addEventListener('click', startRace);
el.toTitle.addEventListener('click', goTitle);
el.pauseBtn.addEventListener('click', function () { pauseGame(false); });
el.muteBtn.addEventListener('click', toggleMute);

// ---------------------------------------------------------------- main loop
let lastFrame = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const now = ts / 1000;
  let dt = lastFrame ? now - lastFrame : 0;
  lastFrame = now;
  if (!(dt > 0)) dt = 0;
  if (dt > MAX_FRAME) dt = MAX_FRAME;
  if (needResize) resize();
  intro.update(ts);
  if (!S.paused && dt > 0) {
    const n = Math.ceil(dt / STEP), h = dt / n; // fixed-size sub-steps keep collisions reliable
    for (let i = 0; i < n; i++) step(h);
  }
  const engineOn = !S.paused && !document.hidden && (S.phase === 'countdown' || S.phase === 'racing' || (S.phase === 'finished' && !S.finishShown));
  audio.engine(player.speed / MAX_SPEED, engineOn, player.offroad && player.speed > 1, now);
  render();
  intro.draw();
  boot.rendered();
  music.tick();
}

// Read-only snapshot for automated checks and debugging. It cannot change the game.
window.EscapeRoute = window.DuskCoastRally = Object.freeze({   // the second name is kept for existing scripts
  version: '1.1.0',
  snapshot: function () {
    const seg = segAt(player.z);
    return {
      phase: S.phase, paused: S.paused, screen: screenName, laps: S.laps, lap: currentLap(), position: currentPosition(),
      cars: allCars.length, speed: player.speed, maxSpeed: MAX_SPEED, kmh: Math.round(player.speed / MAX_SPEED * KMH_AT_MAX),
      dist: player.dist, x: player.x, offroad: player.offroad, curve: seg.curve, curveAhead: curveAhead(player.z, 30),
      raceTime: S.raceTime, finishShown: S.finishShown, finishPosition: S.finishPos, finishTime: S.finishTime,
      muted: records.muted, storage: store.available(), bestLap: records.bestLap, trackLength: L, touchUI: touchUI,
      viewport: [W, H], canvas: [canvas.width, canvas.height],
      rivals: rivals.map(function (r) { return { dz: wrapDz(r.z - player.z), x: r.x, speed: r.speed }; }),
      boot: boot.state(), intro: intro.state(), music: music.state(), menuPanel: menu.sub(), director: director.state(),
      weatherHold: !!WX.hold, glOk: GL_OK, studio: STUDIO.name, game: STUDIO.game, logo3d: logo3d.ready(), airborne: !!player.air, daylight: TOD.t > 0.5, night: NIGHT.t > 0.5,
      heading: player.drive && player.drive.init ? Math.round(player.drive.yaw * 573) / 10 : 0, reverse: !!player.reverse, wrongWay: !!player.wrongWay
    };
  }
});

// ---------------------------------------------------------------- intro: studio sting, cinematic 3D shots with credits, title, menu
// Seconds: 0 studio logo, 4.6 "presents", 6 live 3D shots (letterboxed, with credits), 22 the title, 24.6 the menu.
// With reduced motion (or no 3D): a calm logo, the title over black, then the menu. No flashes, shakes or fast cuts.
const intro = (function () {
  const root = $('screen-intro'), cv = $('intro-cv'), g = cv.getContext('2d'), skipBtn = $('intro-skip');
  const T_PRESENTS = 4.6, T_SHOTS = 6.0, T_TITLE = 22.0, T_FADE = 24.1, T_END = 24.7;
  const R_TITLE = 3.6, R_REVEAL = 6.0, R_END = 6.6;      // reduced motion: the black lifts from R_REVEAL, the menu takes over at R_END
  let active = false, t = 0, lastTs = 0, reduced = false, heldWeather = false;
  let w = 1, h = 1, dpr = 1;
  function ramp(x, a, b) { return clamp((x - a) / (b - a), 0, 1); }
  function win(x, a, b, c, d) { return Math.min(ramp(x, a, b), 1 - ramp(x, c, d)); }
  function smooth(u) { return u * u * (3 - 2 * u); }
  function outBack(u) { const k = 1.70158; return 1 + (k + 1) * Math.pow(u - 1, 3) + k * Math.pow(u - 1, 2); }
  function fit() {
    const d = Math.min(window.devicePixelRatio || 1, 2), cw = Math.max(1, window.innerWidth || 1), ch = Math.max(1, window.innerHeight || 1);
    if (cw === w && ch === h && d === dpr && cv.width === Math.round(cw * d)) return;
    w = cw; h = ch; dpr = d; cv.width = Math.round(w * d); cv.height = Math.round(h * d);
  }
  // Letter-spaced text drawn one character at a time (canvas letterSpacing is not supported everywhere).
  // alphaOf(i, n) gives each letter its own opacity; a letter rises a little as it fades in.
  // While outline > 0, each letter gets a dark edge that keeps white text readable over bright daylight.
  let outline = 0;
  function spacedEach(str, x, y, size, space, fill, alphaOf, weight, align, italic) {
    g.font = (italic ? 'italic ' : '') + (weight || 800) + ' ' + Math.round(size) + 'px ' + FONT;
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = fill;
    const chars = Array.from(str), ws = chars.map(function (c) { return g.measureText(c).width; });
    const total = ws.reduce(function (a, b) { return a + b; }, 0) + space * Math.max(0, chars.length - 1);
    let px = align === 'left' ? x : x - total / 2;
    if (outline > 0) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * outline); g.strokeStyle = 'rgba(8,16,30,0.8)'; }
    for (let i = 0; i < chars.length; i++) {
      const a = clamp(alphaOf(i, chars.length), 0, 1);
      if (a > 0) {
        g.globalAlpha = a;
        if (outline > 0) g.strokeText(chars[i], px, y + (1 - a) * size * 0.2);
        g.fillText(chars[i], px, y + (1 - a) * size * 0.2);
      }
      px += ws[i] + space;
    }
    g.globalAlpha = 1;
    return total;
  }
  function spaced(str, x, y, size, space, fill, alpha, weight, align, italic) {
    return spacedEach(str, x, y, size, space, fill, function () { return alpha; }, weight, align, italic);
  }
  // The 2D studio logo, for browsers without WebGL: the same NEON STUDIO sign, as glowing outline type, with
  // the tubes striking one after another as in the 3D version.
  const NEON_ON = [0.5, 0.82, 1.14, 1.46, 2.0];
  function neonK(tt, i, calm) {
    if (calm) return ramp(tt, 0.3, 1.0);
    const t = tt - NEON_ON[i];
    if (t < 0) return 0;
    let k = t < 0.08 ? t / 0.08 : 1;
    if (i === 2 && t > 0.2 && t < 0.27) k *= 0.6;
    return k;
  }
  function drawNeon2D(tt, calm, fade) {
    const cx = w / 2, cy = h * 0.42, size = clamp(Math.min(w * 0.17, h * 0.3), 40, 220);
    g.save();
    g.font = '800 ' + Math.round(size) + 'px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left'; g.lineJoin = 'round';
    const word = 'NEON', gap = size * 0.12, ws = Array.from(word).map(function (c) { return g.measureText(c).width; });
    let x = cx - (ws.reduce(function (a2, b2) { return a2 + b2; }, 0) + gap * 3) / 2;
    for (let i = 0; i < 4; i++) {
      const k = neonK(tt, i, calm) * fade;
      if (k > 0) {
        g.globalAlpha = k;
        g.lineWidth = Math.max(3, size * 0.045); g.strokeStyle = '#ff3bd8';
        g.shadowColor = 'rgba(255,59,216,0.9)'; g.shadowBlur = size * 0.18; g.strokeText(word[i], x, cy);
        g.shadowBlur = size * 0.05; g.lineWidth = Math.max(1, size * 0.012); g.strokeStyle = '#ffd6f6'; g.strokeText(word[i], x, cy);
      }
      x += ws[i] + gap;
    }
    const ks = neonK(tt, 4, calm) * fade;
    if (ks > 0) {
      g.shadowColor = 'rgba(62,240,255,0.85)'; g.shadowBlur = size * 0.12;
      spaced('STUDIO', cx, cy + size * 0.78, size * 0.3, size * 0.22, '#3ef0ff', ks, 700);
    }
    g.restore();
  }
  function drawLogo(tt) {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    drawNeon2D(tt, false, 1 - ramp(tt, 4.0, 4.5));
  }
  function drawLogoCalm(tt) {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    drawNeon2D(tt, true, 1 - ramp(tt, 3.0, R_TITLE));
  }
  function drawPresents(tt) {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    spaced('PRESENTS', w / 2, h / 2, clamp(w * 0.016, 11, 18), clamp(w * 0.008, 5, 12), '#cdbfae', win(tt, 4.75, 5.15, 5.45, 5.85), 500);
  }
  // ---- the cinematic part: letterbox, a fade from black, credits and taglines over the live 3D shots
  const CREDITS = [                       // [from, to, kind, text]
    [6.25, 7.8, 'credit', function () { return ['A', studioCaps(), 'PRODUCTION']; }],
    [8.25, 9.8, 'credit', function () { return ['A GAME BY', STUDIO.founder.toUpperCase(), '']; }],
    [10.3, 11.8, 'tag', function () { return ['ONE LAST JOB']; }],
    [12.3, 13.8, 'tag', function () { return ['ONE WAY OUT']; }],
    [16.3, 17.8, 'tag', function () { return ['EVERY UNIT IS LOOKING']; }],
    [18.3, 19.8, 'tag', function () { return ['DON\u2019T LOOK BACK']; }]
  ];
  function barH() { return Math.min(h * 0.13, Math.max(0, (h - w / 2.39) / 2)); }   // 2.39:1, as in cinemas
  function credit(lines, x, y, a, line) {
    const s1 = clamp(w * 0.013, 11, 16), s2 = clamp(w * 0.034, 18, 44);
    g.save(); g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 12;
    if (lines[0]) spaced(lines[0], x, y - s2 * 0.95, s1, s1 * 0.42, '#f2f5f8', a * 0.9, 500, 'left');
    const tw = spaced(lines[1], x, y, s2, s2 * 0.16, '#ffffff', a, 800, 'left');
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,138,61,' + a.toFixed(3) + ')'; g.fillRect(x, y + s2 * 0.62, tw * smooth(line), 3);
    if (lines[2]) spaced(lines[2], x, y + s2 * 1.05, s1, s1 * 0.42, '#f2f5f8', a * 0.9, 500, 'left');
    g.restore();
  }
  function tagline(text, x, y, a, inK) {
    const size = clamp(w * 0.046, 22, 60);
    g.save(); g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 18;
    spaced(text, x, y, size, size * lerp(0.55, 0.2, smooth(inK)), '#ffffff', a, 900, 'center', true);
    g.restore();
  }
  // driver name tags floating over the rivals, in the crane and chase shots
  const _nt = new THREE.Vector3();
  function nameTags(a) {
    if (a <= 0 || !cam) return;
    const size = clamp(w * 0.014, 11, 17), placed = [], list = [];
    g.save(); g.font = 'italic 800 ' + Math.round(size) + 'px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left';
    for (const c of rivals) {
      if (!c.obj || !c.obj.visible || !c._pos) continue;
      const d = c._pos.distanceTo(cam.position);
      if (d >= 5 && d <= 70) list.push({ c: c, d: d });
    }
    list.sort(function (p, q) { return p.d - q.d; });                       // nearest first: it keeps its tag
    for (const it of list) {
      const c = it.c, d = it.d;
      _nt.set(c._pos.x, c._pos.y + 1.9, c._pos.z).project(cam);
      if (_nt.z > 1 || Math.abs(_nt.x) > 0.95 || _nt.y > 0.9 || _nt.y < -0.9) continue;
      const x = (_nt.x * 0.5 + 0.5) * w, y = (-_nt.y * 0.5 + 0.5) * h, name = c.name.toUpperCase(), tw = g.measureText(name).width;
      const box = { x: x - tw / 2 - size * 1.6, y: y - size * 0.8, w: tw + size * 2.2, h: size * 1.6 };
      if (placed.some(function (b) { return box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h; })) continue;
      placed.push(box);
      const al = a * clamp((70 - d) / 20, 0, 1);
      g.globalAlpha = al * 0.55; g.fillStyle = '#0b1220'; rr(g, box.x, box.y, box.w, box.h, 3); g.fill();
      g.globalAlpha = al; g.fillStyle = c.color; g.fillRect(x - tw / 2 - size * 1.25, y - size * 0.5, size * 0.9, size);
      g.fillStyle = '#ffffff'; g.fillText(name, x - tw / 2, y);
    }
    g.restore();
  }
  function drawCinema(tt) {
    outline = 0.07;
    try { cinemaBody(tt); } finally { outline = 0; }
  }
  function cinemaBody(tt) {
    const k = smooth(ramp(tt, T_SHOTS, T_SHOTS + 0.5)) * (1 - smooth(ramp(tt, T_TITLE, T_TITLE + 0.6))), bh = barH() * k;
    if (tt < T_SHOTS + 0.45) { g.fillStyle = 'rgba(0,0,0,' + (1 - ramp(tt, T_SHOTS, T_SHOTS + 0.45)).toFixed(3) + ')'; g.fillRect(0, 0, w, h); }
    nameTags(Math.max(win(tt, 14.2, 14.6, 15.6, 15.95), win(tt, 16.2, 16.6, 17.6, 17.95)));
    if (bh > 0.5) { g.fillStyle = '#000'; g.fillRect(0, 0, w, bh); g.fillRect(0, h - bh, w, bh); }
    for (const c of CREDITS) {
      const a = win(tt, c[0], c[0] + 0.3, c[1] - 0.3, c[1]);
      if (a <= 0) continue;
      const lines = c[3]();
      if (c[2] === 'credit') credit(lines, w * 0.07 + (tt - c[0]) * 6, h - barH() - h * 0.11, a, ramp(tt, c[0] + 0.2, c[0] + 0.8));
      else tagline(lines[0], w / 2, barH() + h * 0.16, a, ramp(tt, c[0], c[0] + 0.45));
    }
    const ma = win(tt, 6.4, 6.9, 9.0, 9.5);   // what is playing, for anyone watching with the sound off
    const what = TRACK.buf ? '\u266A  MUSIC  \u00B7  ' + TRACK.title.toUpperCase() : '\u266A  COASTLINE RUN  \u00B7  ORIGINAL SCORE';
    outline = 0;                              // the caption sits in the black bar: no outline needed
    if (ma > 0) spaced(what, 18, h - Math.max(16, barH() * 0.5), clamp(w * 0.012, 12, 15), 2, '#d6dde6', ma * 0.85, 500, 'left');
  }
  // ---- the title: ESCAPE ROUTE, as a getaway. Red and blue police light washes the frame from the sides
  // (two slow alternations, never more than 3 flashes a second), the letters slam in stencilled and worn, like
  // spray paint through a stencil, a strip of police tape runs across, and the studio line follows.
  let grime = null;
  // The wear: opaque chips, flakes and grit on a transparent canvas, cut out of the letters (destination-out),
  // so the paint stays solid and only the chips show through.
  function grimeCanvas() {
    if (grime) return grime;
    const c = makeCanvas(1024, 256), q = c.getContext('2d'), rnd = mulberry32(4041);
    q.fillStyle = '#000';
    for (let i = 0; i < 700; i++) {                // chipped flakes: small irregular polygons, mostly tiny
      const cx = rnd() * 1024, cy = rnd() * 256, r = Math.pow(rnd(), 4) * 9 + 0.8, n = 5 + Math.floor(rnd() * 3);
      q.globalAlpha = 0.6 + rnd() * 0.4; q.beginPath();
      for (let k2 = 0; k2 < n; k2++) {
        const a2 = k2 / n * 6.2832 + rnd() * 0.6, rr2 = r * (0.5 + rnd() * 0.7);
        if (k2) q.lineTo(cx + Math.cos(a2) * rr2, cy + Math.sin(a2) * rr2 * 0.7); else q.moveTo(cx + Math.cos(a2) * rr2, cy + Math.sin(a2) * rr2 * 0.7);
      }
      q.closePath(); q.fill();
    }
    q.lineCap = 'round'; q.strokeStyle = '#000';
    for (let i = 0; i < 30; i++) { q.globalAlpha = 0.5 + rnd() * 0.4; q.lineWidth = 0.8 + rnd() * 1.8; q.beginPath(); const x = rnd() * 1024, y = rnd() * 256; q.moveTo(x, y); q.lineTo(x + (rnd() - 0.5) * 200, y + (rnd() - 0.5) * 40); q.stroke(); }
    for (let i = 0; i < 2500; i++) { q.globalAlpha = 0.3 + rnd() * 0.4; q.fillRect(rnd() * 1024, rnd() * 256, 1 + rnd() * 1.5, 1 + rnd() * 1.5); }   // fine grit
    q.globalAlpha = 1;
    grime = c;
    return c;
  }
  // Stencil letters: the bold face with a thin bridge cut through each letter, then worn. Rendered once per
  // word, size and wear step, at device resolution, and reused every frame.
  const stencilCache = new Map();
  function stencilWord(str, x, y, size, fill, worn) {
    const sz = Math.round(size), wq = Math.round(clamp(worn, 0, 1) * 10) / 10, key = str + '|' + sz + '|' + fill + '|' + wq + '|' + dpr;
    let e = stencilCache.get(key);
    if (!e) {
      const cw = Math.ceil(sz * str.length * 0.86 + sz), chh = Math.ceil(sz * 1.35);
      const cv = makeCanvas(cw * dpr, chh * dpr), q = cv.getContext('2d');
      q.scale(dpr, dpr);
      q.font = '900 ' + sz + 'px ' + FONT; q.textBaseline = 'alphabetic'; q.textAlign = 'left';
      const tw = q.measureText(str).width, base = sz * 1.04, ox = (cw - tw) / 2;
      q.fillStyle = fill; q.fillText(str, ox, base);
      q.globalCompositeOperation = 'destination-out';
      let px = ox;
      for (const ch of str) {                    // a bridge through the middle of each letter
        const chw = q.measureText(ch).width;
        if (ch !== ' ') q.fillRect(px + chw * 0.46, base - sz * 0.8, Math.max(2, sz * 0.055), sz * 0.86);
        px += chw;
      }
      if (wq > 0) { q.globalAlpha = Math.min(1, wq * 1.6); q.drawImage(grimeCanvas(), 0, 0, cw, chh); }
      q.globalAlpha = 1; q.globalCompositeOperation = 'source-over';
      e = { cv: cv, w: cw, h: chh, tw: tw, base: base };
      if (stencilCache.size > 12) stencilCache.clear();          // a resize brings new sizes: keep only the current few
      stencilCache.set(key, e);
    }
    g.drawImage(e.cv, x - e.w / 2, y - e.base, e.w, e.h);
    return e.tw;
  }
  function tape(y, tilt, a, label) {             // police tape: yellow, black type, running off both edges
    if (a <= 0) return;
    const th = clamp(h * 0.05, 20, 40);
    g.save(); g.globalAlpha = a;
    g.translate(w / 2, y); g.rotate(tilt);
    g.fillStyle = '#f2c90f'; g.fillRect(-w, -th / 2, w * 2, th);
    g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(-w, -th / 2, w * 2, th * 0.08); g.fillRect(-w, th / 2 - th * 0.08, w * 2, th * 0.08);
    g.font = '900 ' + Math.round(th * 0.52) + 'px ' + FONT; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#111';
    const unit = label + '   \u25A0   ', uw = g.measureText(unit).width;
    for (let x = -w - ((Date.now() / 30) % uw) * 0; x < w; x += uw) g.fillText(unit, x, th * 0.04);
    g.restore();
  }
  function drawTitle(tt, calm) {
    const t1 = calm ? R_TITLE : T_TITLE, out = calm ? 1 - ramp(tt, R_REVEAL, R_END) : 1 - ramp(tt, T_FADE, T_END);
    const ink = calm ? ramp(tt, t1 + 0.2, t1 + 0.8) : ramp(tt, t1, t1 + 0.3);
    if (ink <= 0 || out <= 0) return;
    const s1 = tt - t1;
    // the frame darkens toward a night-time getaway, so the lights and the white stencil read
    g.fillStyle = 'rgba(4,6,14,' + ((calm ? 0.55 : 0.62) * ink * out).toFixed(3) + ')'; g.fillRect(0, 0, w, h);
    // police lights: red from the left, blue from the right, alternating at 1.25 Hz (two pairs), then a slow pulse
    if (!calm) {
      // red and blue swap sides every 0.4 s (1.25 alternations a second, each side under 3 a second); the wash
      // eases between sides over 0.15 s instead of switching hard, and settles to a slow glow after 1.6 s
      const ph = Math.floor(s1 / 0.4), side = ph % 2, strobe = s1 < 1.6 ? 1 : 0.35, k = strobe * ink * out;
      [[0, '230,30,45', side === 0], [1, '40,90,255', side === 1]].forEach(function (L) {
        const sw = Math.min(1, (s1 - ph * 0.4) / 0.15), on = L[2] ? lerp(0.18, 1, sw) : lerp(1, 0.18, ph === 0 ? 1 : sw), x0 = L[0] ? w : 0;
        const gr = g.createRadialGradient(x0, h * 0.45, 0, x0, h * 0.45, w * 0.75);
        gr.addColorStop(0, 'rgba(' + L[1] + ',' + (0.55 * on * k).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + L[1] + ',0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      });
    }
    const size = clamp(Math.min(w * 0.12, h * 0.2), 40, 170), cy = h * 0.44;
    // the slam: the letters drop in a little large and settle, with a short shake, as if stamped on
    const k = calm ? 1 : ramp(s1, 0, 0.3), sc = calm ? 1 : lerp(1.35, 1, k * k * (3 - 2 * k));
    const shk = calm ? 0 : Math.max(0, 1 - s1 / 0.4);
    g.save();
    g.translate(w / 2 + Math.sin(tt * 97) * 8 * shk, cy + Math.cos(tt * 83) * 6 * shk); g.scale(sc, sc);
    g.globalAlpha = ink * out;
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = size * 0.12; g.shadowOffsetY = size * 0.04;
    stencilWord('ESCAPE', 0, -size * 0.06, size, '#f4f1ea', calm ? 0.55 : lerp(0.2, 0.6, ramp(s1, 0.1, 0.8)));
    g.shadowBlur = 0;
    const rs = size * 0.62;
    g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = size * 0.08;
    stencilWord('ROUTE', 0, rs * 1.25, rs, '#e2312b', calm ? 0.5 : 0.45);
    g.restore();
    // police tape across the lower third, and the studio line on a dark strip
    const ta = (calm ? ink : ramp(s1, 0.5, 0.75)) * out;
    tape(cy + size * 1.32, -0.035, ta, 'POLICE LINE  DO NOT CROSS');
    const sub = (calm ? ink : ramp(s1, 0.9, 1.4)) * out;
    outline = 0.12;
    try { spaced('A ' + studioCaps() + ' GAME', w / 2, cy + size * 1.32 + clamp(h * 0.05, 20, 40) * 1.4, clamp(w * 0.013, 12, 16), 6, '#ffffff', sub, 700); }
    finally { outline = 0; }
  }
  // ---- control
  // The race is already under way when the camera finds it: the pack starts rolling, the hero at the back.
  function rollingStart() {
    setupGrid();
    for (const c of allCars) {
      c.dist += SEG_LEN * 40; c.z = zOf(c.dist);
      c.speed = c.isPlayer ? MAX_SPEED * 0.8 : c.top * 0.86;
      if (c.ride) c.ride.init = false;
      resetDrive(c); if (c.drive) c.drive.v = c.speed;
      c.air = false; c.jy = 0;
    }
  }
  function part() {
    if (!active) return 'none';
    if (reduced) return t < R_TITLE ? 'logo' : 'title';
    return t < T_PRESENTS ? 'logo' : (t < T_SHOTS ? 'presents' : (t < T_TITLE ? 'shots' : 'title'));
  }
  function play() {
    if (active) return;
    reduced = reducedMotion || !GL_OK;
    active = true; t = 0; lastTs = 0;
    clearInput(); showScreen(null);
    root.hidden = false; fit();
    rollingStart();
    if (!WX.hold && WX.mode === 'auto') { WX.hold = { rain: 0, wet: 0 }; WX.rain = 0; WX.wet = 0; heldWeather = true; }   // a dry, sunny road
    if (!TOD_FORCED) { TOD.t = 1; TOD.target = 1; }                                                                       // daylight
    if (reduced) director.startMenu(false); else director.startIntro();
    if (reduced) music.playSting(); else music.playIntro();   // without audio the visual clock runs on its own
    skipBtn.textContent = touchUI ? 'Skip intro' : 'Skip intro (Enter)';
    try { skipBtn.focus({ preventScroll: true }); } catch (e) { skipBtn.focus(); }
    draw();                  // black at once: the 3D canvas still holds an older frame
    announce(STUDIO.name + ' by ' + STUDIO.founder + ' presents Escape Route. Music: ' + (TRACK.buf ? TRACK.title : 'Coastline Run, an original theme') + '. ' +
      'The intro lasts about ' + Math.round(reduced ? R_END : T_END) + ' seconds; ' + (touchUI ? 'tap Skip intro to skip it.' : 'press Enter or Escape to skip it.'));
  }
  // Follows the frame clock, gently corrected toward the music's audio clock so cuts stay on the beat.
  function update(ts) {
    if (!active) return;
    const now = ts / 1000;
    let dt = lastTs ? now - lastTs : 0;
    lastTs = now;
    if (!(dt > 0)) dt = 0;
    if (dt > 1) dt = 1;
    t += dt;
    const at = music.introClock();
    if (at !== null && at >= 0) { const err = at - t; if (Math.abs(err) > 0.2) t = at; else t += err * 0.1; }
    if (t >= (reduced ? R_END : T_END)) finish(false);
  }
  function draw() {
    if (!active) return;
    fit();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const use3d = logo3d.ready();
    if (reduced) {
      if (t < R_TITLE) { if (use3d) drawLogoOverlay(t, true); else drawLogoCalm(t); }
      else { g.fillStyle = 'rgba(0,0,0,' + (1 - ramp(t, R_REVEAL, R_END)).toFixed(3) + ')'; g.fillRect(0, 0, w, h); drawTitle(t, true); }
      return;
    }
    if (t < T_PRESENTS) { if (use3d) drawLogoOverlay(t, false); else drawLogo(t); }
    else if (t < T_SHOTS) drawPresents(t);
    else { drawCinema(t); if (t >= T_TITLE) drawTitle(t, false); }
  }
  // Over the neon sign: a fade in from black, a quiet founder line under STUDIO once the sign is lit, and a
  // fade to black before "presents". No flashes or shakes: the sign's own light is the event.
  function drawLogoOverlay(tt, calm) {
    const s = logo3d.screen(0, -1.05, 0);
    if (s) {
      const a = calm ? win(tt, 0.6, 1.2, 3.0, R_TITLE) : win(tt, 2.5, 3.0, 4.0, 4.4);
      spaced('BY ' + STUDIO.founder.toUpperCase(), w / 2, s.y, clamp(w * 0.013, 11, 16), clamp(w * 0.008, 5, 12), '#8f97a6', a, 500);
    }
    const blk = calm ? 1 - win(tt, 0.1, 0.6, 3.0, R_TITLE) : Math.max(1 - ramp(tt, 0, 0.4), ramp(tt, 4.05, T_PRESENTS));
    if (blk > 0) { g.fillStyle = 'rgba(0,0,0,' + blk.toFixed(3) + ')'; g.fillRect(0, 0, w, h); }
  }
  function ease0(u) { return u * u * (3 - 2 * u); }
  function showMenu() {
    showScreen('title');
    el.title.classList.remove('fade-in'); void el.title.offsetWidth; el.title.classList.add('fade-in');
    clearTimeout(showMenu._t); showMenu._t = setTimeout(function () { el.title.classList.remove('fade-in'); }, 1400);   // once: not again on Back from a panel
  }
  function finish(skipped) {
    if (!active) return;
    active = false; root.hidden = true;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    if (heldWeather) { WX.hold = null; heldWeather = false; }
    director.startMenu(!skipped && !reduced);
    if (skipped) music.playMenu(); else music.ensureMenu();
    clearInput();
    showMenu();
    announce('Main menu');
  }
  skipBtn.addEventListener('click', function () { finish(true); });
  $('intro-btn').addEventListener('click', function () { audio.unlock(); play(); });
  // While the intro plays it owns the keyboard: Enter, Space or Esc skip it and M mutes; Tab and browser shortcuts still work.
  window.addEventListener('keydown', function (e) {
    if (!active || e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopImmediatePropagation();
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'Spacebar' || k === 'Escape' || k === 'Esc') { e.preventDefault(); if (!e.repeat) finish(true); }
    else if ((k === 'm' || k === 'M' || e.code === 'KeyM') && !e.repeat) { e.preventDefault(); toggleMute(); }
  }, true);
  return {
    play: play, update: update, draw: draw, skip: function () { finish(true); },
    covering: function () { return active && t < (reduced ? R_REVEAL : T_SHOTS); },   // fully black: the 3D view need not render
    logoTime: function () { return active && GL_OK && t < (reduced ? R_TITLE : T_PRESENTS) ? { t: t, calm: reduced } : null; },
    time: function () { return t; },
    active: function () { return active; },
    night: function () { return active && (reduced || t >= T_TITLE); },   // the title is presented at night; the calm intro is all night
    state: function () { return { active: active, t: Math.round(t * 100) / 100, part: part(), reduced: reduced }; }
  };
})();

// ---------------------------------------------------------------- boot: real loading progress, shader warm-up, press to start
// Browsers only allow sound after a key press or click, so the intro (which has music) waits for one.
const boot = (function () {
  const root = $('boot'), fill = $('boot-fill'), bar = $('boot-bar'), status = $('boot-status');
  const startBtn = $('boot-start'), note = $('boot-note'), help = $('boot-help');
  let shown = 0, base = 0, span = 0, l0 = 0, lastLoaded = 0, built = false, ready = false, started = false, warm = 0;
  let fence = null, fenceT = 0, readyAt = 0;
  function gpuDone() {                              // polled once a frame: never blocks the page
    if (!fence) return true;
    try {
      const gl = renderer.getContext();
      if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - fenceT < 60000) return false;
      gl.deleteSync(fence);
    } catch (e) { /* treat as done */ }
    fence = null;
    return true;
  }
  function setP(p) {
    p = clamp(p, 0, 1);
    if (p <= shown) return;
    shown = p; fill.style.width = (p * 100).toFixed(1) + '%'; bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  }
  // Every model file and texture reports here as it finishes, so the bar follows what has really arrived.
  THREE.DefaultLoadingManager.onProgress = function (url, loaded, total) {
    lastLoaded = loaded;
    const n = total - l0;
    if (n > 0 && span > 0) setP(base + span * clamp((loaded - l0) / n, 0, 1));
  };
  function phase(b, s, text) { base = b; span = s; l0 = lastLoaded; status.textContent = text; setP(b); }
  function yieldFrame() { return new Promise(function (r) { setTimeout(r, 30); }); }
  function markReady() {
    ready = true; setP(1); readyAt = Math.round(performance.now());
    status.textContent = 'Ready';
    if (touchUI) {
      startBtn.querySelector('.label').textContent = 'Tap to start';
      note.textContent = 'The intro has music. Use the speaker button at the top right to mute it.';
    }
    help.hidden = true; startBtn.hidden = false; note.hidden = false; root.classList.add('ready');
    try { startBtn.focus({ preventScroll: true }); } catch (e) { startBtn.focus(); }
    announce('Escape Route is ready. ' + (touchUI ? 'Tap to start.' : 'Press Enter to start.'));
  }
  function start() {
    if (!ready || started) return;
    started = true;
    audio.unlock();
    root.hidden = true;
    intro.play();
  }
  root.addEventListener('click', start);
  window.addEventListener('keydown', function (e) {
    if (started || root.hidden || e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopImmediatePropagation();
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') { e.preventDefault(); if (!e.repeat) start(); }
    else if ((k === 'm' || k === 'M' || e.code === 'KeyM') && !e.repeat) { e.preventDefault(); toggleMute(); }
  }, true);
  return {
    phase: phase,
    yieldFrame: yieldFrame,
    loaded: function () { built = true; phase(0.98, 0.02, 'Warming up the shaders'); },
    // The first frames compile every shader the menu needs. Then the studio logo and one daylight frame of the
    // race (the intro's lighting) are drawn once, so the intro does not pause to compile them.
    rendered: function () {
      if (!built || ready) return;
      warm++;
      if (warm === 3) {
        logo3d.warm();
        const t0 = TOD.t, k0 = TOD.target, h0 = WX.hold;
        TOD.t = 1; TOD.target = 1; WX.hold = { rain: 0, wet: 0 }; NIGHT.hold = 0;
        try { render(); } catch (e) { /* the intro compiles them instead */ }
        TOD.t = t0; TOD.target = k0; WX.hold = h0; NIGHT.hold = null;
        // The GPU runs this work after the call returns (shader compiles can take seconds on a slow chip). A fence
        // marks its end, so Press Enter only shows once it is done and the intro's first seconds do not stall.
        try { const gl = renderer.getContext(); if (gl.fenceSync) { fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); fenceT = performance.now(); } }
        catch (e) { fence = null; }
      }
      if (warm >= 4 && gpuDone()) markReady();
    },
    fail: function (text) {
      status.textContent = text;
      help.textContent = 'This 3D version runs through its small local server: run start.sh or python3 serve.py, then open http://127.0.0.1:8000.';
      help.classList.remove('wait'); help.style.opacity = '1';
      announce(text + ' ' + help.textContent);
    },
    covering: function () { return (ready || warm >= 4) && !started; },   // after the warm-up, nothing more is queued for the GPU
    state: function () { return { progress: Math.round(shown * 100), ready: ready, started: started, status: status.textContent, readyAt: readyAt }; }
  };
})();

// ---------------------------------------------------------------- start-up
applyStudioNames();
buildSprites();
buildTrack();
decorate();
try { await loadCarModels(); } catch (e) { boot.fail('The 3D models could not be loaded.'); throw e; }
await initWorld();
S.laps = records.laps;
setMuted(records.muted, false);
if (!store.available()) el.storageNote.textContent = 'This browser blocks storage for local files, so best times last only until the page closes.';
goTitle(true);            // the menu waits behind the boot screen and the intro
requestAnimationFrame(frame);
window.__dbg = { hit: function (s, c, sd) { contact(s, c, sd); }, player: player, wheels: function () { return { n: player.obj.userData.wheels.length, r: player.obj.userData.R, spin: player.obj.userData.spin }; } };
boot.loaded();            // ready after a few warm-up frames; then Enter or a click starts the intro
