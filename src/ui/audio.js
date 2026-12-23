// 音乐与音效，全部用 WebAudio 实时合成，没有音频文件。
import { TRACKS, parseBass, parseMelody } from './scores.js';

let ctx = null;
let out = {}; // { master, music, sfx, room }
let volumes = { music: 0.5, sfx: 0.8 };
let voice = 'calls';
let track = null; // 想放的曲子
let player = null; // 正在放的 { id, timer, ... }
let tense = false;
const strings = new Map(); // 拨弦音色缓存

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function build() {
  ctx = new (window.AudioContext ?? window.webkitAudioContext)();
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -14;
  master.connect(ctx.destination);
  const music = ctx.createGain();
  const sfx = ctx.createGain();
  music.connect(master);
  sfx.connect(master);
  // 混响：衰减的噪声当房间
  const size = Math.floor(ctx.sampleRate * 2.2);
  const impulse = ctx.createBuffer(2, size, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = impulse.getChannelData(c);
    for (let i = 0; i < size; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 3.2;
  }
  const room = ctx.createConvolver();
  room.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.22;
  room.connect(wet).connect(music);
  out = { master, music, sfx, room };
  applyVolumes();
}

const applyVolumes = () => {
  if (!ctx) return;
  out.music.gain.setTargetAtTime(volumes.music * 0.55, ctx.currentTime, 0.1);
  out.sfx.gain.setTargetAtTime(volumes.sfx, ctx.currentTime, 0.02);
};

/** 浏览器要求先有一次点击才能出声 */
export function unlockAudio() {
  try {
    if (!ctx) build();
    if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {});
    startMusic();
  } catch { ctx = null; }
}

export function setAudio({ music, sfx, voice: v }) {
  volumes = { music, sfx };
  voice = v;
  applyVolumes();
  if (music > 0) startMusic(); else stopMusic();
}

document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
});

// ---------- 乐器 ----------

/** Karplus-Strong 拨弦，每个音高算一次 */
function stringBuffer(midi) {
  if (strings.has(midi)) return strings.get(midi);
  const rate = ctx.sampleRate;
  const f = hz(midi);
  const period = rate / f;
  const n = Math.floor(period);
  const length = Math.floor(rate * Math.min(2.8, 1.2 + 200 / f));
  const buffer = ctx.createBuffer(1, length, rate);
  const d = buffer.getChannelData(0);
  let low = 0;
  for (let i = 0; i < n; i++) { low += 0.55 * (Math.random() * 2 - 1 - low); d[i] = low; }
  // 拨弦位置在五分之一处，削掉对应的泛音，更像筝
  const pick = Math.floor(n / 5);
  for (let i = n - 1; i >= pick; i--) d[i] -= 0.7 * d[i - pick];
  const frac = period - n;
  const keep = 0.9965 - Math.min(0.006, f / 200000);
  for (let i = n + 1; i < length; i++) {
    const a = d[i - n] * (1 - frac) + d[i - n - 1] * frac;
    const b = d[i - n - 1];
    d[i] = keep * (0.62 * a + 0.38 * b);
  }
  let peak = 0;
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < length; i++) d[i] *= (0.9 / peak) * Math.min(1, (length - i) / 2000);
  strings.set(midi, buffer);
  return buffer;
}

function pluck(midi, at, gain, { bus = out.music, wet = true, bend = 0 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = stringBuffer(midi);
  if (bend) { src.detune.setValueAtTime(-bend, at); src.detune.linearRampToValueAtTime(0, at + 0.12); }
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(bus);
  if (wet) g.connect(out.room);
  src.start(at);
}

/** 箫：正弦加少量泛音和气声，带颤音 */
function blow(midi, at, len, gain) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.09);
  g.gain.setValueAtTime(gain, at + Math.max(0.1, len - 0.12));
  g.gain.linearRampToValueAtTime(0, at + len + 0.08);
  g.connect(out.music);
  g.connect(out.room);
  const lfo = ctx.createOscillator();
  const depth = ctx.createGain();
  lfo.frequency.value = 5;
  depth.gain.setValueAtTime(0, at);
  depth.gain.linearRampToValueAtTime(14, at + Math.min(0.6, len));
  lfo.connect(depth);
  for (const [mult, level] of [[1, 1], [2, 0.22], [3, 0.07]]) {
    const o = ctx.createOscillator();
    const l = ctx.createGain();
    o.frequency.value = hz(midi) * mult;
    l.gain.value = level;
    depth.connect(o.detune);
    o.connect(l).connect(g);
    o.start(at);
    o.stop(at + len + 0.1);
  }
  lfo.start(at);
  lfo.stop(at + len + 0.1);
}

function thump(at, from, to, len, gain, bus = out.music) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + len);
  o.connect(g).connect(bus);
  o.start(at);
  o.stop(at + len + 0.02);
}

function clack(at, freq, gain, bus = out.sfx) {
  const length = Math.floor(ctx.sampleRate * 0.05);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 6;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const volume = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = 3;
  volume.gain.value = gain;
  source.connect(filter).connect(volume).connect(bus);
  source.start(at);
}

// ---------- 音乐 ----------

/** 选曲；null 为静音。会等到当前小节结束再换。 */
export function playMusic(id) {
  if (track === id) return;
  track = id;
  if (player) { stopMusic(); startMusic(); }
}

/** 牌局进入尾声时加一层鼓点 */
export const setTension = (on) => { tense = on; };

function stopMusic() {
  if (!player) return;
  clearInterval(player.timer);
  player = null;
}

function startMusic() {
  if (!ctx || player || !track || !volumes.music) return;
  const t = TRACKS[track];
  const parts = t.parts.map((p) => ({ ...parseMelody(p.melody), bass: parseBass(p.bass) }));
  player = { id: track, part: 0, round: 0, at: ctx.currentTime + 0.25, bar: 0 };
  const beat = 60 / t.bpm;
  const me = player;
  // 每次提前排好一小节
  const pump = () => {
    if (player !== me) return;
    if (ctx.currentTime > me.at + 1) me.at = ctx.currentTime + 0.1; // 切到后台再回来，不补播
    while (me.at < ctx.currentTime + 0.5) {
      const part = parts[me.part];
      const lead = t.lead[(me.round + me.part) % t.lead.length];
      scheduleBar(t, part, me.bar, me.at, beat, lead);
      me.at += beat * 4;
      me.bar++;
      if (me.bar * 4 >= part.beats) {
        me.bar = 0;
        me.part = (me.part + 1) % parts.length;
        if (!me.part) me.round++;
      }
    }
  };
  me.timer = setInterval(pump, 120);
  pump();
}

function scheduleBar(t, part, bar, at, beat, lead) {
  const from = bar * 4;
  const root = t.key + part.bass[bar];
  for (const n of part.notes) {
    if (n.at < from || n.at >= from + 4) continue;
    const when = at + (n.at - from) * beat + Math.random() * 0.012;
    const midi = t.key + n.semitone;
    if (lead === 'xiao') blow(midi, when, n.len * beat * 0.95, 0.11);
    else {
      const soft = 0.46 + (n.at % 1 === 0 ? 0.1 : 0);
      pluck(midi, when, soft, { bend: n.len >= 2 && Math.random() < 0.5 ? 180 : 0 });
      if (n.len >= 3 && Math.random() < 0.7) for (let i = 1; i < 5; i++) pluck(midi, when + beat * (1 + i * 0.24), 0.1 + i * 0.02); // 长音轮指
    }
  }
  // 低音和分解和弦垫底
  pluck(root - 24 + (root - 24 < 34 ? 12 : 0), at, 0.36);
  pluck(root - 5, at + beat * 2, 0.2);
  const chord = [0, 7, 12, 14];
  for (let i = 1; i < 8; i += lead === 'xiao' ? 1 : 2) if (Math.random() < 0.75) pluck(root - 12 + chord[i % 4], at + i * beat * 0.5, 0.09);
  if (t.beat || tense) {
    for (const b of [0, 2]) thump(at + b * beat, 130, 55, 0.22, tense ? 0.4 : t.beat * 0.13);
    for (const b of t.beat > 1 || tense ? [1, 1.5, 3, 3.5] : [3]) clack(at + b * beat, 1250, tense ? 0.5 : 0.22 * t.beat, out.music);
  }
}

// ---------- 音效 ----------

const SCALE = [0, 2, 4, 7, 9];
const note = (step, base = 72) => base + 12 * Math.floor(step / 5) + SCALE[step % 5];
const run = (steps, t, gap, gain) => steps.forEach((s, i) => pluck(note(s), t + i * gap, gain, { bus: out.sfx, wet: false }));

const SOUNDS = {
  tap: (t) => clack(t, 2600, 0.5),
  pick: (t) => clack(t, 2900, 0.9),
  discard: (t) => { clack(t, 2100, 1.5); thump(t, 190, 90, 0.07, 0.3, out.sfx); },
  deal: (t) => { for (let i = 0; i < 14; i++) clack(t + i * 0.045 + Math.random() * 0.02, 1700 + Math.random() * 900, 0.5); },
  call: (t) => { clack(t, 1500, 1.6); clack(t + 0.07, 1900, 1.4); thump(t, 160, 70, 0.16, 0.5, out.sfx); },
  deny: (t) => { thump(t, 170, 110, 0.12, 0.35, out.sfx); },
  star: (t, n) => run([5 + n * 2, 7 + n * 2], t, 0.07, 0.5),
  match: (t, combo) => { clack(t, 2300, 0.9); run([Math.min(14, combo), Math.min(16, combo + 2)], t + 0.03, 0.06, 0.45); },
  win: (t) => { [0, 0.08, 0.16].forEach((d) => clack(t + d, 1600, 1.4)); run([0, 2, 3, 5, 7, 8, 10], t + 0.1, 0.075, 0.42); thump(t + 0.1, 150, 48, 0.7, 0.5, out.sfx); },
  lose: (t) => run([5, 3, 1, 0], t, 0.17, 0.4),
};

export function play(name, arg = 0) {
  if (!ctx || ctx.state !== 'running' || !volumes.sfx) return;
  SOUNDS[name](ctx.currentTime + 0.005, arg);
}

/** 报牌。level 为 call（吃碰杠胡）或 tile（每张弃牌） */
export function speak(text, level = 'call') {
  if (voice === 'off' || (level === 'tile' && voice !== 'all') || !volumes.sfx || !window.speechSynthesis) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = level === 'tile' ? 1.5 : 1.15;
  u.volume = volumes.sfx;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
