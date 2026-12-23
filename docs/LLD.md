# AnonBox — Low-Level Design (LLD)

> Implementation-level specification of **AnonBox**, matching the actual source files, schemas, models, utilities, and API routes in `anonbox/`.
>
> For system architecture and high-level tradeoffs, see [HLD.md](./HLD.md).

---

## 1. Repository Structure

```text
anonbox/
├── vercel.json                              # Disables auto-deploy on main
├── next.config.ts                           # Security headers (strict TS enabled)
├── tsconfig.json                            # strict: true, @/* -> ./src/*
├── package.json                             # Next 16.1.1, React 19.2.3, Mongoose 9, Zod 4, NextAuth 4
├── .env.example                             # Template of required env vars (gitignored by .env*)
├── emails/
│   └── VerificationEmail.tsx                # Unused React Email template (legacy)
├── docs/                                    # Audit docs, HLD.md, LLD.md
└── src/
    ├── proxy.ts                             # Next.js 16 route guard (renamed from middleware.ts)
    ├── messages.json                        # Static demo messages for home carousel
    ├── context/
    │   └── AuthProvider.tsx                 # Client SessionProvider wrapper
    ├── lib/
    │   ├── dbConnect.ts                     # Globally cached Mongoose connector
    │   ├── nodemailer.ts                    # Lazy Gmail SMTP transporter factory
    │   ├── rateLimit.ts                     # Zero-dep Map rate limiter (Node + Edge)
    │   ├── resend.ts                        # Unused Resend client (legacy)
    │   └── utils.ts                         # cn() Tailwind class merge helper
    ├── helpers/
    │   └── sendVerificationEmail.ts         # Escaped HTML + text OTP email sender
    ├── model/
    │   └── User.ts                          # Mongoose User & embedded Message schemas
    ├── schemas/
    │   ├── acceptMessageSchema.ts           # AcceptMessageSchema
    │   ├── messageSchema.ts                 # messageSchema (10–300 chars, trimmed)
    │   ├── signInSchema.ts                  # signInSchema (renamed from singInSchema.ts)
    │   ├── signUpSchema.ts                  # usernameValidation + signUpSchema (z.email)
    │   └── verifySchema.ts                  # verifySchema (6-digit numeric regex)
    ├── types/
    │   ├── ApiResponse.ts                   # Standard API response envelope
    │   ├── Message.ts                       # Serialized frontend Message DTO
    │   └── next-auth.d.ts                   # Session, User, JWT module augmentations
    ├── components/
    │   ├── Navbar.tsx                       # Top nav bar
    │   ├── MessageCard.tsx                  # Message card + delete AlertDialog
    │   └── ui/*                             # shadcn/ui Radix primitives
    └── app/
        ├── layout.tsx                       # RootLayout (AuthProvider, Navbar, ToastContainer)
        ├── Layout-global.tsx                # Unused legacy layout
        ├── globals.css                      # Tailwind v4 + theme tokens
        ├── page.tsx                         # Public landing page
        ├── (auth)/
        │   ├── sign-in/page.tsx
        │   ├── sign-up/page.tsx
        │   └── verify/[username]/page.tsx
        ├── dashboard/
        │   ├── Layout.tsx                   # Unused commented-out file (wrong casing)
        │   └── page.tsx                     # Authenticated message dashboard
        ├── u/[username]/page.tsx            # Public anonymous message submission page
        └── api/
            ├── accept-messages/route.ts     # GET, POST
            ├── auth/[...nextauth]/
            │   ├── options.ts               # NextAuthOptions (Credentials + JWT)
            │   └── route.ts                 # GET, POST NextAuth handler
            ├── check-username-unique/route.ts # GET
            ├── delete-message/[messageid]/route.ts # DELETE
            ├── get-messages/route.ts        # GET
            ├── send-message/route.ts        # POST
            ├── sign-up/route.ts             # POST
            ├── suggest-messages/route.ts    # POST (Edge stream)
            └── verify-code/route.ts         # POST
```

---

## 2. Database Design (`src/model/User.ts`)

### Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ MESSAGE : "embeds (messages[])"
    USER {
        ObjectId _id PK
        string username UK "required, trim"
        string email UK "required, lowercase, trim, regex"
        string password "required (bcrypt hash)"
        string verifyCode "optional (6-digit OTP)"
        date verifyCodeExpiry "optional (+1h)"
        number verifyAttempts "default 0"
        date verifyCodeLockUntil "optional (+15m after 5 fails)"
        boolean isVerified "default false"
        boolean isAcceptingMessages "default true"
        date createdAt "timestamps: true (TTL 24h if unverified)"
        date updatedAt "timestamps: true"
    }
    MESSAGE {
        ObjectId _id PK
        string content "required, maxlength 500"
        date createdAt "required, default Date.now"
    }
```

### Indexes
| Index Definition | Purpose |
| --- | --- |
| `{ username: 1 }` (`unique: true`) | Enforces unique usernames (currently case-sensitive). |
| `{ email: 1 }` (`unique: true`) | Enforces unique lowercased emails. |
| `{ createdAt: 1 }`, `{ expireAfterSeconds: 86400, partialFilterExpression: { isVerified: false } }` | Automatically deletes unverified accounts 24 hours after creation. |

### Serialization Contract (`src/types/Message.ts`)
Mongoose subdocuments store `_id` as `ObjectId` and `createdAt` as `Date`. `GET /api/get-messages` explicitly serializes each entry to:
```ts
export interface Message {
  _id: string;
  content: string;
  createdAt: string; // ISO-8601
}
```

### Note on Future Migration
`usernameLower` was intentionally **not** added as a `required: true` field yet because existing MongoDB documents lack it. Add it only alongside a backfill script.

---

## 3. Shared Validation Schemas (`src/schemas/*`)

Using **Zod v4** (`^4.3.5`).

| Schema File | Export(s) | Validation Rules | Used By |
| --- | --- | --- | --- |
| `signUpSchema.ts` | `usernameValidation`, `signUpSchema` | `username`: 2–20 chars, `/^[a-zA-Z0-9_]+$/`<br>`email`: `z.email()`<br>`password`: min 6 chars | `sign-up/page.tsx`, `POST /api/sign-up`, `GET /api/check-username-unique` |
| `signInSchema.ts` | `signInSchema` | `identifier`: `.trim().min(1)`<br>`password`: `.min(1)` | `sign-in/page.tsx`, `auth/[...nextauth]/options.ts` |
| `verifySchema.ts` | `verifySchema` | `code`: `.trim().length(6).regex(/^\d{6}$/)` | `verify/[username]/page.tsx`, `POST /api/verify-code` (extended with `username`) |
| `messageSchema.ts` | `messageSchema` | `content`: `.trim().min(10).max(300)` | `u/[username]/page.tsx`, `POST /api/send-message` (extended with `username`) |
| `acceptMessageSchema.ts` | `AcceptMessageSchema` | `acceptMessages`: `z.boolean()` | `dashboard/page.tsx`, `POST /api/accept-messages` |

---

## 4. Authentication & Route Guard

### 4.1 Type Augmentations (`src/types/next-auth.d.ts`)
Extends `next-auth` (`User`, `Session`) and `next-auth/jwt` (`JWT`) with:
- `_id?: string`
- `isVerified?: boolean`
- `isAcceptingMessages?: boolean`
- `username?: string`

Imports `DefaultSession` from `"next-auth"` and `"next-auth/jwt"` explicitly.

### 4.2 NextAuth Configuration (`src/app/api/auth/[...nextauth]/options.ts`)
- **Strategy:** `session: { strategy: "jwt" }`, `pages: { signIn: "/sign-in" }`, `secret: nextAuthSecret` (logs an error in production if missing without crashing build-time module imports).
- **`authorize(credentials)` steps:**
  1. Validate with `signInSchema.safeParse(credentials)`; return `null` on invalid shape.
  2. Trim `identifier`; connect via `dbConnect()` (throws generic `"Unable to sign in right now. Please try again."` on DB failure rather than disguising it as bad credentials).
  3. Find user matching `{ email: identifier.toLowerCase() }` OR `{ username: identifier }`.
  4. If missing → `return null`.
  5. If `!user.isVerified` → `throw new Error("Please verify your account before signing in")`.
  6. Compare password with `bcrypt.compare`; if false → `return null`.
  7. Return plain user object with `id: String(user._id)`.
- **`callbacks.jwt`:** Copies `id`, `username`, `isVerified`, `isAcceptingMessages` on login; updates `isAcceptingMessages` when `trigger === "update"` and boolean is supplied in `session`.
- **`callbacks.session`:** Maps token claims onto `session.user`.

### 4.3 Route Guard (`src/proxy.ts`)
Exported function `proxy(request: NextRequest)` (Next.js 16 convention).

| Matcher Path | Token Present | No Token |
| --- | --- | --- |
| `/dashboard/:path*` | Allow | Redirect → `/sign-in` |
| `/sign-in` | Redirect → `/dashboard` | Allow |
| `/sign-up` | Redirect → `/dashboard` | Allow |
| `/verify/:path*` | Redirect → `/dashboard` | Allow |
| `/`, `/u/:username`, `/api/*` | Not matched (handled by page/route) | Not matched |

---

## 5. Core Utilities

### 5.1 `src/lib/dbConnect.ts`
- Stores `{ conn, promise }` on `globalThis.mongooseCache` (survives dev HMR and warm serverless invocations).
- Checks `process.env.MONGODB_URI` **inside** `dbConnect()` so build-time evaluation never crashes.
- Passes `{ bufferCommands: false }` to fail fast when disconnected.
- Resets `cached.promise = null` on failure and re-throws (never calls `process.exit(1)`).

### 5.2 `src/lib/rateLimit.ts`
- Pure JavaScript (no Node-only imports → works on both Node.js and Edge runtimes).
- `getClientIp(request)`: reads first IP from `x-forwarded-for`, falls back to `x-real-ip`, then `"unknown"`.
- `checkRateLimit(key, { limit, windowMs })`: fixed-window counter in a module-level `Map` capped at `MAX_STORE_ENTRIES = 10_000`. When at capacity, `pruneExpired(now)` deletes expired entries and evicts oldest insertion-order keys if still full.
- Returns `{ allowed, remaining, resetAt, retryAfterSeconds }`.

### 5.3 `src/lib/nodemailer.ts`
- `getTransporter()` checks `process.env.EMAIL_USER` and `process.env.EMAIL_PASS` lazily at send time and returns a Gmail SMTP Nodemailer transporter.

### 5.4 `src/helpers/sendVerificationEmail.ts`
- `escapeHtml(value)` escapes `&`, `<`, `>`, `"`, `'`.
- Interpolates escaped `username` and `verifyCode` into the HTML email template, with plain-text fallback and dynamic copyright year.
- Returns `ApiResponse` (`{ success, message }`); logs only `emailError.message` on failure (never OTP or recipient email).

---

## 6. API Endpoint Contracts

All standard JSON responses follow `ApiResponse` (`{ success: boolean; message: string; isAcceptingMessages?: boolean; messages?: Message[] }`), except `suggest-messages` (stream / `{ error }`) and NextAuth's own endpoints.

### Rate Limit Summary
| Endpoint | Key | Limit | Window |
| --- | --- | :---: | :---: |
| `POST /api/sign-up` | `sign-up:<ip>` | 5 | 15 min |
| `POST /api/verify-code` | `verify-code:<ip>` | 10 | 15 min (+ DB 5-fail lockout / 15 min) |
| `POST /api/send-message` | `send-message:<ip>` | 15 | 1 min |
| `POST /api/suggest-messages` | `suggest-messages:<ip>` | 10 | 1 min |

### Endpoint Details

| Endpoint | Method | Auth | Runtime | Inputs | Key Logic & Status Codes |
| --- | :---: | :---: | :---: | --- | --- |
| `/api/auth/[...nextauth]` | GET / POST | Public | Node | NextAuth params / credentials | Delegates to `NextAuth(authOptions)`. |
| `/api/check-username-unique` | GET | Public | Node | Query: `username` | Validates with `usernameValidation` **before** `dbConnect()`. Treats verified **or** unexpired unverified users as taken. `200` unique, `400` invalid query, `409` taken, `500` server error. |
| `/api/sign-up` | POST | Public | Node | Body: `{ username, email, password }` | Rate limit → safe JSON → `signUpSchema` → normalize `username.trim()`, `email.trim().toLowerCase()`. Blocks verified username/email (`409`) and active unverified username owned by another email (`409`). Deletes expired unverified owner of same username. Respects `verifyCodeLockUntil` (`429`). Generates OTP with `crypto.randomInt(100000, 1000000)` (+1h expiry), hashes password with bcrypt (cost 10), resets `verifyAttempts`. Deletes newly created user if email fails (`500`). Handles Mongo `11000` (`409`). Returns `201`. |
| `/api/verify-code` | POST | Public | Node | Body: `{ username, code }` | Rate limit → safe JSON → `verifySchema` + `username` → safe `decodeURIComponent`. Checks user exists (`404`), not verified (`400`), not locked (`429`), OTP present & unexpired (`400`). Compares OTP with `crypto.timingSafeEqual`. On mismatch increments `verifyAttempts`; on 5th fail clears OTP & locks for 15m (`429`). On match verifies account & clears OTP fields (`200`). |
| `/api/send-message` | POST | Public | Node | Body: `{ username, content }` | Rate limit → safe JSON → `messageSchema` + `username`. Escapes regex with `escapeRegex(username)` + requires `isVerified: true`. Checks user exists (`404`) and `isAcceptingMessages` (`403`). Atomically pushes raw trimmed text via `$push` (`201`). |
| `/api/get-messages` | GET | Session | Node | Cookie session | Checks `session.user._id` (`401`) and `isValidObjectId` (`400`). Queries `.lean()`, sorts newest first by `createdAt`, serializes to `Message[]`. `404` if user missing, `200` with `messages`. |
| `/api/accept-messages` | GET | Session | Node | Cookie session | Checks auth (`401`) and `isValidObjectId` (`400`). Returns `isAcceptingMessages` (`200` / `404`). Wrapped in `try/catch` (`500`). |
| `/api/accept-messages` | POST | Session | Node | Body: `{ acceptMessages: boolean }` | Checks auth (`401`), `isValidObjectId` (`400`), safe JSON (`400`), `AcceptMessageSchema` (`400`). Updates user and returns updated `isAcceptingMessages` (`200` / `404`). Wrapped in `try/catch` (`500`). |
| `/api/delete-message/[messageid]` | DELETE | Session | Node | Param: `messageid` | Checks auth (`401`) **before** `dbConnect()`. Validates `isValidObjectId(messageid)` (`400`). Atomic `$pull` scoped to `user._id`. Returns `404` if `modifiedCount === 0`, `200` on delete, `500` on error. |
| `/api/suggest-messages` | POST | Public | Edge | None | Rate limit (`429`). Checks `GROQ_API_KEY` (`503`). Streams `llama-3.1-8b-instant` completions (`max_tokens: 400`) as `text/plain; charset=utf-8` with `Cache-Control: no-cache` and `controller.error(err)` on stream failure. |

---

## 7. Frontend Architecture & State

| Route | Type | State & Data Flow | Open Items (see `04-frontend-and-ui-bugs.md`) |
| --- | :---: | --- | --- |
| `/` (`src/app/page.tsx`) | Client | Embla Carousel + Autoplay displaying static `src/messages.json` | Still shows `"True Feedback"` branding & `© 2023`; dead imports; no CTAs; missing sticky-footer flex wrapper in `layout.tsx`. |
| `/sign-up` | Client | `react-hook-form` + `signUpSchema`; `useDebounceValue` (300ms) calls `/api/check-username-unique`; posts `/api/sign-up` → redirects `/verify/<username>` | Duplicate `<ToastContainer />`; regex `{1,20}` vs `min(2)`; stale message on clear; no `AbortController`; magic-string color check. |
| `/verify/[username]` | Client | `react-hook-form` + `verifySchema`; posts `/api/verify-code` → redirects `/sign-in` | Duplicate `<ToastContainer />`; no submit loading state; no `decodeURIComponent`; no resend OTP button. |
| `/sign-in` | Client | `react-hook-form` + `signInSchema`; calls `signIn('credentials', { redirect: false })` → `/dashboard` | Duplicate `<ToastContainer />`; no submit loading state; checks `result?.url` instead of `result?.ok`. |
| `/dashboard` | Client | `useSession`; `react-hook-form` + `AcceptMessageSchema`; fetches `get-messages` & `accept-messages`; toggles switch; deletes via `MessageCard` | Radix `<Switch>` controlled/uncontrolled & `register()` spread; missing `status === 'loading'` view; unguarded clipboard API; unencoded username URL. |
| `/u/[username]` | Client | `react-hook-form` + `messageSchema`; calls `POST /api/suggest-messages` (reads stream) & `POST /api/send-message` | Missing `res.ok` check (renders 500 JSON as suggestion); missing `{ stream: true }` decoding; button `whitespace-nowrap` overflow. |
| `Navbar.tsx` | Client | `useSession`, `signOut()` | `<a href="#">` instead of `<Link href="/">`; missing Dashboard & Sign Up links; desktop spacing. |
| `MessageCard.tsx` | Client | Radix `AlertDialog` confirms `DELETE /api/delete-message/:id` | Undefined `card-bordered` class; long text overflow; no `isDeleting` lock; empty `<CardContent />`; missing `aria-label`. |

---

## 8. Error Handling Matrix

| Failure Scenario | Layer | Behavior |
| --- | --- | --- |
| Malformed JSON request body | `sign-up`, `verify-code`, `send-message`, `accept-messages` | Caught locally → `400 { success: false, message: "Invalid JSON body" }` |
| Schema validation error | All write APIs + `check-username-unique` | `safeParse` → `400` with joined `error.issues` messages |
| Invalid Mongo `ObjectId` | `get-messages`, `accept-messages`, `delete-message` | `mongoose.isValidObjectId` → `400` (prevents `BSONError` 500s) |
| Duplicate username/email race | `sign-up` | Catches Mongo error `code === 11000` → `409 Conflict` |
| Malformed URL-encoded username | `verify-code` | `decodeURIComponent` wrapped in `try/catch` → `400` |
| Regex injection / ReDoS | `send-message` | `escapeRegex(username)` neutralizes metacharacters |
| Brute-force OTP guessing | `verify-code` | IP rate limit + DB lockout after 5 fails (`429` + `Retry-After`) |
| Missing `MONGODB_URI` / DB outage | `dbConnect.ts` | Throws cleanly (no `process.exit(1)`) → routes return `500` |
| Missing `EMAIL_USER` / `EMAIL_PASS` | `nodemailer.ts` | Throws inside `getTransporter()` → caught by `sendVerificationEmail` → `500` + rolls back new user |
| Missing `GROQ_API_KEY` | `suggest-messages` | Returns `503 { error: "AI suggestions are not configured" }` |
| Mid-stream Groq error | `suggest-messages` | `controller.error(err)` cleanly terminates `ReadableStream` |

---

## 9. Concurrency & Performance Notes

- **Atomic Mutations:** `send-message` uses `$push` and `delete-message` uses `$pull` via `UserModel.updateOne`, avoiding read-modify-write races on the `messages` array.
- **Minimal Projections:** `send-message` projects `{ _id: 1, isAcceptingMessages: 1 }`; `check-username-unique` projects `{ isVerified: 1, verifyCodeExpiry: 1 }`; `get-messages` uses `.lean()` with `"messages"` projection.
- **Cold-Start Safety:** `dbConnect()` shares a single in-flight connection promise across concurrent requests hitting a cold lambda.
- **Verification Note:** `anonbox/node_modules/` is not currently installed on disk; live verification requires running `npm install`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` (including checking `groq-sdk` compatibility with `export const runtime = "edge"`).
