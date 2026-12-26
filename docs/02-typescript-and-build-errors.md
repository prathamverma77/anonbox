# 02 — TypeScript, Build & Dependency Errors

> **Status: ✅ Resolved.** All TypeScript, config, proxy, Zod v4, and unused-dependency fixes have been applied, packages updated (`next@16.5.3`, `react@19.3.1`, `eslint-config-next@16.5.3`), and `export const runtime = "edge";` removed from `/api/suggest-messages` (deprecated in Next.js 16.5.3). Verified with `npm run typecheck` (0 errors), `npm run lint` (0 errors, 2 harmless RHF `watch()` warnings), and `next build --webpack` (0 errors, 0 warnings).

> *Original audit note:* Because `node_modules/` was missing during the audit, these issues were identified via static inspection against the exact dependency versions in `package.json`.

---

## TS-01 [CRITICAL] `isVerifired` Typo & Missing `DefaultSession` Import

- **File:** `src/types/next-auth.d.ts` (lines 1–27)
- **Bugs:**
  1. `DefaultSession` is referenced on line 16 but **never imported**.
  2. `isVerifired` (typo) appears in both `Session.user` (line 13) and `JWT` (line 23), while `User` (line 6) and `src/app/api/auth/[...nextauth]/options.ts` (lines 70, 80) correctly use `isVerified`.
- **Fix — replace entire file:**
  ```ts
  import "next-auth";
  import { DefaultSession } from "next-auth";
  import "next-auth/jwt";

  declare module "next-auth" {
    interface User {
      _id?: string;
      isVerified?: boolean;
      isAcceptingMessages?: boolean;
      username?: string;
    }

    interface Session {
      user: {
        _id?: string;
        isVerified?: boolean;
        isAcceptingMessages?: boolean;
        username?: string;
      } & DefaultSession["user"];
    }
  }

  declare module "next-auth/jwt" {
    interface JWT {
      _id?: string;
      isVerified?: boolean;
      isAcceptingMessages?: boolean;
      username?: string;
    }
  }
  ```

---

## CFG-01 [CRITICAL] `next.config.ts` Masks Errors & Uses Removed Next.js 16 Option

- **File:** `next.config.ts` (lines 12–19)
- **Current code:**
  ```ts
  const nextConfig: NextConfig = {
    typescript: {
      ignoreBuildErrors: true,
    },
    eslint: {
      ignoreDuringBuilds: true,
    },
  };
  ```
- **Bugs:**
  1. `typescript.ignoreBuildErrors: true` hides real compile errors during `next build`.
  2. `eslint` configuration in `next.config.ts` was **removed in Next.js 16** (`"next": "16.1.1"`). Next.js 16 rejects or warns on this key and fails strict `NextConfig` typing.
- **Fix:**
  ```ts
  import type { NextConfig } from "next";

  const nextConfig: NextConfig = {
    async headers() {
      return [
        {
          source: "/(.*)",
          headers: [
            { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "X-Frame-Options", value: "DENY" },
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          ],
        },
      ];
    },
  };

  export default nextConfig;
  ```

---

## TS-02 [HIGH] Strict TS Errors Hidden by `ignoreBuildErrors: true`

| File | Line | Issue | Fix |
| --- | :---: | --- | --- |
| `src/app/api/send-message/route.ts` | 97–100 | `user.messages.push({ content, createdAt: new Date() })` — `Message extends Document`, so pushing a plain object fails strict TS | Type subdocument separately (`IMessage` plain interface) or cast `as Message` (better: use `Types.DocumentArray<Message>` or plain schema type) |
| `src/app/api/delete-message/[messageid]/route.ts` | 22 | `const _user: User = session?.user;` — `session?.user` may be `undefined` | Check `if (!session?.user)` first, then assign `const user = session.user;` |
| `src/components/Navbar.tsx` | 11 | `const user: User = session?.user;` — `session?.user` may be `undefined` | Use `const user = session?.user as User | undefined;` and guard with `if (user)` / `user ?` |
| `src/app/dashboard/page.tsx` | 43 | `setValue('acceptMessages', response.data.isAcceptingMessages)` — `isAcceptingMessages` is optional (`boolean \| undefined`) | Pass `Boolean(response.data.isAcceptingMessages)` or `response.data.isAcceptingMessages ?? false` |
| `src/app/dashboard/page.tsx` | 109 | `session.user as User` — safe after `if (!session?.user)` guard, but `username` is `string \| undefined` | Fallback `username ?? ""` or check `if (!session?.user?.username)` |
| `src/app/api/auth/[...nextauth]/options.ts` | 50 | `user._id.toString()` — `user._id` may be typed as `unknown` in Mongoose 9 | Type `User` with `_id: mongoose.Types.ObjectId` or use `String(user._id)` |
| `src/app/api/get-messages/route.ts` | 81 | `.lean()` returns plain objects with `ObjectId`/`Date`, matching `Message` type only at JSON runtime | Type DTO explicitly or map `_id: String(m._id)` and `createdAt: new Date(m.createdAt).toISOString()` |

---

## CFG-02 [HIGH] Next.js 16 Migration: `src/middleware.ts` → `src/proxy.ts`

- **File:** `src/middleware.ts`
- **Issue:** In Next.js 16 (`"next": "16.1.1"`), the `middleware.ts` file convention is **deprecated** in favor of `src/proxy.ts` exporting `proxy(request: NextRequest)` (runs on Node.js runtime by default).
- **Fix:** Rename `src/middleware.ts` to `src/proxy.ts` and rename the exported function:
  ```ts
  import { NextRequest, NextResponse } from "next/server";
  import { getToken } from "next-auth/jwt";

  export const config = {
    matcher: ["/dashboard/:path*", "/sign-in", "/sign-up", "/verify/:path*"],
  };

  export async function proxy(request: NextRequest) {
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET,
    });

    const { pathname } = request.nextUrl;

    if (
      token &&
      (pathname.startsWith("/sign-in") ||
        pathname.startsWith("/sign-up") ||
        pathname.startsWith("/verify"))
    ) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    if (!token && pathname.startsWith("/dashboard")) {
      return NextResponse.redirect(new URL("/sign-in", request.url));
    }

    return NextResponse.next();
  }
  ```

---

## TS-03 [MEDIUM] Zod v4 Deprecations (`"zod": "^4.3.5"`)

| File | Line | Deprecated API | Zod v4 Replacement |
| --- | :---: | --- | --- |
| `src/app/api/check-username-unique/route.ts` | 24 | `result.error.format().username?._errors` | `result.error.issues.map((i) => i.message)` |
| `src/schemas/signUpSchema.ts` | 13 | `z.string().email({ message: '...' })` | `z.email({ message: 'Invalid email address' })` |

---

## TS-04 [MEDIUM] `src/app/api/check-username-unique/route.ts` Unused Node Import

- **Line 5:** `import { clearScreenDown } from "readline";`
- **Issue:** Completely unused import that pulls the Node.js `readline` module into the route.
- **Fix:** Delete line 5.

---

## TS-05 [MEDIUM] `src/app/api/auth/[...nextauth]/route.ts` Import Path

- **Line 1:** `import NextAuth from 'next-auth/next';`
- **Fix:** Prefer the standard entry point: `import NextAuth from 'next-auth';`

---

## TS-06 [MEDIUM] Edge Runtime Compatibility in `suggest-messages`

- **File:** `src/app/api/suggest-messages/route.ts` (line 8)
- **Issue:** `export const runtime = 'edge';` with `groq-sdk` v0.37.0. Verify during `npm run build` that `groq-sdk` bundles cleanly for Edge in Next.js 16; if any Node API error occurs, remove `export const runtime = 'edge';` to run on the default Node.js runtime.

---

## DEP-01 [LOW] Unused & Redundant Packages in `package.json`

| Package | Section | Why It's Unused / Redundant |
| --- | --- | --- |
| `@ai-sdk/openai` | `dependencies` | Never imported (route uses `groq-sdk`) |
| `ai` | `dependencies` | Never imported |
| `openai` | `dependencies` | Never imported |
| `resend` | `dependencies` | Only imported in dead `src/lib/resend.ts` |
| `@react-email/components` | `dependencies` | Only imported in dead `emails/VerificationEmail.tsx` |
| `react-email` | `dependencies` | Only for previewing dead email templates |
| `embla-carousel` | `dependencies` | Transitive dependency of `embla-carousel-react` |
| `babel-plugin-react-compiler` | `devDependencies` | `reactCompiler: true` is commented out in `next.config.ts` |

Remove unused packages (if keeping Nodemailer + Groq):
```bash
npm uninstall @ai-sdk/openai ai openai resend @react-email/components react-email embla-carousel babel-plugin-react-compiler
```
*(Or keep `react-email` / `@react-email/components` if you decide to render `emails/VerificationEmail.tsx` with Nodemailer.)*

---

## DEP-02 [LOW] `next-auth` v4 with Next.js 16 + React 19

- `"next-auth": "^4.24.13"` works in Pages/App Router with `getServerSession(authOptions)`, though it is in maintenance mode (NextAuth v5 / Auth.js is the Next.js 15/16 target). If you see peer-dependency warnings during `npm install`, use the existing `package-lock.json` (`npm ci`) or plan a future upgrade to Auth.js v5.
