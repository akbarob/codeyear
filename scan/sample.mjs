#!/usr/bin/env node
// Writes data/company-sample.json: an invented company in the same shape scan.mjs produces,
// so the awards page can be demonstrated before any real scan is approved.
//
//   node scan/sample.mjs [--year 2026]

import { writeFile, mkdir } from 'node:fs/promises';

const year = Number(process.argv[process.argv.indexOf('--year') + 1]) || new Date().getFullYear();
let seed = 4242 + year;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const FIRST = ['Amara', 'Ben', 'Chidi', 'Dana', 'Elif', 'Farah', 'Goran', 'Hana', 'Idris', 'Jules', 'Kemi', 'Lars', 'Mina', 'Nadia', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sven', 'Tariq', 'Uma', 'Viktor', 'Wen', 'Ximena', 'Yusuf', 'Zoe'];
const LAST = ['Adeyemi', 'Brandt', 'Costa', 'Dlamini', 'Eriksen', 'Fofanah', 'Garcia', 'Haddad', 'Ivanov', 'Jensen', 'Kowalski', 'Lindqvist', 'Mensah', 'Nakamura', 'Okafor', 'Petrov', 'Rahman', 'Silva', 'Tanaka', 'Usman'];
const TEAMS = {
  Payments: { repos: ['checkout-web', 'ledger-api', 'fraud-rules', 'payouts'], langs: { TypeScript: 50, 'C#': 35, SQL: 15 } },
  Platform: { repos: ['design-system', 'pipelines', 'auth-service', 'infra'], langs: { TypeScript: 30, Go: 30, Bicep: 25, Shell: 15 } },
  Mobile: { repos: ['ios-app', 'android-app', 'mobile-api'], langs: { Swift: 40, Kotlin: 40, TypeScript: 20 } },
  Data: { repos: ['warehouse', 'reports', 'ml-scoring'], langs: { Python: 60, SQL: 30, Scala: 10 } },
  Growth: { repos: ['marketing-site', 'experiments', 'onboarding'], langs: { TypeScript: 65, CSS: 20, Python: 15 } },
};
const teamNames = Object.keys(TEAMS);
const pad = (n) => String(n).padStart(2, '0');
const today = new Date();

const people = [];
const used = new Set();
while (people.length < 64) {
  const name = `${pick(FIRST)} ${pick(LAST)}`;
  if (used.has(name)) continue;
  used.add(name);
  const team = pick(teamNames);
  const pace = 0.25 + rnd() * rnd() * 3.2; // most people moderate, a few very active
  const reviewer = rnd(); // some people review far more than they commit
  const owl = rnd();
  const days = {};
  let commits = 0;
  let weekend = 0;
  let early = 0;
  let late = 0;
  for (let d = new Date(year, 0, 1); d.getFullYear() === year && d <= today; d.setDate(d.getDate() + 1)) {
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
    if (rnd() > (isWeekend ? 0.04 + owl * 0.08 : 0.38 + pace * 0.14)) continue;
    const n = 1 + Math.floor(rnd() * rnd() * 7 * pace);
    days[`${year}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`] = n;
    commits += n;
    if (isWeekend) weekend += n;
    if (rnd() < 0.1 * (1 - owl)) early += n;
    if (rnd() < 0.22 * owl) late += n;
  }
  // Mostly the home team's repos, sometimes a visit elsewhere.
  const repoWeights = {};
  for (const r of TEAMS[team].repos) if (rnd() < 0.8) repoWeights[`${team}/${r}`] = rnd() + 0.1;
  const visits = Math.floor(rnd() * rnd() * 7);
  for (let i = 0; i < visits; i++) {
    const other = pick(teamNames);
    repoWeights[`${other}/${pick(TEAMS[other].repos)}`] = rnd() * 0.25;
  }
  if (!Object.keys(repoWeights).length) repoWeights[`${team}/${TEAMS[team].repos[0]}`] = 1;
  const wSum = Object.values(repoWeights).reduce((a, b) => a + b, 0);
  const repos = Object.entries(repoWeights)
    .map(([n, w]) => ({ name: n, count: Math.max(1, Math.round((w / wSum) * commits)) }))
    .sort((a, b) => b.count - a.count);
  const languages = {};
  for (const r of repos) {
    for (const [lang, pct] of Object.entries(TEAMS[r.name.split('/')[0]].langs)) {
      languages[lang] = Math.round(((languages[lang] || 0) + (pct / 100) * r.count) * 10) / 10;
    }
  }
  const prs = Math.round(commits * (0.1 + rnd() * 0.12));
  people.push({
    id: `p${people.length}`,
    name,
    team,
    commits,
    prs,
    merged: Math.round(prs * (0.82 + rnd() * 0.15)),
    reviews: Math.round(40 + reviewer * reviewer * 420 * (0.4 + rnd())),
    files: Math.round(commits * (2 + rnd() * 6)),
    weekend,
    early,
    late,
    days,
    repos,
    languages,
  });
}
people.sort((a, b) => b.commits - a.commits);

const sum = (k) => people.reduce((n, p) => n + p[k], 0);
const output = {
  org: 'northwind',
  year,
  sample: true,
  generatedAt: new Date().toISOString(),
  totals: { commits: sum('commits'), prs: sum('prs'), merged: sum('merged'), reviews: sum('reviews'), contributors: people.length, repos: new Set(people.flatMap((p) => p.repos.map((r) => r.name))).size },
  people,
};
await mkdir('data', { recursive: true });
await writeFile('data/company-sample.json', JSON.stringify(output));
console.log(`Wrote data/company-sample.json: ${people.length} people, ${output.totals.commits} commits.`);
