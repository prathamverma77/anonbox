# AnonBox — Low-Level Design (LLD)

> Implementation-level specification of **AnonBox**, matching the actual source files, schemas, models, utilities, UI, and API routes in `anonbox/`.
>
> For system architecture and high-level tradeoffs, see [HLD.md](./HLD.md).

---

## 1. Repository Structure

```text
anonbox/
├── vercel.json                              # Disables auto-deploy on main
├── next.config.ts                           # Security headers (strict TS enabled)
├── tsconfig.json                            # strict: true, @/* -> ./src/*
├── package.json                             # Next 16.5.3, React 19.3.1, Mongoose 9, Zod 4, NextAuth 4, typecheck script
├── .gitignore                               # Ignores .env* except !.env.example
├── .env.example                             # Tracked template of required env vars
├── README.md                                # Project overview, setup, deploy, and docs links
├── docs/                                    # HLD.md, LLD.md, and completed audit docs (01–05)
└── src/
    ├── proxy.ts                             # Next.js 16 route guard (renamed from middleware.ts)
    ├── messages.json                        # Static demo messages for home carousel
    ├── context/
    │   └── AuthProvider.tsx                 # Client SessionProvider wrapper
    ├── lib/
    │   ├── dbConnect.ts                     # Globally cached Mongoose connector
    │   ├── nodemailer.ts                    # Lazy Gmail SMTP transporter factory
    │   ├── rateLimit.ts                     # Zero-dep Map rate limiter
    │   └── utils.ts                         # cn() class merge + escapeRegex() helpers
    ├── helpers/
    │   └── sendVerificationEmail.ts         # Escaped HTML + text OTP email sender
    ├── model/
    │   └── User.ts                          # Mongoose User & embedded Message schemas
    ├── schemas/
    │   ├── acceptMessageSchema.ts           # AcceptMessageSchema
    │   ├── messageSchema.ts                 # messageSchema (10–300 chars, trimmed)
    │   ├── signInSchema.ts                  # signInSchema (trimmed non-empty fields)
    │   ├── signUpSchema.ts                  # usernameValidation + signUpSchema (z.email)
    │   └── verifySchema.ts                  # verifySchema (6-digit numeric regex)
    ├── types/
    │   ├── ApiResponse.ts                   # Standard API response envelope
    │   ├── Message.ts                       # Serialized frontend Message DTO
    │   └── next-auth.d.ts                   # Session, User, JWT module augmentations
    ├── components/
    │   ├── Navbar.tsx                       # Compact sticky-free top nav bar
    │   ├── MessageCard.tsx                  # Message card + delete AlertDialog
    │   └── ui/*                             # shadcn/ui Radix primitives (pointer cursor on Button)
    └── app/
        ├── layout.tsx                       # RootLayout (AuthProvider, Navbar, bold footer w/ portfolio link, ToastContainer)
        ├── error.tsx                        # Global error boundary with retry & home links
        ├── not-found.tsx                    # Custom 404 page
        ├── globals.css                      # Tailwind v4 + neutral gray & dark forest-green tokens + cursor rules
        ├── page.tsx                         # Single-screen landing page + demo carousel
        ├── (auth)/
        │   ├── sign-in/page.tsx
        │   ├── sign-up/page.tsx
        │   └── verify/[username]/page.tsx
        ├── dashboard/
        │   ├── loading.tsx                  # Route loading spinner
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
            ├── suggest-messages/route.ts    # POST (Node.js stream)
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
| `{ username: 1 }` (`unique: true`) | Enforces unique usernames at DB level; API queries use shared case-insensitive `escapeRegex()` across all routes. |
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

---

## 3. Shared Validation Schemas (`src/schemas/*`)

Using **Zod v4** (`^4.3.5` / resolved `4.6.7`).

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
Extends `next-auth` (`User`, `Session`) and `next-auth/jwt` (`JWT`) with `_id?: string`, `isVerified?: boolean`, `isAcceptingMessages?: boolean`, `username?: string`. Imports `DefaultSession` from `"next-auth"` and `"next-auth/jwt"` explicitly.

### 4.2 NextAuth Configuration (`src/app/api/auth/[...nextauth]/options.ts`)
- **Strategy:** `session: { strategy: "jwt" }`, `pages: { signIn: "/sign-in" }`, `secret: nextAuthSecret` (logs an error in production if missing without crashing build-time module imports).
- **`authorize(credentials)` steps:**
  1. Validate with `signInSchema.safeParse(credentials)`; return `null` on invalid shape.
  2. Trim `identifier`; connect via `dbConnect()` (throws generic `"Unable to sign in right now. Please try again."` on DB failure).
  3. Find user matching `{ email: identifier.toLowerCase() }` OR case-insensitive `{ username: new RegExp("^" + escapeRegex(identifier) + "$", "i") }`.
  4. If missing → `return null`.
  5. Compare password with `bcrypt.compare` **first**; if false → `return null` (prevents unverified-account enumeration).
  6. If `!user.isVerified` → `throw new Error("Please verify your account before signing in")`.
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
- Pure JavaScript fixed-window counter in a module-level `Map` capped at `MAX_STORE_ENTRIES = 10_000`.
- `getClientIp(request)`: reads first IP from `x-forwarded-for`, falls back to `x-real-ip`, then `"unknown"`.
- `checkRateLimit(key, { limit, windowMs })`: prunes expired entries (and evicts oldest insertion-order keys if still full), returns `{ allowed, remaining, resetAt, retryAfterSeconds }`.

### 5.3 `src/lib/utils.ts`
- `cn(...inputs)`: merges Tailwind classes with `clsx` + `tailwind-merge`.
- `escapeRegex(value)`: escapes regex metacharacters (`[.*+?^${}()|[\]\\]`) for safe case-insensitive username queries across `sign-up`, `check-username-unique`, `verify-code`, `send-message`, and NextAuth `options.ts`.

### 5.4 `src/lib/nodemailer.ts`
- `getTransporter()` checks `process.env.EMAIL_USER` and `process.env.EMAIL_PASS` lazily at send time and returns a Gmail SMTP Nodemailer transporter.

### 5.5 `src/helpers/sendVerificationEmail.ts`
- `escapeHtml(value)` escapes `&`, `<`, `>`, `"`, `'`.
- Interpolates escaped `username` and `verifyCode` into the HTML email template, with plain-text fallback and dynamic copyright year.
- Returns `ApiResponse`; logs only `emailError.message` on failure (never OTP or recipient email).

---

## 6. API Endpoint Contracts

All standard JSON responses follow `ApiResponse` (`{ success: boolean; message: string; isAcceptingMessages?: boolean; messages?: Message[] }`), except `suggest-messages` (stream / `{ error }`) and NextAuth's own endpoints. All API routes run on the **Node.js runtime**.

### Rate Limit Summary
| Endpoint | Key | Limit | Window |
| --- | --- | :---: | :---: |
| `POST /api/sign-up` | `sign-up:<ip>` | 5 | 15 min |
| `POST /api/verify-code` | `verify-code:<ip>` | 10 | 15 min (+ DB 5-fail lockout / 15 min) |
| `POST /api/send-message` | `send-message:<ip>` | 15 | 1 min |
| `POST /api/suggest-messages` | `suggest-messages:<ip>` | 10 | 1 min |

### Endpoint Details

| Endpoint | Method | Auth | Inputs | Key Logic & Status Codes |
| --- | :---: | :---: | --- | --- |
| `/api/auth/[...nextauth]` | GET / POST | Public | NextAuth params / credentials | Delegates to `NextAuth(authOptions)`. |
| `/api/check-username-unique` | GET | Public | Query: `username` | Validates with `usernameValidation` **before** `dbConnect()`. Case-insensitive lookup via `escapeRegex`. Treats verified **or** unexpired unverified users as taken. `200` unique, `400` invalid query, `409` taken, `500` server error. |
| `/api/sign-up` | POST | Public | Body: `{ username, email, password }` | Rate limit → safe JSON → `signUpSchema` → normalize `username.trim()`, `email.trim().toLowerCase()`. Case-insensitive username lookup via `escapeRegex`. Blocks verified username/email (`409`) and active unverified username owned by another email (`409`). Validates existing email (verified `409`, locked `429`) **before** deleting any expired unverified username owner. Generates CSPRNG OTP (`crypto.randomInt(100000, 1000000)`, +1h expiry), hashes password (bcrypt cost 10). Snapshots existing unverified user fields before overwrite. On email failure (`500`): deletes new user or restores previous unverified state. Handles Mongo `11000` (`409`). Returns `201`. |
| `/api/verify-code` | POST | Public | Body: `{ username, code }` | Rate limit → safe JSON → `verifySchema` + `username` → safe `decodeURIComponent`. Case-insensitive lookup via `escapeRegex`. Checks user exists (`404`), not verified (`400`), not locked (`429`), OTP present & unexpired (`400`). Compares OTP with `crypto.timingSafeEqual`. On mismatch increments `verifyAttempts`; on 5th fail clears OTP & locks for 15m (`429`). On match verifies account & clears OTP fields (`200`). |
| `/api/send-message` | POST | Public | Body: `{ username, content }` | Rate limit → safe JSON → `messageSchema` + `username`. Case-insensitive lookup via shared `escapeRegex` + requires `isVerified: true`. Checks user exists (`404`) and `isAcceptingMessages` (`403`). Atomically pushes raw trimmed text via `$push` (`201`). |
| `/api/get-messages` | GET | Session | Cookie session | Checks `session.user._id` (`401`) and `isValidObjectId` (`400`). Queries `.lean()`, sorts newest first by `createdAt`, serializes to `Message[]`. `404` if user missing, `200` with `messages`. |
| `/api/accept-messages` | GET | Session | Cookie session | Checks auth (`401`) and `isValidObjectId` (`400`). Returns `isAcceptingMessages` (`200` / `404`). Wrapped in `try/catch` (`500`). |
| `/api/accept-messages` | POST | Session | Body: `{ acceptMessages: boolean }` | Checks auth (`401`), `isValidObjectId` (`400`), safe JSON (`400`), `AcceptMessageSchema` (`400`). Updates user and returns updated `isAcceptingMessages` (`200` / `404`). Wrapped in `try/catch` (`500`). |
| `/api/delete-message/[messageid]` | DELETE | Session | Param: `messageid` | Checks auth (`401`) and `isValidObjectId(user._id)` (`400`) **before** `dbConnect()`. Validates `isValidObjectId(messageid)` (`400`). Atomic `$pull` scoped to `user._id`. Returns `404` if `modifiedCount === 0`, `200` on delete, `500` on error. |
| `/api/suggest-messages` | POST | Public | None | Rate limit (`429`). Checks `GROQ_API_KEY` (`503`). Streams `llama-3.1-8b-instant` completions (`max_tokens: 400`) on Node.js runtime as `text/plain; charset=utf-8` with `Cache-Control: no-cache` and `controller.error(err)` on stream failure. |

---

## 7. Frontend Architecture & State

Theme: flat **neutral light gray** canvas (`oklch(0.935 0.004 250)`), crisp white `bg-card` surfaces, and solid **dark forest-green** primary accent (`oklch(0.42 0.12 152)`), zero gradients, global `cursor: pointer` on enabled buttons/switches, and light-theme toast notifications mounted solely in `src/app/layout.tsx`.

| File / Route | Type | State & Implementation Details |
| --- | :---: | --- |
| `layout.tsx` | Server | `flex-col min-h-screen` wrapper, `<AuthProvider>`, `<Navbar />`, `{children}`, bold single-row `<footer>` with `© {year} AnonBox` + `Made by Pratham Verma` (`https://pratham-portfolio-sooty.vercel.app/`), single `<ToastContainer theme="light" />`. |
| `error.tsx` / `not-found.tsx` | Client / Server | Global error boundary (retry + home) and custom 404 page using theme tokens. |
| `dashboard/loading.tsx` | Server | Centered primary-colored spinner for dashboard route transitions. |
| `/` (`page.tsx`) | Client | Single-screen hero + session-aware CTAs + Embla Carousel (`useState(() => Autoplay({ delay: 2500 }))`) showing static `src/messages.json`. |
| `/sign-up` | Client | `react-hook-form` + `signUpSchema`; live debounced (300ms) username check with `AbortController`, raw regex check (catches trailing spaces), boolean `isUsernameAvailable`, clear placeholders, encoded redirect to `/verify/<username>`. |
| `/verify/[username]` | Client | `react-hook-form` + `verifySchema`; safe `decodeURIComponent`, numeric OTP input (`maxLength={6}`, `autoComplete="one-time-code"`), loading lock, **Sign up again** link. |
| `/sign-in` | Client | `react-hook-form` + `signInSchema`; `isSubmitting` lock, `try/catch`, checks `result?.ok`, trims identifier, clear placeholders. |
| `/dashboard` | Client | `useSession` (effect keyed on `session?.user?._id`), `defaultValues: { acceptMessages: false }`, controlled Radix `<Switch>` (no `register()`), `status === 'loading'` spinner, `try/catch` clipboard copy with `readOnly` encoded link input, refresh button with `aria-label` + disabled lock. |
| `/u/[username]` | Client | `react-hook-form` + `messageSchema`; safe `decodeURIComponent`, checks `res.ok && res.body` on `/api/suggest-messages`, streaming `TextDecoder({ stream: true })`, wrapped suggestion buttons (`whitespace-normal h-auto`), `{ shouldValidate: true }` autofill, clear character-range placeholder. |
| `Navbar.tsx` | Client | Compact single-row white bar, `<Link href="/">` logo, grouped Dashboard + Logout (`callbackUrl: '/'`) when signed in, Sign Up + Login when signed out. |
| `MessageCard.tsx` | Client | Theme-aligned card, `break-words min-w-0`, controlled Radix `AlertDialog` (`event.preventDefault()` keeps modal open until `DELETE` succeeds with `isDeleting` lock/spinner), `aria-label="Delete message"`. |
| `ui/carousel.tsx` | Client | Defers initial `onSelect(api)` with `requestAnimationFrame` and cleans up both `reInit` and `select` listeners. |
| `ui/button.tsx` | Client | Includes `cursor-pointer` on button variants. |

---

## 8. Error Handling Matrix

| Failure Scenario | Layer | Behavior |
| --- | --- | --- |
| Malformed JSON request body | `sign-up`, `verify-code`, `send-message`, `accept-messages` | Caught locally → `400 { success: false, message: "Invalid JSON body" }` |
| Schema validation error | All write APIs + `check-username-unique` | `safeParse` → `400` with joined `error.issues` messages |
| Invalid Mongo `ObjectId` | `get-messages`, `accept-messages`, `delete-message` | `mongoose.isValidObjectId` on `user._id` / `messageid` → `400` |
| Duplicate username/email race | `sign-up` | Catches Mongo error `code === 11000` → `409 Conflict` |
| Email failure on sign-up | `sign-up` | Deletes new user **or** restores previous unverified user fields → `500` |
| Wrong password on unverified user | `options.ts` | Checked before `isVerified` → returns generic `CredentialsSignin` (no enumeration) |
| Malformed URL-encoded username | `verify-code`, verify/sender pages | `decodeURIComponent` wrapped in `try/catch` → `400` / safe fallback |
| Regex injection / ReDoS | `sign-up`, `verify-code`, `check-username-unique`, `send-message`, `options.ts` | Shared `escapeRegex()` (`src/lib/utils.ts`) neutralizes metacharacters |
| Brute-force OTP guessing | `verify-code` | IP rate limit + DB lockout after 5 fails (`429` + `Retry-After`) |
| Missing `MONGODB_URI` / DB outage | `dbConnect.ts` | Throws cleanly (no `process.exit(1)`) → routes return `500` |
| Missing `EMAIL_USER` / `EMAIL_PASS` | `nodemailer.ts` | Throws inside `getTransporter()` → caught by `sendVerificationEmail` → `500` |
| Missing `GROQ_API_KEY` | `suggest-messages` | Returns `503 { error: "AI suggestions are not configured" }` |
| Mid-stream Groq error | `suggest-messages` | `controller.error(err)` cleanly terminates `ReadableStream` |

---

## 9. Concurrency, Performance & Verification

- **Atomic Mutations:** `send-message` uses `$push` and `delete-message` uses `$pull` via `UserModel.updateOne`, avoiding read-modify-write races on the `messages` array.
- **Minimal Projections:** `send-message` projects `{ _id: 1, isAcceptingMessages: 1 }`; `check-username-unique` projects `{ isVerified: 1, verifyCodeExpiry: 1 }`; `get-messages` uses `.lean()` with `"messages"` projection.
- **Cold-Start Safety:** `dbConnect()` shares a single in-flight connection promise across concurrent requests hitting a cold lambda.
- **Verified Checks:**
  - `npm run typecheck` (`tsc --noEmit`): **0 errors**
  - `npm run lint` (`eslint`): **0 errors** *(2 harmless React Hook Form `watch()` warnings)*
  - `next build --webpack`: **PASS — 0 errors, 0 warnings, 14/14 static pages generated**
