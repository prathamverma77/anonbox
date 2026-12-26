# 01 — Critical & Security Bugs

> **Status: ✅ Resolved.** All items (`SEC-01` through `SEC-11`) have been implemented and verified (`typecheck`, `lint`, and `next build --webpack` passing with 0 errors). Follow-up hardening also unified case-insensitive `escapeRegex()` across all username routes, added rollback for existing unverified users on email failure, and moved password verification ahead of the `isVerified` check in `authorize()`.
>
> *Production note:* `src/lib/rateLimit.ts` currently uses an in-memory `Map`; swap for Upstash Redis (`@upstash/ratelimit`) for strict global rate limiting across multiple Vercel instances.

Fixes are ordered by risk. Address all **Critical** items before deploying or sharing the live URL.

---

## SEC-01 [CRITICAL] NoSQL Regex Injection & ReDoS in `send-message`

- **File:** `src/app/api/send-message/route.ts` (lines 79–81)
- **Current code:**
  ```ts
  const user = await UserModel.findOne({
    username: new RegExp(`^${username}$`, "i"),
  });
  ```
- **Why it's broken:**
  1. `username` is passed raw into `new RegExp(...)`. Sending `username: ".*"` matches the **first user in MongoDB**!
  2. Crafted inputs such as `"(a+)+$"` cause catastrophic backtracking (**ReDoS**), freezing the Node.js event loop and taking down the server.
- **Fix:** Escape regex metacharacters (and/or store a `usernameLower` field with a unique index for fast, exact case-insensitive lookup). Also check `isVerified: true` so unverified accounts cannot receive messages.
  ```ts
  function escapeRegex(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  const user = await UserModel.findOne({
    username: new RegExp(`^${escapeRegex(username)}$`, "i"),
    isVerified: true,
  });
  ```
  Even better long-term: add `usernameLower` (lowercased, `unique: true`, indexed) or use a MongoDB case-insensitive collation `{ locale: "en", strength: 2 }` on `UserSchema.index({ username: 1 }, { unique: true, collation: { locale: "en", strength: 2 } })`.

---

## SEC-02 [CRITICAL] No Server-Side Input Validation in `sign-up`

- **File:** `src/app/api/sign-up/route.ts` (lines 10–11)
- **Current code:**
  ```ts
  const { username, email, password } = await request.json();
  ```
- **Why it's broken:** The Zod-validated implementation is commented out at the bottom of the file. Anyone calling `POST /api/sign-up` directly can submit:
  - Empty or 1-character passwords
  - Invalid emails or usernames with special characters/spaces
  - Non-string values (causing bcrypt/Mongoose crashes or unexpected behavior)
  - Huge payloads
- **Fix:** Parse and validate with `signUpSchema.safeParse(body)` before touching MongoDB, normalize `email` (`toLowerCase().trim()`) and `username` (`trim()`), and wrap `request.json()` inside `try/catch` (returning `400` on malformed JSON).

---

## SEC-03 [CRITICAL] Predictable OTP Generation (`Math.random()`)

- **File:** `src/app/api/sign-up/route.ts` (line 28)
- **Current code:**
  ```ts
  let verifyCode = Math.floor(100000 + Math.random() * 900000).toString();
  ```
- **Why it's broken:** `Math.random()` is **not** cryptographically secure. Verification codes must use a CSPRNG.
- **Fix:**
  ```ts
  import crypto from "crypto";

  const verifyCode = crypto.randomInt(100000, 1000000).toString();
  ```
  *(Note: `crypto.randomInt(min, max)` has an **exclusive** upper bound, so use `1000000` to include `999999` — the old commented code had `999999`, which excluded `999999`.)*

---

## SEC-04 [HIGH] OTP Codes, Emails & Request Bodies Logged to Stdout

- **Files:**
  - `src/helpers/sendVerificationEmail.ts` (lines 33–34, 117)
  - `src/app/api/verify-code/route.ts` (lines 169–256)
- **What's leaked:**
  - `console.log('Verification code:', verifyCode)`
  - `console.log('1. Request body:', body)`
  - `console.log('7. User email:', user.email)`
  - `console.log('9. DB verifyCode:', user.verifyCode)`
  - `console.log('10. DB verifyCodeExpiry:', user.verifyCodeExpiry)`
- **Why it's broken:** Anyone with access to Vercel/server logs can hijack any newly registered account before the owner opens their email. Also leaks PII (emails).
- **Fix:** Delete all debug logs printing OTPs, emails, or request payloads. Only log generic status/error identifiers without secrets.

---

## SEC-05 [HIGH] HTML Injection in Verification Email Template

- **File:** `src/helpers/sendVerificationEmail.ts` (line 60, and `text` fallback line 105)
- **Current code:**
  ```ts
  <h2 ...>Welcome, ${username}!</h2>
  ```
- **Why it's broken:** `username` is interpolated directly into HTML without escaping. While `signUpSchema` restricts characters, `sign-up/route.ts` currently does **not** validate `username` (see SEC-02), allowing arbitrary HTML/phishing links in emails sent from your Gmail account!
- **Fix:** Escape HTML entities (defense-in-depth even after enabling Zod validation):
  ```ts
  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
  ```
  Use `${escapeHtml(username)}` and `${escapeHtml(verifyCode)}` inside the HTML template. (Or switch back to React Email `render(VerificationEmail({ username, otp: verifyCode }))`, which auto-escapes JSX.)

---

## SEC-06 [HIGH] `process.exit(1)` in `dbConnect.ts` Kills the Server

- **File:** `src/lib/dbConnect.ts` (line 23)
- **Current code:**
  ```ts
  } catch (error) {
    console.log("Database connection failed", error);
    process.exit(1);
  }
  ```
- **Why it's broken:** A single transient MongoDB timeout or network blip terminates the entire Node.js process instead of returning a `500` JSON response. In serverless/Vercel deployments it produces opaque cold-crash errors.
- **Fix:** Throw the error so route handlers catch it and return `500`, check `process.env.MONGODB_URI` explicitly, and cache the connection/promise on `globalThis` (see full implementation in [03 — Backend API & Database Bugs](./03-backend-api-bugs.md#db-01)).

---

## SEC-07 [HIGH] No Brute-Force Protection or Rate Limiting

- **Affected endpoints:**
  - `POST /api/verify-code` — 6-digit OTP has only 900,000 values with a 1-hour expiry and unlimited attempts. An attacker can brute-force any user's verification code in minutes.
  - `POST /api/sign-up` — email bombing / spam account creation using your Gmail SMTP quota.
  - `POST /api/send-message` — anonymous message flooding / DB bloat.
  - `POST /api/suggest-messages` — public AI endpoint that can drain your Groq API credits.
- **Fix:**
  1. Add rate limiting middleware/helper (recommended: **Upstash Redis + `@upstash/ratelimit`** for Vercel/serverless, since in-memory maps reset across serverless instances).
  2. Track `verifyAttempts` and `verifyCodeLockUntil` on the `User` document: after e.g. **5 failed attempts**, invalidate `verifyCode` and force the user to request a new code.
  3. Add constant-time comparison (`crypto.timingSafeEqual`) when comparing OTP strings.

---

## SEC-08 [HIGH] Unverified Account Takeover / Username Collision in `sign-up`

- **File:** `src/app/api/sign-up/route.ts` (lines 12–62)
- **Why it's broken:**
  1. If User A signs up with `email: a@example.com`, `username: alice` (unverified), then later signs up with the same email and `username: alice2`, the route updates `password` and `verifyCode` **without updating `username`**, yet the frontend redirects to `/verify/alice2` → **404 User not found**!
  2. If User B signs up with `email: b@example.com`, `username: alice` (while User A is still unverified), `existingVerifiedUserByUsername` is `null` — then `newUser.save()` throws **MongoDB E11000 duplicate key error (500)**!
  3. Because unverified accounts have no TTL expiry, an attacker can squat usernames indefinitely or repeatedly overwrite an unverified user's pending password before they verify.
- **Fix:**
  - Check for existing username across **all** users; if held by an unverified user whose `verifyCodeExpiry` has passed, allow reclaiming/deleting the stale unverified record; if still active, return `409 Conflict` (`"Username is temporarily reserved"`).
  - Add a **partial TTL index** or cleanup job for unverified accounts older than 24 hours.
  - When updating an unverified user matched by email, decide explicitly whether to update `username` (after verifying uniqueness) or return the existing username in the response so `/verify/[username]` matches the DB.

---

## SEC-09 [MEDIUM] Email Content Corrupted by Stored HTML Escaping

- **File:** `src/app/api/send-message/route.ts` (lines 55–57, 74)
- **Current code:**
  ```ts
  function sanitize(text: string) {
    return text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  ```
- **Why it's broken:** React already escapes text rendered in JSX (`{message.content}`). Escaping `<` and `>` before saving to MongoDB causes legitimate messages like `"I <3 your work"` to display as `"I &lt;3 your work"` in the dashboard.
- **Fix:** Store raw trimmed text in MongoDB and let React handle output escaping. (If you ever render messages into HTML emails or `dangerouslySetInnerHTML`, escape at *render* time, not storage time.)

---

## SEC-10 [MEDIUM] `NEXTAUTH_URL` & Environment Variable Validation

- **Files:** `.env`, `src/app/api/auth/[...nextauth]/options.ts`, `src/lib/nodemailer.ts`, `src/app/api/suggest-messages/route.ts`
- **Issues:**
  - No `NEXTAUTH_URL` set in `.env` (NextAuth v4 relies on it for callback/CSRF URLs in production and custom domains).
  - No startup/runtime checks if `MONGODB_URI`, `NEXTAUTH_SECRET`, `EMAIL_USER`, `EMAIL_PASS`, or `GROQ_API_KEY` are missing.
- **Fix:** Add explicit guards where env vars are read, and document every required variable in `.env.example` (see [05 — Cleanup & Production Checklist](./05-cleanup-and-production-checklist.md#env-example)).

---

## SEC-11 [MEDIUM] Missing Security Headers

- **File:** `next.config.ts`
- **Fix:** Add standard security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) via `headers()` in `next.config.ts` (see [02 — TypeScript & Build Errors](./02-typescript-and-build-errors.md#cfg-01)).
