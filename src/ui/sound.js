// 用噪声合成的落牌声，不需要音频文件。
let ctx = null;
let enabled = true;

export const setSound = (on) => { enabled = on; };

/** 浏览器要求先有点击才能出声 */
export function unlockSound() {
  try {
    ctx ??= new (window.AudioContext ?? window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}

function clack(at, freq, gain) {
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
  source.connect(filter).connect(volume).connect(ctx.destination);
  source.start(at);
}

export function playSound(kind) {
  if (!enabled || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  if (kind === 'discard') clack(t, 2100, 1.4);
  else if (kind === 'call') { clack(t, 1500, 1.6); clack(t + 0.07, 1900, 1.4); }
  else if (kind === 'win') [0, 0.08, 0.16, 0.24, 0.34].forEach((d, i) => clack(t + d, 1400 + i * 260, 1.6));
}
