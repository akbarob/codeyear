# Codeyear

Your year in code as a vinyl record, counting GitHub **and** Azure DevOps together.

- **Personal recap** (`index.html`): enter a GitHub username and/or an Azure DevOps
  organization with a personal access token. Everything runs in the browser; tokens are
  sent only to github.com and dev.azure.com and are not stored unless you tick the box.
- **Company awards** (`company.html`): team totals and award categories built from one
  scan of an Azure DevOps organization. Ships with invented sample data.

## Run locally

```bash
python3 serve.py
```

Then open http://localhost:4173. It is a static site with no build step, so any static
host (Vercel, Netlify, GitHub Pages) can serve the folder as it is.

## Tokens

| Source | Needed | Scopes |
|---|---|---|
| GitHub | Optional. A username alone covers public activity | `read:user`, `repo` for private repos |
| Azure DevOps | Required | `Code (Read)`; `Project and Team (Read)` adds pull requests |

## Company scan

```bash
AZDO_ORG=your-org AZDO_PAT=xxxx node scan/scan.mjs --year 2026
```

Writes `data/company.json`, which is git-ignored because it contains people's names.
Copy `scan/config.example.json` to `scan/config.json` to set teams, aliases and opt-outs.
`node scan/sample.mjs` regenerates the sample data.

## Notes

- The soundtrack is synthesised in the browser; no audio files are bundled.
- Without a GitHub token, the public contribution calendar comes from
  github-contributions-api.jogruber.de, an open-source third-party service.
