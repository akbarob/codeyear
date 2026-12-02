#!/usr/bin/env node
// Company scan: reads a year of commit and pull-request metadata from one Azure DevOps
// organization and writes a single summary file for the awards page.
//
//   AZDO_ORG=contoso AZDO_PAT=xxxx node scan/scan.mjs [--year 2026] [--config scan/config.json] [--out data/company.json]
//
// The token needs Code (Read) and Project and Team (Read) on every project you want counted.
// It reads metadata only (who, when, which repo, how many files) and never file contents.
// Needs Node 18 or newer. No dependencies.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => a.trim().split(/\s+/)));
const year = Number(args.year || new Date().getFullYear());
const out = args.out || 'data/company.json';
const org = (process.env.AZDO_ORG || '').replace(/^https?:\/\/dev\.azure\.com\//i, '').replace(/\/+$/, '');
const pat = process.env.AZDO_PAT;
if (!org || !pat) {
  console.error('Set AZDO_ORG and AZDO_PAT in the environment.');
  process.exit(1);
}

let config = {};
try {
  config = JSON.parse(await readFile(args.config || 'scan/config.json', 'utf8'));
} catch (e) {
  if (args.config) throw e; // an explicitly named config must exist
}
const timeZone = config.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
const wantedProjects = (config.projects || []).map((p) => p.toLowerCase());
const DEFAULT_EXCLUDE = ['[bot]', 'build service', 'azure-pipelines', 'dependabot', 'renovate', 'project collection'];
const exclude = [...DEFAULT_EXCLUDE, ...(config.exclude || [])].map((s) => s.toLowerCase());
const optOut = (config.optOut || []).map((s) => s.toLowerCase());
const mergeSameName = config.mergeSameName !== false;

// aliases: { "main@company.com": ["old@company.com", "12345+me@users.noreply.github.com"] }
const aliasOf = new Map();
for (const [main, others] of Object.entries(config.aliases || {})) {
  for (const o of others) aliasOf.set(o.toLowerCase(), main.toLowerCase());
}
// teams: { "Payments": ["ada@company.com", "Grace Hopper"] }
const teamOf = new Map();
for (const [team, members] of Object.entries(config.teams || {})) {
  for (const m of members) teamOf.set(m.toLowerCase(), team);
}

const base = `https://dev.azure.com/${encodeURIComponent(org)}`;
const auth = `Basic ${Buffer.from(`:${pat}`).toString('base64')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, attempt = 0) {
  const res = await fetch(url, { headers: { Authorization: auth }, redirect: 'manual' });
  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    await sleep((Number(res.headers.get('retry-after')) || 2 ** attempt) * 1000);
    return get(url, attempt + 1);
  }
  if ([203, 302, 401].includes(res.status)) {
    console.error('Azure DevOps rejected the token. Check it is valid for this organization and has not expired.');
    process.exit(1);
  }
  if (!res.ok) {
    const err = new Error(`${res.status} for ${url}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// Dates are bucketed in the company's time zone, not the server's.
const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' });
function local(iso) {
  const p = Object.fromEntries(parts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { key: `${p.year}-${p.month}-${p.day}`, year: Number(p.year), hour: Number(p.hour), weekend: p.weekday === 'Sat' || p.weekday === 'Sun' };
}
// Fetch a day either side of the year, then keep only what falls inside it locally.
const from = new Date(Date.UTC(year, 0, 1) - 864e5).toISOString();
const to = new Date(Math.min(Date.UTC(year + 1, 0, 1) + 864e5, Date.now())).toISOString();

const bump = (obj, key, n = 1) => { obj[key] = (obj[key] || 0) + n; };
const isExcluded = (...values) => values.some((v) => v && exclude.some((x) => v.toLowerCase().includes(x)));

const people = new Map();
function person(email, name) {
  if (isExcluded(email, name)) return null;
  let key = (email || name || '').trim().toLowerCase();
  if (!key) return null;
  key = aliasOf.get(key) || key;
  let p = people.get(key);
  if (!p) {
    p = { key, names: {}, days: {}, commits: 0, prs: 0, merged: 0, reviews: 0, files: 0, repos: {}, weekend: 0, early: 0, late: 0 };
    people.set(key, p);
  }
  if (name) bump(p.names, name);
  return p;
}

/* ── Repositories and commits ── */

console.log(`Scanning ${org} for ${year} (time zone ${timeZone})…`);
const repos = (await get(`${base}/_apis/git/repositories?api-version=7.1`)).value
  .filter((r) => !r.isDisabled && r.defaultBranch)
  .filter((r) => !wantedProjects.length || wantedProjects.includes(r.project.name.toLowerCase()));
console.log(`${repos.length} repositories to read.`);

const repoName = new Map(repos.map((r) => [r.id, `${r.project.name}/${r.name}`]));
const activeRepos = new Set();
let totalCommits = 0;
let done = 0;

await pool(repos, 6, async (repo) => {
  for (let skip = 0; ; skip += 1000) {
    const q = new URLSearchParams({ 'searchCriteria.fromDate': from, 'searchCriteria.toDate': to, $top: '1000', $skip: String(skip), 'api-version': '7.1' });
    let page;
    try {
      page = (await get(`${base}/${repo.project.id}/_apis/git/repositories/${repo.id}/commits?${q}`)).value;
    } catch (e) {
      console.warn(`  skipped ${repoName.get(repo.id)}: ${e.message}`);
      break;
    }
    for (const c of page) {
      const when = local(c.author.date);
      if (when.year !== year) continue;
      const p = person(c.author.email, c.author.name);
      if (!p) continue;
      p.commits += 1;
      totalCommits += 1;
      bump(p.days, when.key);
      bump(p.repos, repo.id);
      const cc = c.changeCounts || {};
      p.files += (cc.Add || 0) + (cc.Edit || 0) + (cc.Delete || 0);
      if (when.weekend) p.weekend += 1;
      if (when.hour < 8) p.early += 1;
      if (when.hour >= 20) p.late += 1;
      activeRepos.add(repo.id);
    }
    if (page.length < 1000) break;
  }
  done += 1;
  if (done % 10 === 0 || done === repos.length) console.log(`  ${done}/${repos.length} repositories`);
});

/* ── Pull requests: opened, merged, reviewed ── */

console.log('Reading pull requests…');
let totalPRs = 0;
let totalMerged = 0;
let totalReviews = 0;
try {
  for (let skip = 0; skip < 200000; skip += 500) {
    const q = new URLSearchParams({ 'searchCriteria.status': 'all', 'searchCriteria.minTime': from, 'searchCriteria.queryTimeRangeType': 'created', $top: '500', $skip: String(skip), 'api-version': '7.1' });
    const page = (await get(`${base}/_apis/git/pullrequests?${q}`)).value;
    for (const pr of page) {
      if (local(pr.creationDate).year !== year) continue;
      if (wantedProjects.length && !wantedProjects.includes(String(pr.repository?.project?.name).toLowerCase())) continue;
      const author = person(pr.createdBy?.uniqueName, pr.createdBy?.displayName);
      if (author) {
        author.prs += 1;
        totalPRs += 1;
        bump(author.days, local(pr.creationDate).key);
        if (pr.status === 'completed') { author.merged += 1; totalMerged += 1; }
      }
      for (const r of pr.reviewers || []) {
        if (r.isContainer || !r.vote || r.id === pr.createdBy?.id) continue; // groups, no vote cast, self
        const reviewer = person(r.uniqueName, r.displayName);
        if (reviewer) { reviewer.reviews += 1; totalReviews += 1; }
      }
    }
    if (page.length < 500 || page.every((pr) => pr.creationDate < from)) break;
  }
} catch (e) {
  console.warn(`  pull requests could not be read (${e.message}); they are left out.`);
}

/* ── Languages per repository ── */

console.log('Reading language data…');
const repoLangs = new Map();
const projects = [...new Set(repos.filter((r) => activeRepos.has(r.id)).map((r) => r.project.name))];
await pool(projects, 4, async (project) => {
  try {
    const data = await get(`${base}/${encodeURIComponent(project)}/_apis/projectanalysis/languagemetrics?api-version=7.1-preview.1`);
    for (const ra of data.repositoryLanguageAnalytics || []) repoLangs.set(ra.id, ra.languageBreakdown || []);
  } catch { /* no language data for this project */ }
});

/* ── Merge identities, apply teams and opt-outs, write the file ── */

const topName = (p) => Object.entries(p.names).sort((a, b) => b[1] - a[1])[0]?.[0] || p.key;

if (mergeSameName) {
  const byName = new Map();
  for (const p of people.values()) {
    const n = topName(p).trim().toLowerCase();
    const first = byName.get(n);
    if (!first) { byName.set(n, p); continue; }
    for (const k of ['commits', 'prs', 'merged', 'reviews', 'files', 'weekend', 'early', 'late']) first[k] += p[k];
    for (const k of ['days', 'repos', 'names']) for (const [key, v] of Object.entries(p[k])) bump(first[k], key, v);
    people.delete(p.key);
  }
}

const contributors = [...people.values()].filter((p) => p.commits || p.prs || p.reviews);
const output = {
  org,
  year,
  timeZone,
  generatedAt: new Date().toISOString(),
  totals: { commits: totalCommits, prs: totalPRs, merged: totalMerged, reviews: totalReviews, contributors: contributors.length, repos: activeRepos.size },
  people: contributors
    .filter((p) => !optOut.includes(p.key) && !optOut.includes(topName(p).toLowerCase()))
    .map((p) => {
      const name = topName(p);
      const languages = {};
      for (const [id, count] of Object.entries(p.repos)) {
        for (const l of repoLangs.get(id) || []) if (l.languagePercentage) bump(languages, l.name, (l.languagePercentage / 100) * count);
      }
      return {
        id: createHash('sha1').update(p.key).digest('hex').slice(0, 10),
        name,
        team: teamOf.get(p.key) || teamOf.get(name.toLowerCase()) || null,
        commits: p.commits,
        prs: p.prs,
        merged: p.merged,
        reviews: p.reviews,
        files: p.files,
        weekend: p.weekend,
        early: p.early,
        late: p.late,
        days: p.days,
        repos: Object.entries(p.repos).map(([id, count]) => ({ name: repoName.get(id), count })).sort((a, b) => b.count - a.count),
        languages: Object.fromEntries(Object.entries(languages).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, Math.round(v * 10) / 10])),
      };
    })
    .sort((a, b) => b.commits - a.commits),
};

await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(output));
console.log(`Wrote ${out}: ${output.people.length} people, ${totalCommits} commits, ${totalPRs} pull requests, ${activeRepos.size} active repositories.`);
if (contributors.length !== output.people.length) console.log(`${contributors.length - output.people.length} opted out and are left off the lists (still in the company totals).`);
