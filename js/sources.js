// Data sources. Each returns the same normalized shape:
// { source, user:{name,handle,avatar}, days:{'YYYY-MM-DD':count}, commits, prs, reviews,
//   stars, repos:[{name,count}], languages:{name:weight}, warnings:[] }
//
// Everything runs in the browser and talks straight to GitHub / Azure DevOps.
// Tokens are only ever sent to the service they belong to.

import { dateKey, daysOfYear } from './stats.js';

const bump = (obj, key, n = 1) => { obj[key] = (obj[key] || 0) + n; };

async function pool(items, size, fn) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  });
  await Promise.all(workers);
}

function yearRange(year) {
  const from = new Date(year, 0, 1);
  const end = new Date(year + 1, 0, 1);
  const to = new Date(Math.min(end.getTime() - 1000, Date.now()));
  return { from, to };
}

/* ───────────────────────── GitHub ───────────────────────── */

export async function fetchGitHub({ username, token, year }, log = () => {}) {
  return token ? gitHubWithToken({ username, token, year }, log) : gitHubPublic({ username, year }, log);
}

async function gitHubWithToken({ username, token, year }, log) {
  const { from, to } = yearRange(year);
  const root = username ? 'user(login: $login)' : 'viewer';
  const query = `
    query(${username ? '$login: String!, ' : ''}$from: DateTime!, $to: DateTime!) {
      me: ${root} {
        name login avatarUrl
        contributionsCollection(from: $from, to: $to) {
          totalCommitContributions
          totalPullRequestContributions
          totalPullRequestReviewContributions
          contributionCalendar { weeks { contributionDays { date contributionCount } } }
          commitContributionsByRepository(maxRepositories: 100) {
            contributions { totalCount }
            repository {
              nameWithOwner
              languages(first: 8, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
            }
          }
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: { field: STARGAZERS, direction: DESC }) {
          nodes { stargazerCount }
        }
      }
    }`;
  log('GitHub: reading your contribution calendar…');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: username || undefined, from: from.toISOString(), to: to.toISOString() } }),
  });
  if (res.status === 401) throw new Error('GitHub rejected the token. Check it has not expired.');
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
  const json = await res.json();
  const me = json.data?.me;
  if (!me) throw new Error(json.errors?.[0]?.message || `GitHub user "${username}" was not found.`);

  const cc = me.contributionsCollection;
  const days = {};
  for (const w of cc.contributionCalendar.weeks) {
    for (const d of w.contributionDays) if (d.contributionCount) days[d.date] = d.contributionCount;
  }
  const languages = {};
  const repos = cc.commitContributionsByRepository.map((r) => {
    const count = r.contributions.totalCount;
    const edges = r.repository.languages.edges;
    const size = edges.reduce((n, e) => n + e.size, 0) || 1;
    for (const e of edges) bump(languages, e.node.name, (e.size / size) * count);
    return { name: r.repository.nameWithOwner, count };
  });

  return {
    source: 'github',
    user: { name: me.name || me.login, handle: me.login, avatar: me.avatarUrl },
    days,
    commits: cc.totalCommitContributions,
    prs: cc.totalPullRequestContributions,
    reviews: cc.totalPullRequestReviewContributions,
    stars: me.repositories.nodes.reduce((n, r) => n + r.stargazerCount, 0),
    repos,
    languages,
    warnings: [],
  };
}

// No token: public profile only. The calendar comes from a small open-source
// proxy of the public profile page, because GitHub's own API needs a token for it.
async function gitHubPublic({ username, year }, log) {
  if (!username) throw new Error('Enter a GitHub username (or a token).');
  const u = encodeURIComponent(username);
  log('GitHub: reading the public profile…');
  const [profileRes, calRes, reposRes] = await Promise.all([
    fetch(`https://api.github.com/users/${u}`),
    fetch(`https://github-contributions-api.jogruber.de/v4/${u}?y=${year}`),
    fetch(`https://api.github.com/users/${u}/repos?per_page=100&sort=pushed&type=owner`),
  ]);
  if (profileRes.status === 404) throw new Error(`GitHub user "${username}" was not found.`);
  if (profileRes.status === 403) throw new Error('GitHub rate limit reached. Add a token or try again in an hour.');
  if (!calRes.ok) throw new Error('Could not load the public contribution calendar. Adding a GitHub token avoids this.');
  const profile = await profileRes.json();
  const cal = await calRes.json();
  const repoList = reposRes.ok ? await reposRes.json() : [];

  const days = {};
  for (const d of cal.contributions || []) if (d.count) days[d.date] = d.count;

  const languages = {};
  let stars = 0;
  for (const r of repoList) {
    stars += r.stargazers_count || 0;
    if (!r.fork && r.language && String(r.pushed_at).startsWith(String(year))) bump(languages, r.language, Math.max(1, r.size));
  }

  return {
    source: 'github',
    user: { name: profile.name || profile.login, handle: profile.login, avatar: profile.avatar_url },
    days,
    commits: null, // not available without a token
    prs: 0,
    reviews: 0,
    stars,
    repos: [],
    languages,
    warnings: ['GitHub: no token, so only public activity is counted and the commit / pull-request breakdown is unavailable.'],
  };
}

/* ─────────────────────── Azure DevOps ─────────────────────── */

function parseOrg(input) {
  const s = input.trim().replace(/\/+$/, '');
  let m = s.match(/dev\.azure\.com\/([^/]+)/i);
  if (m) return m[1];
  m = s.match(/([^/.]+)\.visualstudio\.com/i);
  if (m) return m[1];
  return s;
}

const SKIP_PATH = /(^|\/)(node_modules|vendor|dist|build|bin|obj|packages|\.git|wwwroot\/lib)\/|\.min\.|\.d\.ts$|\.designer\.cs$/i;
const EXT_LANG = {
  ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
  cs: 'C#', cshtml: 'Razor', razor: 'Razor', vb: 'Visual Basic', fs: 'F#',
  py: 'Python', java: 'Java', kt: 'Kotlin', swift: 'Swift', go: 'Go', rs: 'Rust', rb: 'Ruby', php: 'PHP', dart: 'Dart', scala: 'Scala',
  c: 'C', h: 'C', cpp: 'C++', cc: 'C++', hpp: 'C++', m: 'Objective-C',
  html: 'HTML', htm: 'HTML', css: 'CSS', scss: 'SCSS', sass: 'SCSS', less: 'Less', vue: 'Vue', svelte: 'Svelte',
  sql: 'SQL', sh: 'Shell', ps1: 'PowerShell', bicep: 'Bicep', tf: 'HCL',
};

const STOP_WORDS = new Set('the and for with from into that this are was not but all can has have had its out off use via per you your our their then than when what which will would should could added adding adds updated update updates changes change changed merge merged pull request branch main master develop dev feature'.split(' '));
const top = (counts) => {
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? { name: best[0], count: best[1] } : null;
};

const list = (text) => (text || '').split(',').map((s) => s.trim()).filter(Boolean);

export async function fetchAzure({ org: orgInput, pat, authors, projects, year }, log = () => {}) {
  const org = parseOrg(orgInput);
  if (!org) throw new Error('Enter your Azure DevOps organization.');
  if (!pat) throw new Error('Azure DevOps needs a personal access token.');
  const base = `https://dev.azure.com/${encodeURIComponent(org)}`;
  const auth = `Basic ${btoa(`:${pat}`)}`;
  const warnings = [];

  // A browser hides the reason when a cross-origin request fails outright, so each call
  // carries a plain-language step name to make the failure traceable.
  const get = async (url, step) => {
    let res;
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetch(url, { headers: { Authorization: auth }, redirect: 'manual' });
        break;
      } catch {
        if (attempt < 2) { await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); continue; }
        const err = new Error(`Azure DevOps did not answer while ${step}. The token may lack a permission this step needs, or the connection dropped.`);
        err.blocked = true;
        throw err;
      }
    }
    const isJson = (res.headers.get('content-type') || '').includes('json');
    if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 203 || (res.ok && !isJson)) {
      throw new Error('Azure DevOps rejected the token. Check it has not expired and is valid for this organization.');
    }
    if (!res.ok) {
      const err = new Error(`Azure DevOps answered ${res.status}.`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  };

  log('Azure DevOps: listing repositories…');
  const wanted = list(projects).map((p) => p.toLowerCase());
  const inScope = (projectName) => !wanted.length || wanted.includes(String(projectName).toLowerCase());
  const repoList = (await get(`${base}/_apis/git/repositories?api-version=7.1`, `listing the repositories of "${org}"`)).value
    .filter((r) => !r.isDisabled && r.defaultBranch && inScope(r.project?.name));

  // Who is this? Some narrowly scoped tokens are not allowed to ask, so fall back to the typed names.
  log('Azure DevOps: checking who you are…');
  let me = {};
  try {
    me = (await get(`${base}/_apis/connectionData?api-version=7.1-preview.1`, 'looking up your account')).authenticatedUser || {};
  } catch (e) {
    if (!list(authors).length) {
      throw new Error('This token can read repositories but is not allowed to look up your account. Open "Narrow it down" and enter the name or email you commit with, then try again.');
    }
    warnings.push('Azure DevOps: this token cannot look up your account, so pull requests are left out and commits are matched on the names you typed.');
  }
  const email = me.properties?.Account?.$value || '';
  const displayName = me.providerDisplayName || me.customDisplayName || email || list(authors)[0] || org;
  const aliases = list(authors).length ? list(authors) : [...new Set([email, displayName].filter(Boolean))];
  if (!repoList.length) warnings.push('Azure DevOps: the token can see no repositories. It needs the Code (Read) scope.');

  const { from, to } = yearRange(year);
  const days = {};
  const repos = [];
  let commits = 0;
  let done = 0;
  let skipped = 0;
  const hours = Array(24).fill(0);
  const words = {};
  let files = 0;
  let firstCommit = null;

  await pool(repoList, 6, async (repo) => {
    const seen = new Set();
    for (const author of aliases) {
      for (let skip = 0; ; skip += 1000) {
        const q = new URLSearchParams({
          'searchCriteria.author': author,
          'searchCriteria.fromDate': from.toISOString(),
          'searchCriteria.toDate': to.toISOString(),
          $top: '1000',
          $skip: String(skip),
          'api-version': '7.1',
        });
        let page;
        try {
          page = (await get(`${base}/${repo.project.id}/_apis/git/repositories/${repo.id}/commits?${q}`, 'reading commits')).value;
        } catch (e) {
          if (!e.status && !e.blocked) throw e; // a rejected token should still stop the run
          skipped += 1; // one unreadable repo should not sink the whole run
          break;
        }
        for (const c of page) {
          if (seen.has(c.commitId)) continue;
          seen.add(c.commitId);
          const when = new Date(c.author.date);
          bump(days, dateKey(when));
          hours[when.getHours()] += 1;
          const cc = c.changeCounts || {};
          files += (cc.Add || 0) + (cc.Edit || 0) + (cc.Delete || 0);
          const message = (c.comment || '').split('\n')[0].trim();
          if (message && !/^merge[d]? /i.test(message)) {
            if (!firstCommit || when < firstCommit.when) firstCommit = { when, message, repo: repo.name };
            for (const w of message.toLowerCase().match(/[a-z]{3,}/g) || []) if (!STOP_WORDS.has(w)) bump(words, w);
          }
        }
        if (page.length < 1000) break;
      }
    }
    commits += seen.size;
    repos.push({ id: repo.id, projectId: repo.project.id, project: repo.project.name, name: `${repo.project.name}/${repo.name}`, count: seen.size });
    done += 1;
    if (done % 5 === 0 || done === repoList.length) log(`Azure DevOps: scanned ${done} of ${repoList.length} repositories…`);
  });

  if (skipped) warnings.push(`Azure DevOps: ${skipped} repository request${skipped === 1 ? '' : 's'} got no answer and ${skipped === 1 ? 'was' : 'were'} skipped, so the commit count may be low.`);

  // Pull requests you opened, and ones you reviewed.
  log('Azure DevOps: counting pull requests…');
  const inYear = (iso) => { const t = new Date(iso); return t >= from && t <= to; };
  const listPRs = async (criteria) => {
    const out = [];
    for (let skip = 0; skip < 5000; skip += 500) {
      const q = new URLSearchParams({ ...criteria, 'searchCriteria.status': 'all', $top: '500', $skip: String(skip), 'api-version': '7.1' });
      const page = (await get(`${base}/_apis/git/pullrequests?${q}`, 'reading pull requests')).value;
      out.push(...page.filter((p) => inYear(p.creationDate) && inScope(p.repository?.project?.name)));
      if (page.length < 500 || page.every((p) => new Date(p.creationDate) < from)) break;
    }
    return out;
  };
  let prs = 0;
  let reviews = 0;
  let mergeHours = null;
  const partners = {};
  if (me.id) {
    try {
      const created = await listPRs({ 'searchCriteria.creatorId': me.id });
      prs = created.length;
      const mergeTimes = [];
      for (const p of created) {
        bump(days, dateKey(new Date(p.creationDate)));
        if (p.status === 'completed' && p.closedDate) mergeTimes.push((new Date(p.closedDate) - new Date(p.creationDate)) / 36e5);
        for (const r of p.reviewers || []) if (!r.isContainer && r.vote && r.id !== me.id && r.displayName) bump(partners, r.displayName);
      }
      if (mergeTimes.length) mergeHours = mergeTimes.sort((a, b) => a - b)[Math.floor(mergeTimes.length / 2)]; // median
      const reviewed = (await listPRs({ 'searchCriteria.reviewerId': me.id })).filter((p) => p.createdBy?.id !== me.id);
      reviews = reviewed.length;
      for (const p of reviewed) if (p.createdBy?.displayName) bump(partners, p.createdBy.displayName);
    } catch (e) {
      if (!e.status && !e.blocked) throw e;
      warnings.push('Azure DevOps: pull requests could not be read, so they are left out.');
    }
  }

  // Language mix of the repos you committed to, weighted by your commits there.
  log('Azure DevOps: working out your languages…');
  const languages = {};
  const active = repos.filter((r) => r.count > 0);
  const projectNames = [...new Set(active.map((r) => r.project))];
  await pool(projectNames, 4, async (project) => {
    try {
      const data = await get(`${base}/${encodeURIComponent(project)}/_apis/projectanalysis/languagemetrics?api-version=7.1-preview.1`, 'reading language data');
      for (const ra of data.repositoryLanguageAnalytics || []) {
        const mine = active.find((r) => r.id === ra.id);
        if (!mine) continue;
        for (const l of ra.languageBreakdown || []) {
          if (l.languagePercentage) bump(languages, l.name, (l.languagePercentage / 100) * mine.count);
        }
      }
    } catch (e) {
      if (!e.status && !e.blocked) throw e;
    }
  });
  // Fallback: Azure's language summary is often missing, so count file types in the
  // repositories you committed to most. Needs only Code (Read).
  if (active.length && !Object.keys(languages).length) {
    log('Azure DevOps: reading file types to work out your languages…');
    const top = [...active].sort((a, b) => b.count - a.count).slice(0, 6);
    await pool(top, 3, async (repo) => {
      try {
        const q = new URLSearchParams({ recursionLevel: 'Full', 'api-version': '7.1' });
        const items = (await get(`${base}/${repo.projectId}/_apis/git/repositories/${repo.id}/items?${q}`, 'reading file types')).value;
        const counts = {};
        let total = 0;
        for (const it of items) {
          if (it.isFolder || SKIP_PATH.test(it.path)) continue;
          const lang = EXT_LANG[it.path.slice(it.path.lastIndexOf('.') + 1).toLowerCase()];
          if (lang) { bump(counts, lang); total += 1; }
        }
        for (const [lang, n] of Object.entries(counts)) bump(languages, lang, (n / total) * repo.count);
      } catch (e) {
        if (!e.status && !e.blocked) throw e;
      }
    });
  }
  if (active.length && !Object.keys(languages).length) {
    warnings.push('Azure DevOps: languages could not be worked out for your repositories, so that slide is left out.');
  }
  if (repoList.length && !commits) {
    warnings.push(`Azure DevOps: no commits matched "${aliases.join('", "')}". If you commit under a different name or email, add it under "Commit author names".`);
  }

  return {
    source: 'azure',
    user: { name: displayName, handle: email || displayName, avatar: null },
    days,
    commits,
    prs,
    reviews,
    stars: null,
    repos: repos.map(({ name, count }) => ({ name, count })),
    languages,
    hours: commits ? hours : null,
    files,
    mergeHours,
    firstCommit: firstCommit && { date: dateKey(firstCommit.when), message: firstCommit.message.slice(0, 90), repo: firstCommit.repo },
    topWord: top(words),
    collaborator: top(partners),
    warnings,
  };
}

/* ───────────────────────── Sample data ───────────────────────── */

export function sampleSources(year) {
  let seed = 20260 + year;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const today = dateKey(new Date());
  const gh = {};
  const az = {};
  for (const { key, date } of daysOfYear(year)) {
    if (key > today) break;
    const dow = date.getDay();
    const weekend = dow === 0 || dow === 6;
    const season = 0.7 + 0.5 * Math.sin((date.getMonth() / 12) * Math.PI * 2 + 3.6);
    const holiday = date.getMonth() === 7 && date.getDate() > 9 && date.getDate() < 24;
    if (!weekend && !holiday && rnd() < 0.86) az[key] = 1 + Math.floor(rnd() * rnd() * 14 * season + (dow === 2 ? 2 : 0));
    if (rnd() < (weekend ? 0.42 : 0.12)) gh[key] = 1 + Math.floor(rnd() * rnd() * 9);
  }
  const total = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const azTotal = total(az);
  const ghTotal = total(gh);
  return [
    {
      source: 'github',
      user: { name: 'Sam Rivera', handle: 'samrivera', avatar: null },
      days: gh,
      commits: Math.round(ghTotal * 0.88),
      prs: Math.round(ghTotal * 0.07),
      reviews: Math.round(ghTotal * 0.03),
      stars: 41,
      repos: [
        { name: 'samrivera/dotfiles', count: Math.round(ghTotal * 0.2) },
        { name: 'samrivera/trail-notes', count: Math.round(ghTotal * 0.46) },
        { name: 'samrivera/advent-of-code', count: Math.round(ghTotal * 0.22) },
      ],
      languages: { TypeScript: 46, Rust: 30, Shell: 14, CSS: 10 },
      warnings: [],
    },
    {
      source: 'azure',
      user: { name: 'Sam Rivera', handle: 'sam.rivera@northwind.example', avatar: null },
      days: az,
      commits: Math.round(azTotal * 0.84),
      prs: Math.round(azTotal * 0.16),
      reviews: Math.round(azTotal * 0.21),
      stars: null,
      repos: [
        { name: 'Payments/checkout-web', count: Math.round(azTotal * 0.34) },
        { name: 'Payments/ledger-api', count: Math.round(azTotal * 0.27) },
        { name: 'Platform/design-system', count: Math.round(azTotal * 0.13) },
        { name: 'Platform/pipelines', count: Math.round(azTotal * 0.06) },
        { name: 'Payments/fraud-rules', count: Math.round(azTotal * 0.04) },
      ],
      languages: { TypeScript: 52, 'C#': 31, SQL: 7, Bicep: 5, CSS: 5 },
      hours: [0, 0, 0, 0, 0, 0, 2, 9, 31, 78, 96, 88, 41, 62, 90, 84, 70, 44, 21, 12, 18, 14, 6, 1],
      files: Math.round(azTotal * 4.6),
      mergeHours: 19.5,
      firstCommit: { date: `${year}-01-05`, message: 'fix rounding on refund totals', repo: 'ledger-api' },
      topWord: { name: 'fix', count: 143 },
      collaborator: { name: 'Priya Nakamura', count: 87 },
      warnings: [],
    },
  ];
}
