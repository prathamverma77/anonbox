# 05 — Cleanup & Production Checklist

> **Status: ✅ Code & Build Cleanup Completed.** Only manual production deployment, live E2E smoke testing, and optional future enhancements (Upstash Redis, automated tests, moving folder out of OneDrive) remain.

---

## Dead Files to Delete or Rename

| File | Action | Reason |
| --- | --- | --- |
| `src/app/Layout-global.tsx` | **Delete** | Unused duplicate layout referencing `"True Feedback"` |
| `src/app/dashboard/Layout.tsx` | **Delete** | Wrong casing (`Layout.tsx` is ignored by App Router) and completely commented out |
| `src/schemas/singInSchema.ts` | **Rename → `signInSchema.ts`** | Filename typo; update import in `src/app/(auth)/sign-in/page.tsx` |
| `src/middleware.ts` | **Rename → `src/proxy.ts`** | Next.js 16 deprecation; rename exported `middleware` → `proxy` |
| `src/lib/resend.ts` | **Delete** (if staying on Nodemailer) | Unused Resend client |
| `emails/VerificationEmail.tsx` | **Delete OR integrate** | Currently unused; either render it via `@react-email/render` inside `sendVerificationEmail.ts` or delete it |
| `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` | **Delete** | Default Create Next App boilerplate SVGs, never referenced |

---

## Environment Variables & `.env.example` {#env-example}

Create `anonbox/.env.example` (safe to commit — no real secrets):

```env
# MongoDB connection string
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<dbname>

# NextAuth configuration
NEXTAUTH_SECRET=<generate-with: openssl rand -base64 32>
NEXTAUTH_URL=http://localhost:3000

# Gmail SMTP (use a 16-character Google App Password)
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-app-password

# Groq API (for AI suggested messages)
GROQ_API_KEY=gsk_...

# Optional / remove if unused:
# RESEND_API_KEY=
# OPENAI_API_KEY=
```

> **Note:** Your existing `.env` is correctly gitignored and was **never** committed to git history. Keep it that way, and set the same variables in Vercel Project Settings.

---

## Missing App Router & Project Files

1. **`src/app/error.tsx`** — global error boundary for unexpected runtime failures.
2. **`src/app/not-found.tsx`** — custom 404 page with link back to `/`.
3. **`src/app/dashboard/loading.tsx`** — skeleton/spinner while loading dashboard.
4. **`package.json` scripts** — add a `typecheck` script:
   ```json
   "scripts": {
     "dev": "next dev",
     "build": "next build",
     "start": "next start",
     "lint": "eslint",
     "typecheck": "tsc --noEmit"
   }
   ```
5. **Automated tests** — none exist currently. Priority test targets:
   - Schema validation (`signUpSchema`, `signInSchema`, `verifySchema`, `messageSchema`).
   - API routes (`sign-up`, `verify-code`, `check-username-unique`, `send-message`, `delete-message`).
   - Auth flow (`authorize` with unverified/wrong-password/valid user).

---

## `README.md` Fixes

Current `README.md` issues:
- Says **Next.js 15** → should be **Next.js 16**.
- Lists **Real-time updates** → currently manual refresh button only (either update the README or add polling/SSE).
- Missing local setup instructions (`git clone`, `npm install`, `.env.example`, `npm run dev`).
- Doesn't mention Groq AI message suggestions.

---

## Workspace Health (OneDrive & `node_modules`)

- `anonbox/node_modules/` is currently **missing** — run `npm install` inside `anonbox/` before building or running the app.
- Because the project lives inside **OneDrive** (`C:\Users\pratham verma\OneDrive\...`), OneDrive's "Files On-Demand" can temporarily dehydrate or desync `src/`, `public/`, and `node_modules/`. Recommended:
  - Move the repo outside OneDrive (e.g., `C:\dev\AnonBox`), **OR**
  - Right-click the project folder → **"Always keep on this device"**.
- Commit or stash the current uncommitted comment cleanup in `src/model/User.ts`.

---

## Step-by-Step Verification Checklist

Run these in order inside `anonbox/` as you apply fixes:

- [x] `npm install` (restore missing `node_modules`) & update compatible/same-major packages
- [x] Apply **Critical & Security** fixes (`01-critical-and-security-bugs.md`)
- [x] Fix **`next-auth.d.ts`**, **`next.config.ts`**, and strict TS errors (`02-typescript-and-build-errors.md`)
- [x] Rename `src/middleware.ts` → `src/proxy.ts` and `singInSchema.ts` → `signInSchema.ts`
- [x] Apply **Backend API** fixes (`03-backend-api-bugs.md`)
- [x] Apply **Frontend & UI** fixes (`04-frontend-and-ui-bugs.md`)
- [x] Remove dead files and unused dependencies
- [x] Create `.env.example` (tracked via `!.env.example` in `.gitignore`) and document `NEXTAUTH_URL`
- [x] Update `README.md`, `docs/HLD.md`, and `docs/LLD.md`
- [x] Run `npm run typecheck` (`tsc --noEmit`) → **0 errors**
- [x] Run `npm run lint` (`eslint`) → **0 errors** *(2 harmless RHF `watch()` warnings)*
- [x] Run `next build --webpack` → **clean production build (0 errors, 0 warnings, 14/14 static pages)**
- [ ] Deploy manually to Vercel (`npx vercel --prod` or Dashboard) & verify all env vars
- [ ] Manually test end-to-end on the live URL:
  - [ ] Sign up (verify username check, duplicate username, unverified email, email delivery)
  - [ ] Verify code (invalid code, expired code, valid code, URL-encoded username)
  - [ ] Sign in (wrong password, unverified account, valid account, case-insensitive email)
  - [ ] Dashboard (copy link, toggle accept messages, refresh, delete message, empty state)
  - [ ] `/u/[username]` (send valid/invalid message, send when disabled, send `".*"`, test AI suggestions + error fallback)
  - [ ] Navbar (logo → `/`, Dashboard link, Sign Up link, Logout → `/`)
  - [ ] Verify **no duplicate toasts** appear on any page
