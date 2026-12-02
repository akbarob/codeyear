import { fetchGitHub, fetchAzure, sampleSources } from './sources.js';
import { buildStats } from './stats.js';
import { playStory } from './story.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STORE = 'codeyear.form';

const screens = { setup: $('#setup'), loading: $('#loading'), story: $('#story') };
function show(name) {
  for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
  window.scrollTo(0, 0);
}

/* ───────────── Setup form ───────────── */

const form = $('#form');
const yearSel = form.elements.year;
const thisYear = new Date().getFullYear();
for (let y = thisYear; y >= thisYear - 4; y--) yearSel.add(new Option(y, y));

const SECRET = ['ghToken', 'azPat'];
const FIELDS = ['year', 'ghUser', 'ghToken', 'azOrg', 'azPat', 'azAuthors', 'azProjects'];

(function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    for (const f of FIELDS) if (saved[f] != null) form.elements[f].value = saved[f];
    form.elements.remember.checked = !!saved.remember;
  } catch { /* ignore a corrupt entry */ }
})();

function persist(values) {
  const keep = { remember: values.remember };
  for (const f of FIELDS) if (values.remember || !SECRET.includes(f)) keep[f] = values[f];
  localStorage.setItem(STORE, JSON.stringify(keep));
}

function setError(msg) {
  const el = $('#form-error');
  el.textContent = msg || '';
  el.hidden = !msg;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = Object.fromEntries(FIELDS.map((f) => [f, form.elements[f].value.trim()]));
  v.remember = form.elements.remember.checked;
  const year = Number(v.year);
  const wantGh = !!(v.ghUser || v.ghToken);
  const wantAz = !!(v.azOrg || v.azPat);
  if (!wantGh && !wantAz) return setError('Add a GitHub username or an Azure DevOps organization to get started.');
  if (wantAz && !(v.azOrg && v.azPat)) return setError('Azure DevOps needs both the organization and a personal access token.');
  setError('');
  persist(v);
  await run(year, [
    wantGh && ['GitHub', (log) => fetchGitHub({ username: v.ghUser, token: v.ghToken, year }, log)],
    wantAz && ['Azure DevOps', (log) => fetchAzure({ org: v.azOrg, pat: v.azPat, authors: v.azAuthors, projects: v.azProjects, year }, log)],
  ].filter(Boolean));
});

$('#demo').addEventListener('click', () => {
  const year = Number(yearSel.value);
  startStory(buildStats(sampleSources(year), year));
});

/* ───────────── Loading ───────────── */

// Tone can be picked while the data loads. The story reads the same saved choice,
// and it can still be changed on the sleeve screen and in the top bar.
const TONE_LINES = {
  hype: 'Kind words it is. We will make you sound great.',
  roast: 'Brave. We will be honest about your year.',
};
function syncTone(announce = false) {
  const tone = localStorage.getItem('codeyear.tone') || 'hype';
  document.querySelectorAll('#load-tone button').forEach((b) => b.classList.toggle('on', b.dataset.v === tone));
  $('#load-tone-msg').textContent = announce ? TONE_LINES[tone] : 'You can change it later, too.';
}
$('#load-tone').addEventListener('click', (e) => {
  if (!e.target.dataset.v) return;
  localStorage.setItem('codeyear.tone', e.target.dataset.v);
  syncTone(true);
});

async function run(year, jobs) {
  show('loading');
  const logEl = $('#log');
  const notes = $('#notes');
  logEl.innerHTML = '';
  notes.hidden = true;
  syncTone();
  const lines = {};
  const log = (name) => (msg) => {
    lines[name] ??= logEl.appendChild(document.createElement('li'));
    lines[name].textContent = msg;
  };

  // Each line flips to "done" or "failed" as soon as its own source finishes.
  const results = await Promise.allSettled(jobs.map(([name, job]) => job(log(name)).then(
    (value) => { log(name)(`${name}: done.`); return value; },
    (err) => { log(name)(`${name}: failed.`); throw err; },
  )));
  const sources = [];
  const problems = [];
  results.forEach((r, i) => {
    const name = jobs[i][0];
    if (r.status === 'fulfilled') {
      sources.push(r.value);
    } else {
      problems.push(`${name}: ${r.reason.message}`);
    }
  });

  if (!sources.length) {
    show('setup');
    return setError(problems.join(' '));
  }
  const stats = buildStats(sources, year);
  const all = [...problems, ...stats.warnings];
  if (stats.total === 0) all.unshift(`No contributions were found for ${year}.`);
  if (!all.length) return startStory(stats);

  $('#notes-list').innerHTML = all.map((w) => `<li>${esc(w)}</li>`).join('');
  $('#notes-go').hidden = stats.total === 0;
  $('#notes-go').onclick = () => startStory(stats);
  notes.hidden = false;
}

function startStory(stats) {
  show('story');
  playStory(stats, () => show('setup'));
}

$('#notes-back').addEventListener('click', () => show('setup'));

