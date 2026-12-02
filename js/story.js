// The recap, staged as a record: the year is pressed into a disc (one groove per day),
// the story plays as tracks on Side A and Side B, and the share card is the sleeve.
// Shared by the personal page and the company page.

import { MONTHS, WEEKDAYS } from './stats.js';
import { drawCard, THEMES } from './card.js';
import { createMusic } from './music.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('en-US');
const SRC = { github: 'GitHub', azure: 'Azure DevOps' };
const BAND_COLORS = ['#F0E7D6', '#E8472B', '#4B7BEC', '#E9B23C', '#3FA796'];
const TRACK_SECONDS = 7;
// The song offered in the soundtrack chooser. It plays through the official YouTube player
// from the artist's own "Official Audio" upload: the full song, for everyone, with no
// sign-in and no moving video. Nothing is copied into the app.
// Offered on desktop-width screens only: on a phone the required 200px player takes too
// much of the screen. The Codeyear original stays the default everywhere.
const ALL_PRESETS = [
  { id: 'ifyoulike', label: 'BNXN · If You Like', url: 'https://www.youtube.com/watch?v=2gPdFtjX0xU', via: 'official audio on YouTube' },
];
const DESKTOP = '(min-width: 861px)'; // matches the layout breakpoint in styles.css
const presets = () => (matchMedia(DESKTOP).matches ? ALL_PRESETS : []);
const DEFAULT_SOUNDTRACK = 'original';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const count = (n) => `<span data-count="${n}">${fmt(n)}</span>`;
const line = (i, html, cls = '') => `<div class="ln ${cls}" style="--i:${i}">${html}</div>`;
const fact = (value, label) => `<div class="fact"><b>${value}</b><span>${label}</span></div>`;
const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
const duration = (h) => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} hours` : `${(h / 24).toFixed(1)} days`);

/* ───────────── The record ───────────── */

const C = 300; // centre of the 600-unit disc
const R0 = 122; // where the data grooves start

function recordSVG(s) {
  const n = s.days.length;
  const grooves = s.days.map((d, i) => {
    const len = d.total ? 8 + Math.sqrt(d.total / s.max) * 142 : 3;
    const cls = [d.total ? (d.az > d.gh ? 'az' : 'gh') : 'z', `m${d.date.getMonth()}`, d.date.getMonth() === s.bestMonth && 'bm', d.inStreak && 'st', s.busiest?.key === d.key && 'bz'].filter(Boolean).join(' ');
    return `<line x1="${C}" y1="${C - R0}" x2="${C}" y2="${(C - R0 - len).toFixed(1)}" transform="rotate(${((i / n) * 360).toFixed(2)} ${C} ${C})" class="${cls}" style="--l:${len.toFixed(1)};--d:${Math.round((i / n) * 1400)}ms"/>`;
  }).join('');

  const monthMarks = MONTHS.map((m, i) => {
    const mid = s.days.findIndex((d) => d.date.getMonth() === i && d.date.getDate() === 15);
    return `<text x="${C}" y="17" transform="rotate(${((mid / n) * 360).toFixed(1)} ${C} ${C})" class="mm m${i}">${m.slice(0, 3).toUpperCase()}</text>`;
  }).join('');

  const rings = [140, 165, 190, 215, 240, 265, 288].map((r) => `<circle cx="${C}" cy="${C}" r="${r}" class="groove"/>`).join('');

  let start = R0;
  const sum = s.languages.reduce((a, l) => a + l.pct, 0) || 1;
  const bands = s.languages.map((l, i) => {
    const w = (l.pct / sum) * 150;
    const ring = `<circle cx="${C}" cy="${C}" r="${(start + w / 2).toFixed(1)}" fill="none" stroke="${BAND_COLORS[i]}" stroke-width="${Math.max(1, w - 3).toFixed(1)}" style="--i:${i}"/>`;
    start += w;
    return ring;
  }).join('');

  let clock = '';
  if (s.hours) {
    const hmax = Math.max(1, ...s.hours);
    clock = s.hours.map((v, h) => {
      const len = 4 + (v / hmax) * 144;
      return `<line x1="${C}" y1="${C - R0}" x2="${C}" y2="${(C - R0 - len).toFixed(1)}" transform="rotate(${h * 15 + 7.5} ${C} ${C})" class="${h === s.peakHour ? 'peak' : ''}" style="--l:${len.toFixed(1)};--d:${h * 30}ms"/>`;
    }).join('') + [0, 6, 12, 18].map((h) => `<text x="${C}" y="17" transform="rotate(${h * 15} ${C} ${C})" class="mm">${hourLabel(h).toUpperCase()}</text>`).join('');
  }

  return `
    <svg viewBox="0 0 600 600" class="disc" aria-hidden="true">
      <circle cx="${C}" cy="${C}" r="298" class="vinyl"/>
      <g class="spin">
        ${rings}
        <g class="days">${grooves}</g>
        <g class="months">${monthMarks}</g>
        <g class="bands">${bands}</g>
        <circle cx="${C}" cy="${C}" r="104" class="label"/>
        <circle cx="${C}" cy="${C}" r="96" class="label-ring"/>
        <text x="${C}" y="252" class="label-side" id="label-side">SIDE A</text>
        <text x="${C}" y="356" class="label-year">${s.year}</text>
        <text x="${C}" y="376" class="label-small">CODEYEAR · 33⅓ RPM</text>
        <circle cx="${C}" cy="${C}" r="7" class="hole"/>
      </g>
      <g class="clock">${clock}</g>
    </svg>
    <div class="sheen"></div>`;
}

const TONEARM = `
  <svg viewBox="0 0 600 600" class="tonearm" aria-hidden="true">
    <g class="arm">
      <line x1="590" y1="10" x2="492" y2="107"/>
      <rect x="470" y="100" width="34" height="16" rx="3" transform="rotate(-45 487 108)"/>
    </g>
    <circle cx="590" cy="10" r="20" class="pivot"/>
    <circle cx="590" cy="10" r="7" class="pivot-cap"/>
  </svg>`;

function sleeveHTML(s) {
  const first = esc(s.user.name.split(' ')[0]);
  const sides = s.user.handles.length > 1
    ? s.user.handles.map((h, i) => `<li><b>Side ${'AB'[i]}</b> ${SRC[h.source]} · ${esc(h.handle)}</li>`).join('')
    : `<li><b>Sides A &amp; B</b> ${SRC[s.user.handles[0].source]} · ${esc(s.user.handles[0].handle)}</li>`;
  return `
    <div class="sleeve" id="sleeve">
      <div class="art"><i></i><i></i></div>
      <p class="sleeve-top"><span>Codeyear Records</span><span>Stereo · ${s.year}</span></p>
      ${s.user.avatar ? `<img class="avatar" src="${esc(s.user.avatar)}" alt="">` : ''}
      <h1>${first}'s<br><em>${s.year}</em></h1>
      <p class="sleeve-sub">A year in code, pressed to vinyl.</p>
      <ul class="sides">${sides}</ul>
      <button class="needle" id="start">Drop the needle <span>▸</span></button>
    </div>`;
}

/* ───────────── Tracks ───────────── */

const CERT_ROAST = {
  'Demo Tape': 'Barely a rumour of a release.',
  Single: "One hit. We'll wait for the album.",
  EP: 'Not quite an album. Not quite nothing.',
  'Gold Record': 'Shiny. Your manager still wants more.',
  Platinum: 'Impressive. Also, go outside.',
  Diamond: 'This is a cry for help, written in commits.',
};

function eq(values, labels, best) {
  const max = Math.max(1, ...values);
  return `<div class="eq" style="--n:${values.length}">${values.map((v, i) => `
    <div class="${i === best ? 'best' : ''}"><i style="--h:${Math.max(4, (v / max) * 100)}%;--w:${(i * 137) % 900}ms"></i><em>${labels[i]}</em></div>`).join('')}</div>`;
}

// A coarse slider range, so the scale itself does not give the answer away.
const guessMax = (total) => [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000].find((m) => m >= total * 1.3) || Math.ceil(total * 1.5);

function verdict(total, guess, say) {
  const off = Math.abs(guess - total);
  const g = `You guessed <b>${fmt(guess)}</b>.`;
  if (off <= Math.max(5, total * 0.1)) return say(`${g} Off by just ${fmt(off)}: you know your own work.`, `${g} Off by ${fmt(off)}. Do you count them at night?`);
  if (guess < total) return say(`${g} You undersold yourself by <b>${fmt(off)}</b>.`, `${g} Off by <b>${fmt(off)}</b>. You don't even know how hard you work.`);
  return say(`${g} The real number is ${fmt(off)} lower, and still a record.`, `${g} Overshot by <b>${fmt(off)}</b>. Confidence is not a commit.`);
}

function buildTracks(s, tone, guess) {
  const say = (hype, roast) => (tone === 'roast' ? roast : hype);
  const both = s.has.github && s.has.azure;
  const out = [];

  // The pressing: guess first, then the total
  if (guess == null) {
    const max = guessMax(s.total);
    out.push({
      title: 'The Pressing',
      viz: 'ring',
      hold: true,
      html: `
        ${line(0, '<p class="eyebrow">Before the reveal</p>')}
        ${line(1, '<h2 class="big">How many contributions did you <em>make?</em></h2>')}
        ${line(2, `
          <div class="guess">
            <output id="guess-out">${fmt(Math.round(max / 2))}</output>
            <input id="guess" type="range" min="0" max="${max}" step="${Math.max(1, Math.round(max / 250))}" value="${Math.round(max / 2)}" aria-label="Your guess">
            <button class="btn primary" id="reveal">Reveal</button>
          </div>`)}
        ${line(3, `<p class="cap">${say('Trust your gut.', 'No pressure. It is only your entire year.')}</p>`)}`,
    });
  } else {
    const ghPct = s.total ? (s.ghTotal / s.total) * 100 : 0;
    out.push({
      title: 'The Pressing',
      viz: 'ring',
      html: `
        ${line(0, '<p class="eyebrow">This year you pressed</p>')}
        ${line(1, `<h2 class="huge">${count(s.total)}</h2><p class="unit">contributions</p>`)}
        ${line(2, `<p class="lede">${verdict(s.total, guess, say)}</p>`)}
        ${both ? line(3, `
          <div class="sides-split">
            <div><span><i class="gh"></i>Side A · GitHub</span><b>${fmt(s.ghTotal)}</b><u><i class="gh" style="width:${ghPct}%"></i></u></div>
            <div><span><i class="az"></i>Side B · Azure DevOps</span><b>${fmt(s.azTotal)}</b><u><i class="az" style="width:${100 - ghPct}%"></i></u></div>
          </div>`) : ''}
        ${line(4, `<p class="cap wide">${both
          ? (s.azShare >= 50
            ? say(`${s.azShare}% of it lives on Azure DevOps, the side a GitHub-only recap never plays.`, `${s.azShare}% of it is on Azure DevOps, where nobody on GitHub will ever see it. Tragic.`)
            : say(`${100 - s.azShare}% on GitHub, ${s.azShare}% on Azure DevOps. One record at last.`, `${100 - s.azShare}% on GitHub for the fans, ${s.azShare}% on Azure DevOps for the paycheque.`))
          : say(`All of it on ${s.has.azure ? SRC.azure : SRC.github}.`, `All of it on ${s.has.azure ? SRC.azure : SRC.github}. Loyal, or just stuck.`)}</p>`)}`,
    });
  }

  // 365 grooves: consistency
  const b = s.busiest;
  out.push({
    title: `${s.days.length} Grooves`,
    viz: 'streak',
    html: `
      ${line(0, '<p class="eyebrow">Every groove is one day</p>')}
      ${line(1, `<h2 class="big">${count(s.activeDays)} <em>days</em><br>on the record</h2>`)}
      ${line(2, `<div class="facts">
        ${fact(`${count(s.longestStreak)} days`, say('longest streak, lit up on the disc', 'longest streak. Then you remembered you have a life.'))}
        ${s.longestBreak ? fact(`${count(s.longestBreak)} days`, say('longest silence between takes', 'longest disappearance. We nearly filed a report.')) : ''}
        ${b ? fact(b.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), say(`loudest day, ${fmt(b.total)} contributions`, `${fmt(b.total)} contributions in one day. Deadline, was it?`)) : ''}
      </div>`)}`,
  });

  // Peak season: months and weekdays
  const day = WEEKDAYS[s.bestWeekday];
  out.push({
    title: 'Peak Season',
    viz: 'month',
    html: `
      ${line(0, '<p class="eyebrow">You peaked in</p>')}
      ${line(1, `<h2 class="big"><em>${MONTHS[s.bestMonth]}</em></h2><p class="cap">${fmt(s.months[s.bestMonth])} contributions that month</p>`)}
      ${line(2, eq(s.months, MONTHS.map((m) => m[0]), s.bestMonth))}
      ${line(3, `<p class="lede">${say(
        `<b>${day}s</b> were your loudest day${s.weekendShare ? `, and <b>${s.weekendShare}%</b> of the year happened on weekends` : ''}.`,
        s.weekendShare >= 15
          ? `<b>${day}s</b> took the hit, and <b>${s.weekendShare}%</b> of your year happened on weekends. Your weekends filed a complaint.`
          : `<b>${day}s</b> took the hit. Only <b>${s.weekendShare}%</b> on weekends: someone has boundaries.`)}</p>`)}
      ${line(4, eq(s.weekdays, WEEKDAYS.map((d) => d[0]), s.bestWeekday), 'short')}`,
  });

  // Small hours: time of day (needs commit timestamps)
  if (s.hours) {
    const all = s.hours.reduce((a, c) => a + c, 0) || 1;
    const pct = (from, to) => Math.round((s.hours.slice(from, to).reduce((a, c) => a + c, 0) / all) * 100);
    const at = `<b>${hourLabel(s.peakHour)}</b>`;
    const roast = { 'Night Owl': `Peak hour: ${at}. Sleep is apparently optional.`, 'Early Bird': `Peak hour: ${at}. Nobody asked you to be up that early.`, 'Nine-to-Fiver': `Peak hour: ${at}. Suspiciously well-adjusted.` }[s.persona];
    out.push({
      title: 'Small Hours',
      viz: 'clock',
      html: `
        ${line(0, '<p class="eyebrow">Around the clock you are a</p>')}
        ${line(1, `<h2 class="big"><em>${s.persona}</em></h2>`)}
        ${line(2, `<p class="lede">${say(`Your needle dropped most often around ${at}.`, roast)}</p>`)}
        ${line(3, `<div class="facts">
          ${fact(`${pct(5, 9)}%`, 'of commits before 9am')}
          ${fact(`${pct(9, 19)}%`, 'between 9am and 7pm')}
          ${fact(`${pct(19, 24) + pct(0, 5)}%`, 'after 7pm')}
        </div>`)}`,
    });
  }

  // Liner notes: languages
  if (s.languages.length) {
    const top = s.languages[0];
    out.push({
      title: 'Liner Notes',
      viz: 'bands',
      html: `
        ${line(0, '<p class="eyebrow">Written mostly in</p>')}
        ${line(1, `<h2 class="big"><em>${esc(top.name)}</em></h2>`)}
        ${line(2, `<ul class="credits">${s.languages.map((l, i) => `
          <li><i style="background:${BAND_COLORS[i]}"></i><span>${esc(l.name)}</span><b>${Math.round(l.pct)}%</b></li>`).join('')}</ul>`)}
        ${line(3, `<p class="cap">${say(
          'Each band on the disc is one language, as wide as its share.',
          top.pct >= 60 ? `${Math.round(top.pct)}% ${esc(top.name)}. It is not a personality, but you are trying.` : 'A bit of everything. Commitment issues, but make it technical.')}</p>`)}`,
    });
  }

  // Tracklist: repositories
  if (s.repos.length) {
    const n = `${fmt(s.repoCount)} ${s.repoCount === 1 ? 'repository' : 'repositories'}`;
    out.push({
      title: 'Tracklist',
      viz: 'ring',
      html: `
        ${line(0, `<p class="eyebrow">${say(`${n}, in order of play`, `${n}. One favourite, the rest left on read`)}</p>`)}
        ${line(1, `<ol class="tracklist">${s.repos.map((r, i) => `
          <li><span class="no">${String(i + 1).padStart(2, '0')}</span>
            <span class="name"><b>${esc(r.name.split('/').pop())}</b><small><i class="${r.source === 'azure' ? 'az' : 'gh'}"></i>${esc(r.name.split('/').slice(0, -1).join('/'))} · ${SRC[r.source]}</small></span>
            <span class="len">${fmt(r.count)}</span></li>`).join('')}</ol>`)}`,
    });
  }

  // Studio session: the breakdown, the words and the people, in one track
  const fc = s.firstCommit;
  const session = [
    s.commitsKnown && s.commits && fact(count(s.commits), 'commits'),
    s.prs && fact(count(s.prs), 'pull requests opened'),
    s.reviews && fact(count(s.reviews), 'pull requests reviewed'),
    s.topWord && fact(`“${esc(s.topWord.name)}”`, say(`your most-used commit word, ${fmt(s.topWord.count)} times`, `your most-used commit word, ${fmt(s.topWord.count)} times. Says a lot.`)),
    s.collaborator && fact(`feat. ${esc(s.collaborator.name.split(' ')[0])}`, say(`${esc(s.collaborator.name)}: ${fmt(s.collaborator.count)} reviews traded`, `${fmt(s.collaborator.count)} reviews traded with ${esc(s.collaborator.name)}. Get a room.`)),
    s.mergeHours != null && fact(duration(s.mergeHours), say('typical time from open to merge', 'from open to merge. Your reviewers took their time.')),
    s.files && fact(count(s.files), 'files touched'),
    s.stars && fact(count(s.stars), 'stars on your GitHub repos'),
  ].filter(Boolean).slice(0, 6);
  if (session.length || fc) {
    out.push({
      title: 'Studio Session',
      viz: 'ring',
      html: `
        ${fc ? line(0, `<p class="eyebrow">Your first words of the year</p>`) + line(1, `
          <blockquote>“${esc(fc.message)}”</blockquote>
          <p class="cap">${new Date(`${fc.date}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} · ${esc(fc.repo)}${say('', ' · and so it began')}</p>`)
          : line(0, '<p class="eyebrow">In the studio</p>')}
        ${line(2, `<div class="facts ${fc ? '' : 'large'}">${session.join('')}</div>`)}`,
    });
  }

  // Certified: the level
  out.push({
    title: 'Certified',
    viz: 'gold',
    html: `
      ${line(0, '<p class="eyebrow">This record is certified</p>')}
      ${line(1, `<h2 class="big gold"><em>${esc(s.level.name)}</em></h2>`)}
      ${line(2, `<p class="lede">${esc(say(s.level.line, CERT_ROAST[s.level.name] || s.level.line))}</p>`)}
      ${line(3, '<p class="cap">Your sleeve is next.</p>')}`,
  });

  out.push({ title: 'The Sleeve', finale: true });

  const half = Math.ceil((out.length - 1) / 2);
  out.forEach((t, i) => {
    t.side = i < half ? 'A' : 'B';
    t.code = t.finale ? '♪' : `${t.side}${i < half ? i + 1 : i - half + 1}`;
  });
  return out;
}

/* ───────────── Preset song (official YouTube player) ───────────── */

/** Turn a YouTube link into an embeddable player, or null. */
export function parseSong(input) {
  let url;
  try { url = new URL(input.trim()); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const idOk = (id) => /^[\w-]{6,40}$/.test(id || '');
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id = host === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
    const list = url.searchParams.get('list');
    if (!idOk(id) && !idOk(list)) return null;
    const q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0', enablejsapi: '1' });
    if (idOk(id) && idOk(list)) q.set('list', list);
    const path = idOk(id) ? id : `videoseries?list=${list}&`;
    return { kind: 'youtube', src: idOk(id) ? `https://www.youtube-nocookie.com/embed/${id}?${q}` : `https://www.youtube-nocookie.com/embed/${path}${q}` };
  }
  return null;
}

/* ───────────── Player ───────────── */

let story = null;
const prefs = {
  get: (k, d) => localStorage.getItem(`codeyear.${k}`) ?? d,
  set: (k, v) => localStorage.setItem(`codeyear.${k}`, v),
};

/** Play the story for a stats object. The caller shows #story; onExit runs when the viewer leaves. */
export function playStory(stats, onExit = () => {}) {
  const tone = prefs.get('tone', 'hype');
  const tracks = buildTracks(stats, tone, null);
  const root = $('#story');
  root.innerHTML = `
    <div class="deck" data-side="A" data-viz="ring">
      <header class="deck-top">
        <span class="brand">Codeyear · ${stats.year}</span>
        <span class="now" id="now"></span>
        <span class="ctrls">
          <button id="tone-btn"></button>
          <button id="sound" aria-pressed="true">Sound on</button>
          <button id="pause">Pause</button>
          <button id="exit">Close</button>
        </span>
      </header>
      <div class="deck-main">
        <div class="turntable">
          <div class="record" id="record">${recordSVG(stats)}</div>
          ${TONEARM}
          ${sleeveHTML(stats)}
        </div>
        <section class="notes" id="liner" aria-live="polite">
          ${line(0, '<p class="eyebrow">Before you play</p>')}
          ${line(1, '<h2 class="big">Your year,<br><em>pressed to vinyl.</em></h2>')}
          ${line(2, `
            <div class="opts">
              <div class="opt"><span>Tone</span><div class="seg" id="tone"><button data-v="hype">Hype me</button><button data-v="roast">Roast me</button></div></div>
              <div class="opt"${presets().length ? '' : ' hidden'}><span>Soundtrack</span><div class="seg wrap" id="music-src">${presets().map((p) => `<button data-v="${p.id}">${esc(p.label)}</button>`).join('')}<button data-v="original">Codeyear original</button></div></div>
            </div>`)}
          ${line(3, '<p class="cap">Drop the needle, or press Enter.</p>')}
        </section>
        <section class="finale" id="finale" hidden>
          <canvas id="card" aria-label="Your record sleeve"></canvas>
          <div class="finale-side">
            <p class="eyebrow">The sleeve</p>
            <h2 class="big">Take it <em>home.</em></h2>
            <div class="themes">${THEMES.map((t, i) => `<button class="dot-btn" data-theme="${i}" style="background:${t.bg}" aria-label="${t.id} sleeve"></button>`).join('')}</div>
            <div class="actions"><button class="btn primary" id="share">Share</button><button class="btn" id="save">Save image</button></div>
            <div class="links"><button id="replay">↺ Play again</button><button id="restart">Close</button></div>
          </div>
        </section>
      </div>
      <nav class="tracks" id="tracks"></nav>
      <div class="dock" id="dock" hidden></div>
    </div>`;

  story = {
    stats, tracks, tone, onExit,
    index: -1, theme: 0, guess: null, paused: false, elapsed: 0, last: 0, raf: 0,
    music: createMusic(stats.months),
    muted: prefs.get('muted', '0') === '1',
    source: ['original', ...presets().map((p) => p.id)].includes(prefs.get('soundtrack2')) ? prefs.get('soundtrack2') : DEFAULT_SOUNDTRACK,
    song: null,
  };
  story.music.setMuted(story.muted);
  story.music.onBeat(() => {
    if (!reduced()) $('.disc')?.animate([{ transform: 'scale(1.014)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' });
  });
  renderTrackBar();
  syncButtons();

  $('#start').addEventListener('click', begin);
  $('#sound').addEventListener('click', toggleSound);
  $('#pause').addEventListener('click', togglePause);
  $('#tone-btn').addEventListener('click', () => setTone(story.tone === 'roast' ? 'hype' : 'roast'));
  $('#tone').addEventListener('click', (e) => e.target.dataset.v && setTone(e.target.dataset.v));
  $('#music-src').addEventListener('click', (e) => {
    if (!e.target.dataset.v) return;
    story.source = e.target.dataset.v;
    syncButtons();
  });
  $('#exit').addEventListener('click', exit);
  $('#restart').addEventListener('click', exit);
  $('#replay').addEventListener('click', () => go(0));
  $('#tracks').addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (b && story.index >= 0) go(Number(b.dataset.i));
  });
  $('#liner').addEventListener('click', (e) => {
    if (story.index < 0 || e.target.closest('input, button, .guess, .opts')) return;
    if (!story.tracks[story.index].hold) go(story.index + 1);
  });
  $('#liner').addEventListener('input', (e) => {
    if (e.target.id === 'guess') $('#guess-out').textContent = fmt(e.target.value);
  });
  $('#record').addEventListener('click', () => story.index >= 0 && !story.tracks[story.index].hold && go(story.index + 1));
  mountCard();
}

function renderTrackBar() {
  $('#tracks').innerHTML = story.tracks.map((t, i) => `<button data-i="${i}" title="${esc(t.title)}"><b>${t.code}</b><span>${esc(t.title)}</span></button>`).join('');
}

function begin() {
  if (!story || story.index >= 0) return;
  const preset = presets().find((p) => p.id === story.source);
  const song = preset && parseSong(preset.url);
  if (song) {
    story.song = song;
    const dock = $('#dock');
    dock.className = `dock ${song.kind}`;
    dock.innerHTML = `<iframe src="${esc(song.src)}" title="Soundtrack" allow="autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture" loading="eager"></iframe><p>${esc(preset.label)} · ${preset.via}</p>`;
    dock.hidden = false;
  } else {
    story.music.start();
    story.music.sfx('drop');
  }
  prefs.set('soundtrack2', story.source);
  $('.deck').classList.add('playing');
  syncButtons();
  go(0);
  story.last = performance.now();
  story.raf = requestAnimationFrame(loop);
}

function loop(now) {
  if (!story) return;
  const dt = now - story.last;
  story.last = now;
  const track = story.tracks[story.index];
  if (!story.paused && !track.finale && !track.hold && !document.hidden && !reduced()) {
    story.elapsed += dt;
    const p = Math.min(1, story.elapsed / (TRACK_SECONDS * 1000));
    $(`#tracks [data-i="${story.index}"]`)?.style.setProperty('--p', p);
    if (p >= 1) go(story.index + 1);
  }
  story.raf = requestAnimationFrame(loop);
}

function animateCounts(root) {
  if (reduced()) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count);
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / 1100);
      el.textContent = fmt(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function go(i) {
  if (!story || i < 0 || i >= story.tracks.length) return;
  const deck = $('.deck');
  const prev = story.tracks[story.index];
  const track = story.tracks[i];
  const moved = story.index !== i;
  story.index = i;
  story.elapsed = 0;

  // Flip the record when the side changes.
  if (prev && prev.side !== track.side && !track.finale && !prev.finale) {
    const rec = $('#record');
    rec.classList.remove('flip');
    void rec.offsetWidth;
    rec.classList.add('flip');
    story.music.sfx('flip');
  }
  if (moved && track.viz === 'gold') story.music.sfx('cert');
  deck.dataset.side = track.side;
  deck.dataset.viz = track.viz || 'ring';
  deck.classList.toggle('is-finale', !!track.finale);
  $('#label-side').textContent = `SIDE ${track.side}`;
  $('#now').textContent = track.finale ? track.title : `${track.code} — ${track.title}`;
  $('#finale').hidden = !track.finale;

  const notes = $('#liner');
  notes.innerHTML = track.finale ? '' : track.html;
  animateCounts(notes);
  $('#reveal')?.addEventListener('click', () => {
    story.guess = Number($('#guess').value);
    rebuild();
  });

  [...$('#tracks').children].forEach((b, n) => {
    b.classList.toggle('on', n === i);
    b.classList.toggle('done', n < i);
    b.style.setProperty('--p', n < i ? 1 : 0);
  });
  story.music.setProgress(i / (story.tracks.length - 1));
  if (track.finale) paintCard();
}

/** Rebuild the tracks (after a guess or a change of tone) and redraw the current one. */
function rebuild() {
  story.tracks = buildTracks(story.stats, story.tone, story.guess);
  if (story.index >= 0) go(story.index);
}

/* ───────────── Controls ───────────── */

function setTone(tone) {
  story.tone = tone;
  prefs.set('tone', tone);
  syncButtons();
  rebuild();
}

function syncButtons() {
  const sound = $('#sound');
  sound.textContent = story.muted ? 'Sound off' : 'Sound on';
  sound.setAttribute('aria-pressed', String(!story.muted));
  $('#pause').textContent = story.paused ? 'Play' : 'Pause';
  $('#tone-btn').textContent = story.tone === 'roast' ? 'Tone: roast' : 'Tone: hype';
  $('.deck').classList.toggle('paused', story.paused);
  document.querySelectorAll('#tone button').forEach((b) => b.classList.toggle('on', b.dataset.v === story.tone));
  document.querySelectorAll('#music-src button').forEach((b) => b.classList.toggle('on', b.dataset.v === story.source));
}

// YouTube's embedded player accepts these commands without loading any extra script.
function youtube(func) {
  if (story.song?.kind !== 'youtube') return;
  $('#dock iframe')?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args: [] }), 'https://www.youtube-nocookie.com');
}

function toggleSound() {
  story.muted = !story.muted;
  prefs.set('muted', story.muted ? '1' : '0');
  story.music.setMuted(story.muted);
  youtube(story.muted ? 'mute' : 'unMute');
  syncButtons();
}

function togglePause() {
  if (story.index < 0) return;
  story.paused = !story.paused;
  if (story.paused) story.music.pause(); else story.music.resume();
  youtube(story.paused ? 'pauseVideo' : 'playVideo');
  syncButtons();
}

function exit() {
  if (!story) return;
  cancelAnimationFrame(story.raf);
  story.music.stop();
  const done = story.onExit;
  story = null;
  $('#story').innerHTML = '';
  done();
}

document.addEventListener('keydown', (e) => {
  if (!story || $('#story').hidden || e.target.closest('input, textarea, select')) return;
  if (story.index < 0) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); begin(); }
    else if (e.key === 'Escape') exit();
    return;
  }
  const hold = story.tracks[story.index].hold;
  if (e.key === 'ArrowRight') { if (!hold) go(story.index + 1); }
  else if (e.key === 'ArrowLeft') go(story.index - 1);
  else if (e.key === 'Enter' && hold) $('#reveal')?.click();
  else if (e.key === ' ') { e.preventDefault(); togglePause(); }
  else if (e.key.toLowerCase() === 'm') toggleSound();
  else if (e.key === 'Escape') exit();
});

/* ───────────── The sleeve (share card) ───────────── */

function paintCard() {
  drawCard($('#card'), story.stats, THEMES[story.theme]);
  document.querySelectorAll('.dot-btn').forEach((b, n) => b.classList.toggle('on', n === story.theme));
}

function mountCard() {
  const canvas = $('#card');
  // Repaint once the web fonts are certainly in, so the PNG matches the page.
  Promise.all([document.fonts.load('900 80px Fraunces'), document.fonts.load('italic 900 80px Fraunces'), document.fonts.load('500 20px "DM Mono"')])
    .then(() => story && paintCard());
  document.querySelectorAll('.dot-btn').forEach((b) => b.addEventListener('click', () => { story.theme = Number(b.dataset.theme); paintCard(); }));

  const blob = () => new Promise((res) => canvas.toBlob(res, 'image/png'));
  const name = `codeyear-${story.stats.year}.png`;
  const download = async () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await blob());
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#save').addEventListener('click', download);
  $('#share').addEventListener('click', async () => {
    const file = new File([await blob()], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: `My ${story.stats.year} in code` }); } catch { /* cancelled */ }
    } else {
      download();
    }
  });
}
