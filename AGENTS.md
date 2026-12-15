# Gomez Framework — Agent Instructions

## ⚠️ CRITICAL RULES - MUST FOLLOW

- **ALWAYS use npm** (never pnpm or yarn)
- **All required API logic must remain inline within `api/index.ts`** — deployed on Vercel as serverless. Relative runtime imports from `api/index.ts` cause `ERR_MODULE_NOT_FOUND` in production
- **Shared types only**: `import type { ... } from "../shared/api"` in the API — never runtime-import from `shared/`
- **NEVER fetch data directly in components with axios or fetch**
- **ALL data fetching MUST be done in Redux store (slices) using `createAsyncThunk`**
- **Components ONLY dispatch actions and select state from the store**
- **When using console logging in UI, use logger functions from `client/utils/logger.ts`**
- **NEVER patch issues — always fix the root cause of type errors or bugs**
- **If any update is made to `api/index.ts`, update `api/swagger.yaml` accordingly**
- **Avoid any breaking changes**
- **Always review chat history before making changes** so you do not reintroduce fixed issues
- **NO EXCEPTIONS to these rules**

### Package Manager

- **Always use npm**
- Scripts: `npm run dev`, `npm run build`, `npm test`, `npm run typecheck`, `npm run deploy:prod`

### Backend (Vercel Serverless)

- **All APIs live in `api/index.ts`**
- Export `createServer()` for Vite dev + tests, and `export default handler` for Vercel
- Dev: Vite on **8080**, Express API on **8081**, Vite proxies `/api/*`
- Only create endpoints when strictly necessary (secrets, DB, server-only logic)
- Keep TypeScript types consistent across `client/`, `api/index.ts`, and `shared/`
- Return `{ error: string }` with correct status codes — never leak driver/raw errors
- Deploy gate: `npm run check:api-inline` (also runs inside `deploy:prod`)

### Database (when present)

- Source of truth: `database/schema.sql`
- Schema changes: migration in `database/migrations/YYYYMMDD_HHMMSS_description.sql`, then update `schema.sql`
- Never assume column names — verify in schema first

## Project Structure

```
api/                      # Vercel serverless Express monolith
├── index.ts              # ALL runtime API routes + helpers (inline)
├── swagger.yaml          # OpenAPI docs — keep in sync with routes
└── *.test.ts             # API unit / integration tests

client/                   # React SPA frontend
├── pages/                # Route components (Index.tsx = home)
├── components/ui/        # Radix + Tailwind UI library
├── store/                # Redux store + slices (data fetching)
├── App.tsx               # SPA routing
└── global.css            # Theme tokens

shared/                   # Types shared by client + API (import type only from API)
└── api.ts

scripts/
├── check-api-inline.ts   # Vercel inline-monolith gate
├── deploy.config.ts      # App-only deploy knobs
└── deploy-prod.ts        # Thin shim → @tonatiuh19/gomez-deploy

packages/
├── deploy/               # @tonatiuh19/gomez-deploy (CLI: gomez-deploy)
└── ui/                   # @tonatiuh19/gomez-ui (DataGrid, …)
```

## Path Aliases

- `@/*` → `client/`
- `@shared/*` → `shared/`

## Development Commands

```bash
npm run dev              # Vite + Express (ports 8080 / 8081)
npm run build            # Production SPA → dist/
npm test                 # Vitest (node + jsdom projects)
npm run typecheck        # TypeScript
npm run check:api-inline # Fail if api/index.ts has relative runtime imports
npm run deploy:prod      # gomez-deploy → gates + vercel --prod + stamp
npm run deploy:stamp-version -- <ver>
npm run test:packages    # package unit tests
```

## Testing Architecture

- Config: `vitest.config.ts` with two projects:
  - **node**: `api/**/*.test.ts`, `client/**/*.spec.ts`
  - **jsdom**: `client/**/*.spec.tsx` with `client/test/setup.ts`
- API integration tests use `supertest` + `createServer()` from `api/index.ts`
- Sibling `api/*.ts` helper files (if any) are for **unit tests only** — never runtime-imported from the monolith

## Adding an API Route

1. Add shared types in `shared/api.ts` if needed
2. Implement the route **inline** in `api/index.ts` inside `buildApp()`
3. Update `api/swagger.yaml`
4. Add a test under `api/*.test.ts` or `api/*.integration.test.ts`
5. Consume from Redux via `createAsyncThunk` + axios — never from components

## State Management

**ALL data fetching in Redux slices. NEVER in components.**

```typescript
// ✅ slice
export const fetchDemo = createAsyncThunk("demo/fetch", async () => {
  const { data } = await axios.get<DemoResponse>("/api/demo");
  return data;
});

// ✅ component
dispatch(fetchDemo());
const { data, loading } = useAppSelector((s) => s.demo);
```

## Production Deployment (Vercel)

- `vercel.json` routes `/api/*` → `api/index.ts`
- SPA fallback → `index.html`
- Deploy CLI: `@tonatiuh19/gomez-deploy` (`gomez-deploy`) — see `packages/README.md`
- Product apps install packages (GitHub Packages + `NODE_AUTH_TOKEN` on Vercel builds); keep only `deploy.config.ts` locally
- Flags: `--dry-run`, `--allow-dirty`, `--skip-checks`, `--stamp-only <ver>`
- Pass `--skip-checks` / `SKIP_DEPLOY_CHECKS=1` only in emergencies

## Architecture Notes

- npm only
- Single Express app reused across Vercel invocations
- TypeScript throughout (client, api, shared)
- Vitest node + jsdom projects
- Type-safe API contracts via `shared/api.ts` (`import type` from API)
