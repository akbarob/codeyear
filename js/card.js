// The shareable card: a record sleeve, drawn onto a canvas so it can be saved as a PNG.
// The disc is the year itself, one groove per day.

import { MONTHS } from './stats.js';

export const THEMES = [
  { id: 'night', bg: '#15100D', fg: '#F0E7D6', mute: '#9A8F80', label: '#E9B23C', onLabel: '#15100D' },
  { id: 'cream', bg: '#F0E7D6', fg: '#1B1512', mute: '#7A6F60', label: '#E8472B', onLabel: '#1B1512' },
  { id: 'vermilion', bg: '#E8472B', fg: '#1B1512', mute: '#5C1A0E', label: '#F0E7D6', onLabel: '#1B1512' },
  { id: 'cobalt', bg: '#2F55D4', fg: '#F0E7D6', mute: '#BFCBF5', label: '#E9B23C', onLabel: '#15100D' },
  { id: 'mustard', bg: '#E9B23C', fg: '#1B1512', mute: '#6B4E12', label: '#1F6F6B', onLabel: '#F0E7D6' },
];

const W = 1080;
const H = 1350;
const P = 72;
const DISC = '#0B0807';
const GH = '#E8472B';
const AZ = '#4B7BEC';
const DISPLAY = 'Fraunces, Georgia, serif';
const MONO = '"DM Mono", ui-monospace, monospace';

const fmt = (n) => Number(n).toLocaleString('en-US');

function fit(ctx, text, maxWidth, style, size, family) {
  let s = size;
  do {
    ctx.font = `${style} ${s}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    s -= 2;
  } while (s > 14);
  return s;
}

function mono(ctx, text, x, y, color, size = 20, align = 'left') {
  ctx.font = `500 ${size}px ${MONO}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.letterSpacing = '2.5px';
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.letterSpacing = '0px';
  ctx.textAlign = 'left';
}

export function drawCard(canvas, s, t) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = t.bg;
  ctx.fillRect(0, 0, W, H);

  // Header
  mono(ctx, `Codeyear Records · ${s.year}`, P, 104, t.mute);
  mono(ctx, [s.has.github && 'GitHub', s.has.azure && 'Azure DevOps'].filter(Boolean).join(' + '), W - P, 104, t.mute, 20, 'right');
  ctx.fillStyle = t.fg;
  fit(ctx, s.user.name, W - P * 2, 'italic 900', 92, DISPLAY);
  ctx.fillText(s.user.name, P - 4, 208);

  // The disc
  const cx = W / 2;
  const cy = 640;
  const R = 372;
  ctx.fillStyle = DISC;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1.5;
  for (const r of [180, 215, 250, 285, 320, 355]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // One groove per day, starting at twelve o'clock
  const r0 = 152;
  const n = s.days.length;
  ctx.lineCap = 'round';
  s.days.forEach((d, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const len = d.total ? 10 + Math.sqrt(d.total / s.max) * 190 : 4;
    ctx.strokeStyle = d.total ? (d.az > d.gh ? AZ : GH) : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = d.total ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
    ctx.stroke();
  });

  // Centre label carries the total
  ctx.fillStyle = t.label;
  ctx.beginPath();
  ctx.arc(cx, cy, 132, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = t.onLabel;
  ctx.textAlign = 'center';
  const total = fmt(s.total);
  fit(ctx, total, 220, '900', 84, DISPLAY);
  ctx.fillText(total, cx, cy + 22);
  ctx.textAlign = 'left';
  mono(ctx, 'contributions', cx, cy + 58, t.onLabel, 15, 'center');
  mono(ctx, 'Sides A & B', cx, cy - 64, t.onLabel, 15, 'center');

  // Four facts under the disc
  const facts = [
    [`${s.longestStreak}`, 'day streak'],
    [`${s.activeDays}`, 'active days'],
    [MONTHS[s.bestMonth].slice(0, 3), 'peak month'],
    [s.languages[0]?.name || s.persona || '—', s.languages[0] ? 'top language' : 'style'],
  ];
  const colW = (W - P * 2) / 4;
  facts.forEach(([value, label], i) => {
    const x = P + i * colW;
    ctx.fillStyle = t.fg;
    fit(ctx, value, colW - 24, '900', 60, DISPLAY);
    ctx.fillText(value, x, 1122);
    mono(ctx, label, x, 1158, t.mute, 17);
  });

  // Side split
  ctx.strokeStyle = t.mute;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(P, 1196);
  ctx.lineTo(W - P, 1196);
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (s.has.github && s.has.azure) {
    mono(ctx, `Side A · GitHub ${fmt(s.ghTotal)}`, P, 1238, t.fg, 19);
    mono(ctx, `Side B · Azure DevOps ${fmt(s.azTotal)}`, W - P, 1238, t.fg, 19, 'right');
  } else {
    mono(ctx, `All on ${s.has.azure ? 'Azure DevOps' : 'GitHub'}`, P, 1238, t.fg, 19);
  }

  // Footer: certification
  ctx.fillStyle = t.fg;
  ctx.font = `italic 900 46px ${DISPLAY}`;
  ctx.fillText(`Certified ${s.level.name}`, P - 2, 1302);
  mono(ctx, 'codeyear', W - P, 1300, t.mute, 18, 'right');
}
