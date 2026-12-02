// Company page: team totals, award categories, and a personal recap for anyone in the data file.
// Reads data/company.json (written by scan/scan.mjs), or the sample file if no scan has run yet.

import { buildStats, daysOfYear } from './stats.js';
import { playStory } from './story.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n).toLocaleString('en-US');

const CATS = [
  { id: 'commits', title: 'Most commits', unit: 'commits', blurb: 'Raw commit count on default branches. A fun fact, not a score.', val: (p) => p.commits },
  { id: 'repos', title: 'Most repos', unit: 'repos', blurb: 'How many different repositories each person committed to.', val: (p) => p.repoCount },
  { id: 'merged', title: 'Most PRs merged', unit: 'merged', blurb: 'Pull requests opened this year that were completed.', val: (p) => p.merged },
  { id: 'reviews', title: 'Top reviewer', unit: 'reviews', blurb: "Other people's pull requests each person voted on.", val: (p) => p.reviews },
  { id: 'streak', title: 'Longest streak', unit: 'days', blurb: 'Most days in a row with at least one commit or pull request.', val: (p) => p.streak },
  { id: 'active', title: 'Most active days', unit: 'days', blurb: 'Days of the year with any activity at all.', val: (p) => p.activeDays },
  { id: 'polyglot', title: 'Polyglot', unit: 'languages', blurb: 'Languages making up at least 5% of the repositories each person worked in.', val: (p) => p.langCount },
  { id: 'early', title: 'Early bird', unit: 'before 8am', blurb: 'Commits made before 8 in the morning.', val: (p) => p.early },
  { id: 'late', title: 'Night owl', unit: 'after 8pm', blurb: 'Commits made after 8 in the evening.', val: (p) => p.late },
];

async function load() {
  for (const url of ['data/company.json', 'data/company-sample.json']) {
    const res = await fetch(url, { cache: 'no-store' }).catch(() => null);
    if (res?.ok) return res.json();
  }
  throw new Error('No company data file found. Run scan/scan.mjs (or scan/sample.mjs for a demo).');
}

function enrich(p, year) {
  let run = 0;
  let streak = 0;
  let activeDays = 0;
  for (const { key } of daysOfYear(year)) {
    if (p.days[key]) { run += 1; activeDays += 1; streak = Math.max(streak, run); } else run = 0;
  }
  const langTotal = Object.values(p.languages || {}).reduce((a, b) => a + b, 0) || 1;
  return {
    ...p,
    streak,
    activeDays,
    repoCount: p.repos.length,
    langCount: Object.values(p.languages || {}).filter((v) => v / langTotal >= 0.05).length,
  };
}

let data;
let people;
let state = { cat: 'commits', n: 20 };

function renderTotals() {
  const t = data.totals;
  const items = [[t.commits, 'commits'], [t.merged, 'pull requests merged'], [t.reviews, 'reviews given'], [t.repos, 'active repos'], [t.contributors, 'contributors']];
  $('#totals').innerHTML = items.map(([n, label]) => `<div><b>${fmt(n)}</b><span>${label}</span></div>`).join('');
}

function renderTeams() {
  const teams = {};
  for (const p of people) {
    if (!p.team) continue;
    teams[p.team] ??= { commits: 0, merged: 0, people: 0 };
    teams[p.team].commits += p.commits;
    teams[p.team].merged += p.merged;
    teams[p.team].people += 1;
  }
  const rows = Object.entries(teams).sort((a, b) => b[1].commits - a[1].commits);
  const el = $('#teams');
  if (!rows.length) {
    el.closest('section').hidden = true;
    return;
  }
  const max = rows[0][1].commits || 1;
  el.innerHTML = rows.map(([name, t]) => `
    <div class="team">
      <span class="team-name">${esc(name)}</span>
      <span class="team-bar"><i style="width:${(t.commits / max) * 100}%"></i></span>
      <span class="team-n"><b>${fmt(t.commits)}</b> commits · ${fmt(t.merged)} merged · ${t.people} people</span>
    </div>`).join('');
}

function renderAwards() {
  const cat = CATS.find((c) => c.id === state.cat);
  $('#cats').innerHTML = CATS.map((c) => `<button role="tab" data-cat="${c.id}" class="${c.id === cat.id ? 'on' : ''}" aria-selected="${c.id === cat.id}">${c.title}</button>`).join('');
  $('#cat-blurb').textContent = cat.blurb;
  const ranked = people.map((p) => ({ p, v: cat.val(p) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, state.n);
  const max = ranked[0]?.v || 1;
  $('#ranks').innerHTML = ranked.map(({ p, v }, i) => `
    <li class="${i < 3 ? 'podium' : ''}">
      <span class="pos">${i + 1}</span>
      <span class="who"><b>${esc(p.name)}</b>${p.team ? `<small>${esc(p.team)}</small>` : ''}</span>
      <span class="rank-bar"><i style="width:${(v / max) * 100}%"></i></span>
      <span class="val"><b>${fmt(v)}</b> ${cat.unit}</span>
    </li>`).join('') || '<li class="empty">Nothing to show in this category yet.</li>';
  document.querySelectorAll('.topn button').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === state.n));
}

function renderResults(query) {
  const q = query.trim().toLowerCase();
  const el = $('#results');
  if (q.length < 2) { el.innerHTML = ''; return; }
  const hits = people.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  el.innerHTML = hits.map((p) => `<button data-id="${esc(p.id)}"><b>${esc(p.name)}</b>${p.team ? `<small>${esc(p.team)}</small>` : ''}<span>Play recap →</span></button>`).join('')
    || '<p class="blurb">No one by that name in this year\'s data.</p>';
}

function play(id) {
  const p = people.find((x) => x.id === id);
  if (!p) return;
  const stats = buildStats([{
    source: 'azure',
    user: { name: p.name, handle: p.team || data.org, avatar: null },
    days: p.days,
    commits: p.commits,
    prs: p.prs,
    reviews: p.reviews,
    stars: null,
    repos: p.repos,
    languages: p.languages || {},
    warnings: [],
  }], data.year);
  $('#company').hidden = true;
  $('#story').hidden = false;
  window.scrollTo(0, 0);
  playStory(stats, () => { $('#story').hidden = true; $('#company').hidden = false; });
}

$('#cats').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]');
  if (b) { state.cat = b.dataset.cat; renderAwards(); }
});
document.querySelector('.topn').addEventListener('click', (e) => {
  const b = e.target.closest('[data-n]');
  if (b) { state.n = Number(b.dataset.n); renderAwards(); }
});
$('#search').addEventListener('input', (e) => renderResults(e.target.value));
$('#results').addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]');
  if (b) play(b.dataset.id);
});

try {
  data = await load();
  people = data.people.map((p) => enrich(p, data.year));
  $('#org').textContent = data.org;
  $('#year').textContent = data.year;
  $('#sample-banner').hidden = !data.sample;
  renderTotals();
  renderTeams();
  renderAwards();
} catch (e) {
  $('#company').innerHTML = `<p class="error">${esc(e.message)}</p>`;
}
