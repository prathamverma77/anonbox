# AnonBox — Project Documentation & Audit Index

> All 5 original audit reports (`01`–`05`) and subsequent follow-up fixes have been **implemented, verified (`0 errors, 0 build warnings`), and pushed to `origin/main`**.

---

## Current Verification Status

| Check | Status | Details |
| --- | :---: | --- |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | 0 errors |
| `npm run lint` (`eslint`) | **PASS** | 0 errors *(2 harmless React Hook Form `watch()` warnings)* |
| `next build --webpack` | **PASS** | 0 errors, 0 warnings, 14/14 static pages generated, `ƒ Proxy (Middleware)` active |
| Dependencies | **Updated** | `next@16.5.3`, `react@19.3.1`, `mongoose@9`, `zod@4`, `tailwindcss@4`; unused packages removed; vulnerabilities reduced from 5 (1 critical) to 2 high |
| Vercel Deploys | **Manual** | `vercel.json` disables automatic production deployments on `main` |

---

## Documentation Index

| Document | Status | What It Covers |
| --- | :---: | --- |
| [HLD.md](./HLD.md) | Current | High-Level Design — architecture, Node.js runtime model, core sequence diagrams, data tradeoffs, security, deployment, and scaling path |
| [LLD.md](./LLD.md) | Current | Low-Level Design — repository tree, Mongoose ER schema & indexes, Zod v4 schemas, auth/`proxy.ts`, utilities, API contracts, UI state, and error matrix |
| [01 — Critical & Security Bugs](./01-critical-and-security-bugs.md) | Resolved | ReDoS/regex injection, unvalidated sign-up, CSPRNG OTP, OTP logging, HTML escaping, `process.exit(1)`, rate limiting & lockout, security headers |
| [02 — TypeScript & Build Errors](./02-typescript-and-build-errors.md) | Resolved | `next-auth.d.ts` fixes, strict `next.config.ts`, `middleware.ts` → `proxy.ts`, Zod v4 updates, unused dependency removal |
| [03 — Backend API & Database Bugs](./03-backend-api-bugs.md) | Resolved | Fixes across all 10 API routes, `dbConnect.ts`, `User.ts`, `nodemailer.ts`, `sendVerificationEmail.ts`, and `schemas/*` |
| [04 — Frontend & UI Bugs](./04-frontend-and-ui-bugs.md) | Resolved | Duplicate toasts, `res.ok` AI stream check, Radix `<Switch>`, `Navbar`, branding, auth UX, `MessageCard`, `carousel.tsx`, plus flat light-gray & dark forest-green UI polish |
| [05 — Cleanup & Production Checklist](./05-cleanup-and-production-checklist.md) | Completed | Dead file removal, `.env.example`, `error.tsx` / `not-found.tsx` / `dashboard/loading.tsx`, `typecheck` script, README update, remaining live smoke-test checklist |

---

## Original Audit Issue Counts (All Fixed)

| Category | Critical | High | Medium | Low / Cleanup | Total |
| --- | :---: | :---: | :---: | :---: | :---: |
| Security & Auth | 3 | 5 | 3 | 0 | 11 |
| TypeScript / Build / Config | 2 | 2 | 4 | 2 | 10 |
| Backend API & Database | 1 | 6 | 7 | 4 | 18 |
| Frontend & UI | 0 | 5 | 11 | 7 | 23 |
| Dead Code, Deps & Docs | 0 | 0 | 4 | 8 | 12 |
| **Total** | **6** | **18** | **29** | **21** | **74** |

### Follow-Up Fixes Applied After Initial Audit
- Shared `escapeRegex()` helper in `src/lib/utils.ts` and case-insensitive username matching across `sign-up`, `check-username-unique`, `verify-code`, `send-message`, and NextAuth `options.ts`.
- Deferred deletion of expired unverified username owners in `sign-up` until after `existingUserByEmail` validation (prevents side-effect deletes on rejected `409`/`429` requests).
- Controlled delete confirmation dialog in `MessageCard.tsx` (`event.preventDefault()` keeps the dialog open with `"Deleting..."` spinner until `DELETE` resolves).
- Rollback of existing unverified user fields in `sign-up` when `sendVerificationEmail()` fails.
- Password-first verification in NextAuth `authorize()` to prevent unverified-account enumeration.
- Removed deprecated `export const runtime = "edge";` from `/api/suggest-messages` (Node.js streaming).
- Fixed trailing-space live username validation on `/sign-up` and scoped dashboard `useEffect` dependency to `session?.user?._id`.
- Added `mongoose.isValidObjectId(user._id)` check in `/api/delete-message/[messageid]`.
- Redesigned UI to a compact single-screen neutral light gray & dark forest-green flat palette with `cursor-pointer`, input placeholders, and bold footer portfolio link.
- Added concise 1–2 line summary header comments to the 22 main source files.
- Deleted temporary `AGENTS.md`.

---

## Remaining Manual / Optional Items
- Deploy manually to Vercel (`npx vercel --prod` or Dashboard) after confirming all env vars (`NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `MONGODB_URI`, `EMAIL_USER`, `EMAIL_PASS`, `GROQ_API_KEY`).
- Run a quick end-to-end smoke test on the live URL.
- Move the project outside OneDrive (e.g., `C:\dev\AnonBox`) to avoid Turbopack junction errors on Windows.
- *(Optional future upgrades)* Swap in-memory `rateLimit.ts` for Upstash Redis, add Vitest unit tests, and add a screenshot/GIF to the root `README.md`.
