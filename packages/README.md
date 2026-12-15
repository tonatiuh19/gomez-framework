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

1. DISRUPTING LABS banner (project, branch, commit, interactive/unattended)
2. Deploy lock (MySQL `GET_LOCK`; two deploys cannot overlap)
3. Git gates: must be on `releaseBranch`, refuses tracked secrets (`.env*`, keys, `.npmrc` with a literal token), offers commit+push of a dirty tree, fails if behind origin, offers push if ahead
4. Vercel login, required DB tables
5. Full checks: api-inline → `validate:all` (or typecheck + **full** `npm test`) → local `npm run build` → git re-check
6. Production env vars (runs even with `--skip-checks`)
7. Version: pick patch / minor / major / custom (unattended → next patch)
8. `vercel --prod --yes --scope <org>`; retries only on network loss with no deployment, `vercel inspect` on build failure
9. Smoke tests with `vercel curl` on the new deployment (`smokeChecks`, default `/api/health` → `status: "ok"` and `/` → app shell)
10. Failure → rollback (`rollbackOnFailure: "ask"` prompts in a terminal, rolls back automatically when unattended; `"auto"` / `"never"`)
11. Stamp `app_version`, tag + push `vX.Y.Z`, post-deploy hook, stage timings, result banner

Flags: `--dry-run`, `--yes`/`-y` (unattended), `--allow-dirty`, `--skip-checks`, `--stamp-only <ver>` (validated against the version policy).

## Publish

```bash
# from repo root (after npm login to GitHub Packages)
npm run packages:publish
```

Or tag release → `.github/workflows/publish-packages.yml`.
