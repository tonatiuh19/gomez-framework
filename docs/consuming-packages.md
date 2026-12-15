# Consuming Gomez packages in a product app

Reference for **groundwork**, optimum-credit, real-state, athlete-hub, the-mortgage-professionals, etc.

Published packages (GitHub Packages):

| Package | Purpose |
|---|---|
| `@tonatiuh19/gomez-deploy` | CLI `gomez-deploy` — preflight gates + `vercel --prod` + `app_version` stamp |
| `@tonatiuh19/gomez-ui` | Shared React UI — start with `DataGrid` |

Source of truth: `gomez-framework` repo → `packages/`.  
Product apps **install** packages; they do **not** copy deploy scripts.

---

## Two different “releases”

| | Packages | Product app |
|---|---|---|
| What | Shared library code | Your website / API |
| Where | GitHub Packages | Vercel |
| Command | In gomez-framework: `npm run packages:publish` | In product app: `npm run deploy:prod` |
| Version | `0.1.0`, `0.2.0`, … | `system_settings.app_version` |

Publishing packages does **not** deploy a site. Deploying a site does **not** publish packages.

---

## One-time setup in the product repo

### 1. `.npmrc`

Create or merge into the product app’s `.npmrc`:

```ini
@tonatiuh19:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

Keep any existing lines (e.g. groundwork’s `legacy-peer-deps=true`).

### 2. Auth token

Classic PAT: https://github.com/settings/tokens

| Use | Scopes |
|---|---|
| Install / Vercel build | `read:packages` (+ `repo` if packages/repos are private) |
| Publish from gomez-framework | `write:packages`, `read:packages`, `repo` |

Local:

```bash
export NODE_AUTH_TOKEN=ghp_...
```

**Vercel** (each product project → Settings → Environment Variables):

- Name: `NODE_AUTH_TOKEN`
- Value: PAT with at least `read:packages`
- Environments: Production (+ Preview if those builds install packages)

Never commit the token. Never paste it into chat.

### 3. Install

```bash
cd /path/to/groundwork   # or other product repo
npm install @tonatiuh19/gomez-deploy@0.1.0 @tonatiuh19/gomez-ui@0.1.0
```

`@tonatiuh19/gomez-ui` peers: `react`, `react-dom`, `ag-grid-community`, `ag-grid-react` (install those in the product app if missing).

### 4. `package.json` scripts

```json
{
  "scripts": {
    "deploy:prod": "gomez-deploy",
    "deploy:stamp-version": "gomez-deploy --stamp-only"
  }
}
```

Remove or stop calling the old forked `scripts/deploy-prod.ts` once config is migrated.

---

## Deploy config (product-only file)

Keep knobs in the product app — **not** a fork of the CLI.

Preferred path: `scripts/deploy.config.ts`  
Also accepted: `deploy.config.ts`, `gomez.deploy.config.ts`

```ts
import type { DeployConfig } from "@tonatiuh19/gomez-deploy";

const config: Partial<DeployConfig> = {
  versionPolicy: "any", // or "semver-consecutive"
  injectBuildEnvVersion: true,
  preferValidateAll: true,
  cleanupFixturesScript: "test:cleanup-fixtures", // "" if unused
  requiredTables: ["system_settings"],
  requiredProdEnv: [
    // product-specific soft checks via `vercel env ls production`
    // { name: "STRIPE_SECRET_KEY", why: "...", fix: "..." },
  ],
  // healthUrl: "https://your-domain.com/api/health",
  // or set PROD_HEALTH_URL / VITE_PUBLIC_SITE_URL
  requireCleanTree: true,
  requireVercelAuth: true,
  settingsTenantId: null, // set number for tenant-scoped system_settings
};

export default config;
```

Optional hook: `scripts/deploy.hooks.ts`

```ts
export async function afterSuccessfulDeploy(version: string): Promise<void> {
  // Slack release notes, etc. — never throw to fail deploy
}
```

### Deploy commands

```bash
npm run deploy:prod
npm run deploy:prod -- 1.2.0
npm run deploy:prod -- --dry-run
npm run deploy:prod -- --allow-dirty
npm run deploy:prod -- --skip-checks          # emergency only
npm run deploy:stamp-version -- 1.2.0         # stamp only if deploy lived
```

Env overrides: `SKIP_DEPLOY_CHECKS=1`, `PROD_HEALTH_URL`, `DEPLOY_SETTINGS_TENANT_ID`.

---

## Using DataGrid

```tsx
import { DataGrid, type ColDef } from "@tonatiuh19/gomez-ui";

const columnDefs: ColDef<MyRow>[] = [
  { field: "name", headerName: "Name", flex: 1 },
];

<DataGrid<MyRow>
  rowData={rows}
  columnDefs={columnDefs}
  loading={loading}
  getRowId={(p) => String(p.data.id)}
  themeTokens={{
    // optional brand overrides; defaults are Gomez navy/gold
    accentColor: "#C9A24B",
  }}
/>
```

More UI will land in `@tonatiuh19/gomez-ui` over time — bump the version in the product app when you need new pieces.

---

## Local path (optional, laptop-only)

If the product repo sits next to `gomez-framework` and you want unreleased package changes without publishing:

```json
{
  "dependencies": {
    "@tonatiuh19/gomez-deploy": "file:../gomez-framework/packages/deploy",
    "@tonatiuh19/gomez-ui": "file:../gomez-framework/packages/ui"
  }
}
```

`file:` does **not** work on Vercel. Switch back to a published semver before shipping.

---

## Copy-paste prompt (groundwork, no token — local `file:`)

Use this with an agent in the groundwork repo:

> In groundwork, wire only `@tonatiuh19/gomez-deploy` via a local path dep (no GitHub Packages token, do not install `@tonatiuh19/gomez-ui`): run `npm install -D file:../gomez-framework/packages/deploy` (repos are siblings under `~/Code`). Set `deploy:prod` to `gomez-deploy` and `deploy:stamp-version` to `gomez-deploy --stamp-only`. Keep/finish `scripts/deploy.config.ts` with groundwork-specific knobs (required prod env, health URL, cleanup fixtures, etc.) and stop using the old monolithic `scripts/deploy-prod.ts` once the CLI works. Do not add `@tonatiuh19` GitHub Packages lines to `.npmrc` or require `NODE_AUTH_TOKEN` for this local setup. Verify with `npm run deploy:prod -- --dry-run --allow-dirty`. Reference: `/Users/felixgomez/Code/gomez-framework/docs/consuming-packages.md`.

---

## Checklist (groundwork example)

- [ ] `.npmrc` has `@tonatiuh19` → GitHub Packages + `${NODE_AUTH_TOKEN}`
- [ ] Shell / Vercel has `NODE_AUTH_TOKEN` (new PAT if the old one was leaked)
- [ ] `npm install @tonatiuh19/gomez-deploy@0.1.0 @tonatiuh19/gomez-ui@0.1.0`
- [ ] Scripts: `deploy:prod` / `deploy:stamp-version` → `gomez-deploy`
- [ ] `scripts/deploy.config.ts` with groundwork-specific env/tables/cleanup
- [ ] Old `scripts/deploy-prod.ts` removed or unused
- [ ] (Optional) Replace raw `AgGridReact` with `DataGrid`
- [ ] `npm run deploy:prod -- --dry-run` passes

---

## Bumping after a package release

In gomez-framework (after changes):

```bash
# bump version in packages/*/package.json, then:
export NODE_AUTH_TOKEN=ghp_...
npm run packages:publish
```

In the product app:

```bash
npm install @tonatiuh19/gomez-deploy@0.2.0 @tonatiuh19/gomez-ui@0.2.0
```

---

## See also

- `packages/README.md` — package overview + publish notes  
- `.npmrc.example` — copy template  
- `.builder/rules/deploy-app.mdc` — deploy rule for agents  
