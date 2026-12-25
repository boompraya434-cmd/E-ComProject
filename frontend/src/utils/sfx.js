/**
 * frontend/src/utils/sfx.js
 * ระบบสังเคราะห์เสียงประกอบ (Web Audio API) แบบ Minimalist สำหรับ VOID® Streetwear
 * ใช้สร้างเสียง hover, click, สลับธีม Light/Dark, เพิ่มสินค้าลงถุง, เปิด/ปิดลิ้นชัก และเสียงแจ้งเตือน
 * โดยจำค่าเปิด/ปิดเสียงไว้ใน localStorage (void_streetwear_sfx_v1)
 */
// Minimalist tactile Web Audio API SFX synthesizer for VOID® Streetwear
const SFX_STORAGE_KEY = 'void_streetwear_sfx_v1';

let audioCtx = null;
let sfxEnabled = true;

try {
  const saved = localStorage.getItem(SFX_STORAGE_KEY);
  if (saved === 'off') sfxEnabled = false;
} catch {
  // ignore storage errors
}

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
};

export const isSfxEnabled = () => sfxEnabled;

export const setSfxEnabled = (enabled) => {
  sfxEnabled = Boolean(enabled);
  try {
    localStorage.setItem(SFX_STORAGE_KEY, sfxEnabled ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
  if (sfxEnabled) {
    playThemeToggle(true);
  }
};

// Ultra-subtle mechanical micro-tick on hover
export const playHoverTick = () => {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1400, now);
  osc.frequency.exponentialRampToValueAtTime(520, now + 0.022);

  gain.gain.setValueAtTime(0.022, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.028);
};

// Crisp tactile camera-shutter / switch click
export const playClick = () => {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(680, now);
  osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);

  gain.gain.setValueAtTime(0.06, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.055);
};

// Mechanical toggle snap (theme / SFX switch)
export const playThemeToggle = (isDarkOrOn) => {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  const startFreq = isDarkOrOn ? 420 : 620;
  const endFreq = isDarkOrOn ? 720 : 380;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.06);

  gain.gain.setValueAtTime(0.055, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.075);
};

// Two-note luxury chime when adding item to bag
export const playAddToBag = () => {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [523.25, 783.99]; // C5 -> G5

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.055;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(0.065, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.2);
  });
};

// Smooth low-pass air whoosh for drawers and modals
export const playDrawerWhoosh = (opening = true) => {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const bufferSize = Math.floor(ctx.sampleRate * 0.14);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.6;
  filter.frequency.setValueAtTime(opening ? 320 : 850, now);
  filter.frequency.exponentialRampToValueAtTime(opening ? 980 : 280, now + 0.13);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.045, now + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start(now);
};

// Subtle error / alert tone
export const playErrorTone = () => {
  if (!sfxEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(190, now);
  osc.frequency.exponentialRampToValueAtTime(135, now + 0.12);

  gain.gain.setValueAtTime(0.04, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.15);
};
