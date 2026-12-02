// Pure helpers: merge the per-source results into one set of year stats.

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pad = (n) => String(n).padStart(2, '0');

/** Local-time YYYY-MM-DD key for a Date. */
export function dateKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Every calendar day of a year as { key, date }. */
export function daysOfYear(year) {
  const out = [];
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) {
    out.push({ key: dateKey(d), date: new Date(d) });
  }
  return out;
}

// Record-industry certifications, by total contributions.
const LEVELS = [
  { min: 0, name: 'Demo Tape', line: 'A quiet year. Every take still counted.' },
  { min: 50, name: 'Single', line: 'Short, sharp, and it charted.' },
  { min: 200, name: 'EP', line: 'A solid run of releases.' },
  { min: 500, name: 'Gold Record', line: 'Teams run on people like you.' },
  { min: 1000, name: 'Platinum', line: 'The presses could barely keep up.' },
  { min: 2500, name: 'Diamond', line: 'Statistically, you might be two people.' },
];

/**
 * sources: array of normalized source results (see sources.js).
 * Returns everything the story and the card need.
 */
export function buildStats(sources, year) {
  const gh = sources.find((s) => s.source === 'github');
  const az = sources.find((s) => s.source === 'azure');
  const today = dateKey(new Date());

  const days = daysOfYear(year).map(({ key, date }) => {
    const g = gh?.days[key] || 0;
    const a = az?.days[key] || 0;
    return { key, date, gh: g, az: a, total: g + a, future: key > today };
  });

  const sum = (arr, f) => arr.reduce((n, x) => n + f(x), 0);
  const ghTotal = sum(days, (d) => d.gh);
  const azTotal = sum(days, (d) => d.az);
  const total = ghTotal + azTotal;

  // Streaks and peaks
  let longest = 0;
  let run = 0;
  let streakEnd = -1;
  let gap = 0;
  let longestBreak = 0;
  let started = false;
  let busiest = null;
  const months = Array(12).fill(0);
  const weekdays = Array(7).fill(0);
  for (const [i, d] of days.entries()) {
    run = d.total > 0 ? run + 1 : 0;
    if (run > longest) { longest = run; streakEnd = i; }
    // Longest quiet spell between two active days.
    if (d.total > 0) { if (started) longestBreak = Math.max(longestBreak, gap); gap = 0; started = true; } else if (started) gap += 1;
    if (d.total > 0 && (!busiest || d.total > busiest.total)) busiest = d;
    months[d.date.getMonth()] += d.total;
    weekdays[d.date.getDay()] += d.total;
  }
  const argmax = (arr) => arr.indexOf(Math.max(...arr));
  days.forEach((d, i) => { d.inStreak = longest > 0 && i > streakEnd - longest && i <= streakEnd; });

  // Time of day, where a source can tell us (commit timestamps).
  const withHours = sources.filter((s) => s.hours);
  let hours = null;
  let persona = null;
  if (withHours.length) {
    hours = Array.from({ length: 24 }, (_, h) => withHours.reduce((n, s) => n + (s.hours[h] || 0), 0));
    const all = hours.reduce((a, b) => a + b, 0);
    if (all) {
      const share = (from, to) => hours.slice(from, to).reduce((a, b) => a + b, 0) / all;
      persona = share(19, 24) + share(0, 5) >= 0.3 ? 'Night Owl' : share(5, 9) >= 0.25 ? 'Early Bird' : 'Nine-to-Fiver';
    } else hours = null;
  }
  const max = Math.max(1, ...days.map((d) => d.total));

  // Languages: each source's mix weighted by how much of the year happened there.
  const langs = {};
  for (const s of sources) {
    const weightSum = Object.values(s.languages || {}).reduce((a, b) => a + b, 0);
    if (!weightSum) continue;
    const share = (s.source === 'github' ? ghTotal : azTotal) || 1;
    for (const [name, w] of Object.entries(s.languages)) {
      langs[name] = (langs[name] || 0) + (w / weightSum) * share;
    }
  }
  const langTotal = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
  const languages = Object.entries(langs)
    .map(([name, w]) => ({ name, pct: (w / langTotal) * 100 }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 5);

  const repos = sources
    .flatMap((s) => s.repos.map((r) => ({ ...r, source: s.source })))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const add = (key) => sources.reduce((n, s) => n + (s[key] || 0), 0);
  const level = [...LEVELS].reverse().find((l) => total >= l.min);

  return {
    year,
    user: {
      name: gh?.user.name || az?.user.name || 'You',
      handles: sources.map((s) => ({ source: s.source, handle: s.user.handle })),
      avatar: gh?.user.avatar || null,
    },
    has: { github: !!gh, azure: !!az },
    days,
    max,
    total,
    ghTotal,
    azTotal,
    azShare: total ? Math.round((azTotal / total) * 100) : 0,
    commits: add('commits'),
    commitsKnown: sources.every((s) => s.commits != null),
    prs: add('prs'),
    reviews: add('reviews'),
    stars: gh?.stars ?? null,
    activeDays: days.filter((d) => d.total > 0).length,
    longestBreak,
    weekendShare: total ? Math.round(((weekdays[0] + weekdays[6]) / total) * 100) : 0,
    hours,
    peakHour: hours ? argmax(hours) : null,
    persona,
    files: add('files'),
    mergeHours: az?.mergeHours ?? null,
    firstCommit: az?.firstCommit ?? null,
    topWord: az?.topWord ?? null,
    collaborator: az?.collaborator ?? null,
    longestStreak: longest,
    busiest,
    months,
    bestMonth: argmax(months),
    weekdays,
    bestWeekday: argmax(weekdays),
    languages,
    repos,
    repoCount: sources.reduce((n, s) => n + s.repos.filter((r) => r.count > 0).length, 0),
    level,
    warnings: sources.flatMap((s) => s.warnings || []),
  };
}
