# Gomez Framework packages

Shared libraries consumed by product apps (groundwork, optimum-credit, real-state, …).

| Package | Role |
|---|---|
| `@tonatiuh19/gomez-deploy` | CLI `gomez-deploy` → gates + **Vercel** `--prod` + version stamp |
| `@tonatiuh19/gomez-ui` | Shared React UI (`DataGrid`, …) |

## Vercel: two different jobs

1. **Deploy target** — `gomez-deploy` still ships apps **to** Vercel (`vercel --prod`). That runs on your machine or CI.
2. **Install at build time** — when a product app builds **on** Vercel, `npm install` must resolve `@tonatiuh19/*`.  
   **Vercel is not an npm registry.** Use GitHub Packages (or npmjs) + a token in the Vercel project.

```text
Product repo ──npm install──► GitHub Packages (@tonatiuh19/*)
      │
      └── Vercel Build ──► SPA / serverless
      │
Local / CI ──gomez-deploy──► vercel --prod ──► same Vercel project
```

## Local (this monorepo)

```bash
npm install
npm run deploy:prod
npm run test:packages
```

Workspaces link `packages/*` automatically.

## Product apps — consume

### A) Local path (dev)

```json
{
  "dependencies": {
    "@tonatiuh19/gomez-deploy": "file:../gomez-framework/packages/deploy",
    "@tonatiuh19/gomez-ui": "file:../gomez-framework/packages/ui"
  },
  "scripts": {
    "deploy:prod": "gomez-deploy",
    "deploy:stamp-version": "gomez-deploy --stamp-only"
  }
}
```

`file:` does **not** work on Vercel unless the package is also published.

### B) GitHub Packages (recommended for Vercel builds)

Packages: `@tonatiuh19/gomez-deploy`, `@tonatiuh19/gomez-ui` (scope must match GitHub owner).

**Publish from this laptop**

1. Classic PAT: https://github.com/settings/tokens — scopes `write:packages`, `read:packages`, `repo`
2. Then:

```bash
export NODE_AUTH_TOKEN=ghp_your_token_here
npm run packages:publish
```

**Install in product apps / on Vercel**

1. Copy root `.npmrc.example` → product `.npmrc`
2. Vercel env: `NODE_AUTH_TOKEN` = PAT with `read:packages`
3. Depend on `@tonatiuh19/gomez-deploy` / `@tonatiuh19/gomez-ui` `^0.1.0`

### C) UI usage

```tsx
import { DataGrid } from "@tonatiuh19/gomez-ui";

<DataGrid
  rowData={rows}
  columnDefs={cols}
  loading={loading}
  getRowId={(p) => String(p.data.id)}
  themeTokens={{ accentColor: "#C9A24B" }}
/>
```

### D) Deploy config (product repo only)

Keep `scripts/deploy.config.ts` (or `deploy.config.ts`) with `Partial<DeployConfig>`. Never fork the CLI.

### E) What `gomez-deploy` runs (in order)

1. DISRUPTING LABS banner (project, branch, commit, mode, answer channels)
2. Deploy lock (MySQL `GET_LOCK`; two deploys cannot overlap)
3. Git menu: must be on `releaseBranch`, refuses tracked/dirty secrets, fails if behind origin.
   Dirty or unpushed → **Commit + push with the suggested message / own message / I'll handle it (waits, Enter re-checks) / Abort**
4. Vercel login · required DB tables · api-inline gate · pending migrations (`migrationsTable`, skipped if absent)
5. Typecheck · **full test suite with the live Disrupting Labs test dashboard** (progress, ETA learned from past runs,
   running files, slowest tests, last failure) · local build · git re-check (nothing changed during the checks)
6. Test-data purge (`cleanupFixturesScript`) after tests and on **any** abort, including Ctrl+C
7. Production env vars (always, even with `--skip-checks`)
8. Version menu: patch (suggested) / minor / major / custom / type it / abort — validated by `versionPolicy`
9. `vercel --prod --yes --scope <org>`: retries when the connection drops before a deployment exists;
   when it drops after, follows the build with `vercel inspect` (up to 25 min)
10. Smoke tests with `vercel curl` (stdout only) → on failure: rollback menu (unattended: rolls back)
11. Stamp `app_version` (retries) · tag `vX.Y.Z` (never moves an existing tag) · "What's new" (Claude when
    `ANTHROPIC_API_KEY`, Slack when `SLACK_BOT_TOKEN` + `SLACK_RELEASES_CHANNEL_ID`) · post-deploy hook
12. Stage timings + success / failure banner (failure names the stage and the failed tests)

**Telegram (optional):** set `TELEGRAM_BOT_TOKEN`; every question is asked in the terminal *and* Telegram
(first answer wins), plus started / live / aborted alerts. Without it: terminal only.

Flags: `--dry-run` (everything except upload), `--yes`/`-y` (unattended: auto answers), `--allow-dirty`,
`--skip-checks`, `--no-release-notes`, `--stamp-only <ver>` (validated).

## Publish

```bash
# from repo root (after npm login to GitHub Packages)
npm run packages:publish
```

Or tag release → `.github/workflows/publish-packages.yml`.
