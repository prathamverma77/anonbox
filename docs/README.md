# AnonBox — Complete Project Audit & Fix Guide

> Full codebase audit covering every file in `anonbox/` (config, models, schemas, types, helpers, middleware, all 10 API routes, all pages, layouts, and components).

---

## Audit Overview

| Category | Critical | High | Medium | Low / Cleanup | Total |
| --- | :---: | :---: | :---: | :---: | :---: |
| Security & Auth | 3 | 5 | 3 | 0 | 11 |
| TypeScript / Build / Config | 2 | 2 | 4 | 2 | 10 |
| Backend API & Database | 1 | 6 | 7 | 4 | 18 |
| Frontend & UI | 0 | 5 | 11 | 7 | 23 |
| Dead Code, Deps & Docs | 0 | 0 | 4 | 8 | 12 |
| **Total** | **6** | **18** | **29** | **21** | **74** |

> **Workspace & Verification Note**
>
> - `anonbox/node_modules/` is currently **missing** on disk, so `tsc`, `eslint`, and `next build` could not be executed live. All findings come from a full line-by-line static analysis of every tracked file plus `git diff`. Run `npm install` inside `anonbox/` and then verify with `npx tsc --noEmit`, `npm run lint`, and `npm run build` after removing `ignoreBuildErrors`.
> - **OneDrive Warning:** Earlier in the session, `src/` and `public/` temporarily appeared missing/deleted in git and `node_modules/` was empty. Storing a Node.js/Next.js project inside OneDrive causes file-sync corruption and missing files. Consider moving the repo outside OneDrive (e.g., `C:\dev\AnonBox`) or setting the folder to **"Always keep on this device"** and excluding `node_modules/` and `.next/`.
> - **Current Uncommitted Change:** `src/model/User.ts` has uncommitted cleanup removing the old commented-out block and inline comments.
> - **Git Secret Check:** `.env` is properly listed in `.gitignore` and was **never committed** to git history.

---

## Documentation Index

| Document | What It Covers |
| --- | --- |
| [01 — Critical & Security Bugs](./01-critical-and-security-bugs.md) | ReDoS/regex injection, unvalidated sign-up, `Math.random()` OTP, secret/OTP logging, HTML injection in emails, `process.exit(1)` crash, brute-force OTP, missing rate limiting |
| [02 — TypeScript & Build Errors](./02-typescript-and-build-errors.md) | `next-auth.d.ts` typo (`isVerifired`) & missing import, `next.config.ts` errors in Next.js 16, strict TS errors hidden by `ignoreBuildErrors`, Zod v4 deprecations, `middleware.ts` → `proxy.ts`, unused deps |
| [03 — Backend API & Database Bugs](./03-backend-api-bugs.md) | Route-by-route bugs and exact fixes for all 10 API routes, `dbConnect.ts`, `User.ts`, `sendVerificationEmail.ts`, and `schemas/` |
| [04 — Frontend & UI Bugs](./04-frontend-and-ui-bugs.md) | Duplicate `<ToastContainer />`, Radix `<Switch>` bugs, `res.ok` bug on AI suggestions, button wrapping, wrong `"True Feedback"` branding, navbar/dashboard/auth UX bugs |
| [05 — Cleanup & Production Checklist](./05-cleanup-and-production-checklist.md) | Dead files to delete/rename, `.env.example`, missing App Router files (`error.tsx`, `not-found.tsx`, `loading.tsx`), README corrections, and step-by-step fix checklist |

---

## Top 10 Fixes to Do First

1. **Install dependencies** (`npm install`) — `node_modules/` is currently missing.
2. **Escape regex input in `src/app/api/send-message/route.ts`** (or store normalized lowercase `username`) — currently vulnerable to NoSQL regex injection (`".*"` hits the first user) and ReDoS.
3. **Validate input & use `crypto.randomInt()` in `src/app/api/sign-up/route.ts`** — currently accepts arbitrary unvalidated input and uses `Math.random()`.
4. **Fix `src/types/next-auth.d.ts`** — import `DefaultSession` and rename `isVerifired` → `isVerified`.
5. **Fix `src/lib/dbConnect.ts`** — remove `process.exit(1)` and cache the Mongoose connection on `globalThis`.
6. **Remove OTP/request logging & escape HTML in `src/helpers/sendVerificationEmail.ts` and `src/app/api/verify-code/route.ts`**.
7. **Remove `ignoreBuildErrors: true` and the removed `eslint` option from `next.config.ts`**, then fix the surfaced TS errors.
8. **Check `res.ok` in `src/app/u/[username]/page.tsx` (`fetchSuggestions`)** — HTTP 500 JSON is currently displayed as a suggested message button.
9. **Remove duplicate `<ToastContainer />`** from `sign-in`, `sign-up`, and `verify/[username]` pages.
10. **Fix `src/app/api/check-username-unique/route.ts`** — check all users (not just `isVerified: true`), remove unused `readline` import, validate before connecting to DB, and replace deprecated `.format()`.

---

## Quick Status by Directory

| Path | Status | Key Issues |
| --- | --- | --- |
| `next.config.ts` | Broken | `ignoreBuildErrors: true`; removed `eslint` option in Next.js 16 |
| `package.json` | Needs cleanup | 6+ unused packages (`openai`, `ai`, `@ai-sdk/openai`, `resend`, `react-email`, `@react-email/components`); no `typecheck` script |
| `README.md` | Outdated | Claims Next.js 15 & "Real-time updates"; missing setup/env docs |
| `src/types/next-auth.d.ts` | Broken (TS) | Missing `DefaultSession` import; `isVerifired` typo in `Session` and `JWT` |
| `src/lib/dbConnect.ts` | Broken | Calls `process.exit(1)`; no global HMR cache; no env validation |
| `src/lib/resend.ts` | Dead code | Unused Resend client |
| `emails/VerificationEmail.tsx` | Dead code | Unused React Email template |
| `src/helpers/sendVerificationEmail.ts` | Security | Logs OTP to stdout; HTML injection via `${username}`; hardcoded `© 2025` |
| `src/middleware.ts` | Deprecated | Deprecated in Next.js 16 (rename to `src/proxy.ts`) |
| `src/model/User.ts` | Needs improvement | Weak email regex; no lowercase/trim on email; `Message extends Document` breaks plain-object pushes |
| `src/schemas/*` | Minor/Typo | `singInSchema.ts` filename typo; `signInSchema` allows empty strings; typos in messages; Zod v4 deprecated `.email()` |
| `src/app/api/sign-up/route.ts` | Critical | No Zod validation; `Math.random()` OTP; username takeover/mismatch; orphaned DB rows on email error |
| `src/app/api/verify-code/route.ts` | High | Logs OTP/email/body; no `decodeURIComponent`; no brute-force protection; missing `!user.verifyCode` guard |
| `src/app/api/check-username-unique/route.ts` | High | Unused `readline` import; DB call before validation; ignores unverified usernames (causes E11000); Zod `.format()` deprecated |
| `src/app/api/accept-messages/route.ts` | High | No `try/catch` in `GET` or `POST`; duplicates schema |
| `src/app/api/get-messages/route.ts` | Minor | Unused `request` param; no `isValidObjectId` check; commented-out dead code |
| `src/app/api/send-message/route.ts` | Critical | Regex injection & ReDoS; schema mismatch (`1–500` vs `10–300`); HTML-escapes stored text; allows messaging unverified users; TS error on `.push()` |
| `src/app/api/delete-message/[messageid]/route.ts` | High | No `isValidObjectId(messageid)` check; connects DB before auth check; strict TS error on `session?.user`; noisy debug logs |
| `src/app/api/suggest-messages/route.ts` | Medium | No stream error handler; no `GROQ_API_KEY` check; no rate limiting; missing `charset=utf-8` |
| `src/app/api/auth/[...nextauth]/options.ts` | High | `isVerified` vs `isVerifired` mismatch; case-sensitive login; swallows DB errors; stale `isAcceptingMessages` in JWT; generic error for unverified users |
| `src/app/Layout-global.tsx` | Dead code | Unused duplicate layout ("True Feedback") |
| `src/app/dashboard/Layout.tsx` | Dead code | Wrong casing (`Layout.tsx`) and fully commented out |
| `src/app/page.tsx` | Broken UX | Wrong "True Feedback" branding & `© 2023`; dead imports; no CTAs; sticky footer broken |
| `src/components/Navbar.tsx` | Broken | `<a href="#">` logo; TS error on `session?.user`; no Dashboard link; flex spacing issue |
| `src/components/MessageCard.tsx` | Medium | Undefined `card-bordered` class; text overflow; no delete loading state; empty `<CardContent />`; missing `aria-label` |
| `src/app/dashboard/page.tsx` | High | Radix `<Switch>` controlled/uncontrolled & `register()` bug; missing `useSession` loading state; unguarded clipboard API; unencoded username URL |
| `src/app/(auth)/sign-in/page.tsx` | Medium | Duplicate `<ToastContainer />`; no submit loading state; uses `result?.url` instead of `result?.ok`; imports `singInSchema` |
| `src/app/(auth)/sign-up/page.tsx` | Medium | Duplicate `<ToastContainer />`; regex min-length mismatch; stale error message; magic-string color check; unencoded redirect URL |
| `src/app/(auth)/verify/[username]/page.tsx` | Medium | Duplicate `<ToastContainer />`; no submit loading state; no `decodeURIComponent`; no resend OTP |
| `src/app/u/[username]/page.tsx` | High | Missing `res.ok` check renders 500 JSON as suggestion; button `whitespace-nowrap` overflows; missing `stream: true` decoding |
