# Request: a year-end "Year in Code" recap for engineering

**The ask:** approval to run a one-off, read-only scan of our Azure DevOps organization and share an internal year-end recap page with the engineering team.

## What it is

A celebration page, in the spirit of the year-end recaps music and fitness apps send out:

- Company and team totals for the year (commits, pull requests merged, reviews given).
- Light-hearted award categories (most repos contributed to, top reviewer, longest streak, early bird, night owl) showing only the top of each list.
- A personal recap and shareable card for anyone who wants to look themselves up.

A working demo on invented data is ready to show.

## What it reads

- Commit and pull-request **metadata only**: author, date, repository, number of files changed.
- It never reads the contents of any file, and nothing leaves our environment.
- The scan needs one read-only token (`Code (Read)`, `Project and Team (Read)`) from an organization admin or service account.

## What it is not

- **Not a performance measure.** Commit counts say nothing about the size, difficulty or value of work, and the page says so. We ask that leadership confirm these numbers will not be used in reviews.
- **Not a ranking of everyone.** Only the top of each category is shown; nobody sees who is at the bottom.
- **Not always-on.** It runs once for the year-end recap.
- **Not compulsory.** Anyone can ask to be left off the lists before or after it is shared.

## Decisions needed

1. Is a voluntary year-end recap of commit activity acceptable under our policies? (HR / legal)
2. Opt-out (everyone included unless they ask otherwise) or opt-in?
3. Who provides the read-only token, and where should the page be hosted so only employees can open it?
4. Written confirmation that the data is not an input to performance reviews.
