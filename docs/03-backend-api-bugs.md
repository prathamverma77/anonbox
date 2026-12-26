# 03 — Backend API & Database Bugs

> **Status: ✅ Resolved.** All backend, schema, model, email, and API route fixes (`DB-01` through `API-09`) are implemented and verified. Subsequent follow-ups also added shared `escapeRegex()` in `src/lib/utils.ts` for consistent case-insensitive username matching, rollback on email failure for existing unverified accounts, password-first auth checking, `user._id` `ObjectId` validation in `delete-message`, and Node.js runtime streaming for `suggest-messages`. *(Adding a required `usernameLower` field in `User.ts` remains intentionally deferred until a DB backfill migration is needed.)*

Complete file-by-file breakdown of every backend file, with ready-to-paste fixes.

---

## DB-01 `src/lib/dbConnect.ts`

### Bugs
- **Line 23:** Calls `process.exit(1)` on error — crashes the entire Next.js server process.
- **Line 7:** Module-level `const connection = {}` is reset on Next.js HMR reloads in dev, leaking MongoDB connections.
- **Line 16:** Passes `process.env.MONGODB_URI || ''` with no check if the env var is missing.
- Doesn't cache the in-flight connection promise (concurrent cold-start requests can open duplicate connections).

### Fix
```ts
import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Please define the MONGODB_URI environment variable");
}

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache ?? {
  conn: null,
  promise: null,
};
global.mongooseCache = cached;

export default async function dbConnect(): Promise<typeof mongoose> {
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI!, {
      bufferCommands: false,
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}
```

---

## DB-02 `src/model/User.ts`

### Bugs
- `email` has no `lowercase: true` or `trim: true` — `User@gmail.com` and `user@gmail.com` are treated as different emails.
- Email regex `/.+\@.+\..+/` is overly weak (matches `"a@b.c"` or strings with spaces).
- `Message` interface extends Mongoose `Document`, which causes TS errors when pushing plain `{ content, createdAt }` objects.
- `User.verifyCode` / `verifyCodeExpiry` have no attempt tracking (`verifyAttempts`) or TTL cleanup for stale unverified users.
- `username` uniqueness is case-sensitive — `Alice` and `alice` can both exist!
- Remember: `src/model/User.ts` currently has uncommitted cleanup removing old comments.

### Recommended Improvements
- Add `lowercase: true, trim: true` to `email`.
- Use a stricter email regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`.
- Add `maxlength: 500` on `MessageSchema.content`.
- Add `verifyAttempts: { type: Number, default: 0 }` and `verifyCodeLockUntil: { type: Date, required: false }`.
- Consider adding a `usernameLower: { type: String, required: true, unique: true, lowercase: true, trim: true }` field (or case-insensitive unique index collation) and avoid `extends Document` on subdocument types where plain objects are pushed.

---

## LIB-01 `src/lib/nodemailer.ts`

### Bugs
- No check that `EMAIL_USER` and `EMAIL_PASS` are defined before creating the transporter.

### Fix
```ts
import nodemailer from "nodemailer";

export function getTransporter() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;

  if (!user || !pass) {
    throw new Error("EMAIL_USER and EMAIL_PASS must be configured");
  }

  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
}
```
*(Reminder: Gmail requires a 16-character **App Password**, not your normal account password.)*

---

## HLP-01 `src/helpers/sendVerificationEmail.ts`

### Bugs
- **Line 34:** Logs the plaintext OTP verification code (`console.log('🔑 Verification code:', verifyCode)`).
- **Line 60:** Raw `${username}` interpolated into HTML template (HTML injection risk).
- **Lines 90, 113:** Hardcoded `© 2025 AnonBox`.
- **Lines 1–24:** Dead commented-out Resend code.

### Fix
- Remove OTP logging.
- Escape `username` and `verifyCode` with `escapeHtml(...)` (or render `emails/VerificationEmail.tsx` via `@react-email/render`).
- Use `new Date().getFullYear()` for the copyright year.
- Delete commented-out Resend block.

---

## SCH-01 `src/schemas/*`

| File | Bug | Fix |
| --- | --- | --- |
| `src/schemas/singInSchema.ts` | Filename typo (`singIn` instead of `signIn`). Empty strings pass (`z.string()` with no `.min(1)`). | Rename to `signInSchema.ts`, update import in `src/app/(auth)/sign-in/page.tsx`, and use `z.string().trim().min(1, '...')`. |
| `src/schemas/messageSchema.ts` | Typo: `'charectors'`. Conflicts with backend `send-message` (`min(1).max(500)` vs `min(10).max(300)`). | Fix spelling to `'characters'` and import this single schema on **both** frontend and backend. |
| `src/schemas/signUpSchema.ts` | Typos: `'atleast'`, `'charecters'`, `'charecter'`. Uses Zod v4-deprecated `z.string().email()`. | Fix spelling and use `z.email({ message: 'Invalid email address' })`. |
| `src/schemas/verifySchema.ts` | Accepts any 6 characters (e.g. `"abcdef"`), not just 6 digits. | Add `.regex(/^\d{6}$/, 'Verification code must contain only digits')`. |
| `src/schemas/acceptMessageSchema.ts` | Not imported by `api/accept-messages/route.ts` (schema duplicated). | Import `AcceptMessageSchema` in the API route. |

---

## API-01 `src/app/api/auth/[...nextauth]/options.ts`

### Bugs
- **Lines 70, 80:** Writes `isVerified`, while `next-auth.d.ts` declares `isVerifired`.
- **Lines 24–29:** Login lookup doesn't normalize `identifier` (`trim()` / lowercase email).
- **Lines 35–37:** Returns `null` when `!user.isVerified` — user sees `"Incorrect username or password"` instead of a prompt to verify their email.
- **Lines 57–60:** `catch (error) { return null; }` swallows database outages and disguises them as invalid credentials.
- **Lines 65–74:** `jwt` callback never refreshes `isAcceptingMessages` on session update (`trigger === 'update'`).
- **Lines 17–20:** Doesn't validate with `signInSchema`.

### Fix (key changes)
```ts
const identifier = credentials.identifier.trim();
const user = await UserModel.findOne({
  $or: [
    { email: identifier.toLowerCase() },
    { username: identifier },
  ],
});

if (!user) return null;
if (!user.isVerified) {
  throw new Error("Please verify your account before signing in");
}

const isPasswordCorrect = await bcrypt.compare(
  credentials.password,
  user.password
);
if (!isPasswordCorrect) return null;
```
Also handle `trigger === "update"` in `callbacks.jwt`:
```ts
async jwt({ token, user, trigger, session }) {
  if (user) {
    token._id = user.id;
    token.username = user.username;
    token.isVerified = user.isVerified;
    token.isAcceptingMessages = user.isAcceptingMessages;
  }
  if (trigger === "update" && typeof session?.isAcceptingMessages === "boolean") {
    token.isAcceptingMessages = session.isAcceptingMessages;
  }
  return token;
}
```
And don't swallow non-auth DB errors silently — log them clearly or let NextAuth surface an error distinct from wrong password.

---

## API-02 `src/app/api/sign-up/route.ts`

### Bugs
1. **No Zod validation** (`signUpSchema` is only in commented-out code).
2. **`Math.random()` OTP** instead of `crypto.randomInt(100000, 1000000)`.
3. **Email/username not normalized** (`toLowerCase().trim()` on email, `trim()` on username).
4. **Unverified user edge cases:**
   - Re-signing up with same email & new username doesn't update `username` → `/verify/[newUsername]` returns 404.
   - New email reusing an unverified user's username hits MongoDB `E11000` (500).
5. **Orphaned DB row on email failure:** If `sendVerificationEmail()` fails, the newly created user remains stuck in DB.
6. **115 lines of commented-out duplicate code** (lines 100–215).
7. `await dbConnect()` is outside `try/catch`.

### Fix
```ts
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { NextResponse } from "next/server";
import { signUpSchema } from "@/schemas/signUpSchema";
import { sendVerificationEmail } from "@/helpers/sendVerificationEmail";

export async function POST(request: Request) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON body" },
        { status: 400 }
      );
    }

    const parsed = signUpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues.map((i) => i.message).join(", "),
        },
        { status: 400 }
      );
    }

    const username = parsed.data.username.trim();
    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;

    await dbConnect();

    const existingUserByUsername = await UserModel.findOne({ username });
    if (existingUserByUsername) {
      if (existingUserByUsername.isVerified) {
        return NextResponse.json(
          { success: false, message: "Username is already taken" },
          { status: 409 }
        );
      }
      if (existingUserByUsername.email !== email) {
        const isExpired =
          !existingUserByUsername.verifyCodeExpiry ||
          existingUserByUsername.verifyCodeExpiry < new Date();
        if (!isExpired) {
          return NextResponse.json(
            { success: false, message: "Username is temporarily unavailable" },
            { status: 409 }
          );
        }
        await UserModel.deleteOne({ _id: existingUserByUsername._id });
      }
    }

    const verifyCode = crypto.randomInt(100000, 1000000).toString();
    const verifyCodeExpiry = new Date(Date.now() + 60 * 60 * 1000);
    const hashedPassword = await bcrypt.hash(password, 10);

    const existingUserByEmail = await UserModel.findOne({ email });
    let user;
    let isNewUser = false;

    if (existingUserByEmail) {
      if (existingUserByEmail.isVerified) {
        return NextResponse.json(
          { success: false, message: "User already exists with this email" },
          { status: 409 }
        );
      }
      existingUserByEmail.username = username;
      existingUserByEmail.password = hashedPassword;
      existingUserByEmail.verifyCode = verifyCode;
      existingUserByEmail.verifyCodeExpiry = verifyCodeExpiry;
      user = await existingUserByEmail.save();
    } else {
      isNewUser = true;
      user = await UserModel.create({
        username,
        email,
        password: hashedPassword,
        verifyCode,
        verifyCodeExpiry,
        isVerified: false,
        isAcceptingMessages: true,
        messages: [],
      });
    }

    const emailResponse = await sendVerificationEmail(
      email,
      username,
      verifyCode
    );

    if (!emailResponse.success) {
      if (isNewUser) {
        await UserModel.deleteOne({ _id: user._id });
      }
      return NextResponse.json(
        { success: false, message: emailResponse.message },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: "User registered successfully. Please verify your account.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error registering user:", error);
    return NextResponse.json(
      { success: false, message: "Error registering user" },
      { status: 500 }
    );
  }
}
```

---

## API-03 `src/app/api/verify-code/route.ts`

### Bugs
1. **Lines 169–256:** Logs request body, email, DB `verifyCode`, and expiry to stdout.
2. **Line 188:** Does not call `decodeURIComponent(username)`.
3. **Lines 161–164:** Duplicates `verifySchema` instead of importing from `@/schemas/verifySchema`.
4. **Line 219:** No `if (!user.verifyCode)` guard — `String(undefined)` evaluates to `"undefined"`.
5. **No brute-force attempt limit** or `crypto.timingSafeEqual`.
6. **Lines 1–156:** Large blocks of commented-out old implementations.

### Fix
- Import `verifySchema` from `@/schemas/verifySchema` and extend with `username: z.string().trim().min(1)`.
- Decode `username` safely with `decodeURIComponent` (wrapped in `try/catch` for malformed `%` sequences).
- Guard `if (!user.verifyCode || !user.verifyCodeExpiry)` and return `400`.
- Compare codes with `crypto.timingSafeEqual(Buffer.from(dbCode), Buffer.from(receivedCode))` (after confirming equal byte lengths).
- Remove all debug `console.log` statements and commented-out code.
- Add `verifyAttempts` limit (e.g., max 5 tries, then clear `verifyCode`).

---

## API-04 `src/app/api/check-username-unique/route.ts`

### Bugs
1. **Line 5:** Unused `import { clearScreenDown } from "readline";`.
2. **Line 13:** Calls `await dbConnect()` **before** validating query params and **outside** `try/catch`.
3. **Line 24:** Uses Zod v4-deprecated `result.error.format()`.
4. **Line 18:** `searchParams.get('username')` returns `null` when missing — fails with generic type error instead of clear message.
5. **Line 35:** Only queries `{ username, isVerified: true }`. Unverified users in DB make this return `"Username is unique"`, then `sign-up` fails with E11000!
6. **Typos:** `'Username is alreay taken'`, `'Error checking usename'`.
7. **Line 22:** Leftover `console.log(result)`.
8. **Lines 61–134:** Commented-out duplicate code.

### Fix
```ts
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import { NextResponse } from "next/server";
import { z } from "zod";
import { usernameValidation } from "@/schemas/signUpSchema";

const UsernameQuerySchema = z.object({
  username: usernameValidation,
});

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const queryParam = {
      username: searchParams.get("username") ?? "",
    };

    const result = UsernameQuerySchema.safeParse(queryParam);
    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            result.error.issues.map((i) => i.message).join(", ") ||
            "Invalid query parameters",
        },
        { status: 400 }
      );
    }

    await dbConnect();

    const { username } = result.data;
    const existingUser = await UserModel.findOne({ username });

    if (existingUser) {
      const isActive =
        existingUser.isVerified ||
        (existingUser.verifyCodeExpiry &&
          existingUser.verifyCodeExpiry > new Date());
      if (isActive) {
        return NextResponse.json(
          { success: false, message: "Username is already taken" },
          { status: 409 }
        );
      }
    }

    return NextResponse.json(
      { success: true, message: "Username is unique" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error checking username:", error);
    return NextResponse.json(
      { success: false, message: "Error checking username" },
      { status: 500 }
    );
  }
}
```

---

## API-05 `src/app/api/accept-messages/route.ts`

### Bugs
1. **No `try/catch`** in either `POST` or `GET` — malformed JSON or DB failure returns an unhandled HTML 500 error instead of JSON.
2. Duplicates `acceptSchema` instead of importing `AcceptMessageSchema` from `@/schemas/acceptMessageSchema`.
3. Lines 1–104 are commented-out old code.

### Fix
Wrap both handlers in `try/catch` (handle invalid JSON body with `400`, DB errors with `500`), import `AcceptMessageSchema` from `@/schemas/acceptMessageSchema`, and delete the commented-out block.

---

## API-06 `src/app/api/get-messages/route.ts`

### Bugs
1. **Line 56:** Unused `request: Request` parameter.
2. No `mongoose.isValidObjectId(session.user._id)` check before `findById`.
3. Lines 1–48 are commented-out old `$unwind` aggregation code *(good fix removing `$unwind`, since it returned 404 for users with 0 messages)*.
4. Returns raw Mongoose `.lean()` subdocuments (`ObjectId` + `Date`) instead of cleanly typed `{ _id: string; content: string; createdAt: string }` objects.

### Fix
- Remove unused `request` param and commented-out code.
- Check `if (!mongoose.isValidObjectId(session.user._id))` → `400`.
- Serialize each message cleanly (`_id: String(m._id)`, `createdAt: new Date(m.createdAt).toISOString()`).

---

## API-07 `src/app/api/send-message/route.ts`

### Bugs
1. **CRITICAL — Regex injection & ReDoS** (lines 79–81): `new RegExp(\`^${username}$\`, "i")`.
2. **Schema mismatch:** inline schema allows `min(1).max(500)`, while `src/schemas/messageSchema.ts` (used on frontend) enforces `min(10).max(300)`.
3. **No `isVerified: true` check:** allows sending messages to unverified accounts.
4. **Corrupts message text:** `sanitize()` replaces `<` and `>` with `&lt;` / `&gt;` even though React escapes JSX automatically.
5. **TS error:** `user.messages.push({ content, createdAt: new Date() })` fails strict TS when `Message extends Document`.
6. **Status code:** Returns `409 Conflict` when not accepting messages (`403 Forbidden` is more conventional).
7. **No rate limiting** on public anonymous POST endpoint.
8. Lines 1–44 are commented-out old code.

### Fix
- Escape regex metacharacters with `escapeRegex(username)` (and filter `isVerified: true`).
- Import `messageSchema` from `@/schemas/messageSchema` and extend with `username: z.string().trim().min(1)`.
- Remove `sanitize()` and store `parsed.data.content.trim()` directly.
- Return `403` when `!user.isAcceptingMessages`.
- Use `$push` via `UserModel.updateOne(...)` (also avoids full-document race conditions and Mongoose `Document` push typing errors!).

```ts
await UserModel.updateOne(
  { _id: user._id },
  { $push: { messages: { content, createdAt: new Date() } } }
);
```

---

## API-08 `src/app/api/delete-message/[messageid]/route.ts`

### Bugs
1. **Line 38:** Missing `mongoose.isValidObjectId(messageid)` check — malformed IDs throw `BSONError` and return `500` instead of `400`.
2. **Line 19:** Calls `await dbConnect()` **before** checking session auth.
3. **Line 22:** `const _user: User = session?.user;` fails strict TS.
4. **Lines 12–59:** Excessive emoji debug logs in production.

### Fix
```ts
import UserModel from "@/model/User";
import { getServerSession } from "next-auth";
import dbConnect from "@/lib/dbConnect";
import { authOptions } from "../../auth/[...nextauth]/options";
import mongoose from "mongoose";
import { NextResponse } from "next/server";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ messageid: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?._id) {
    return NextResponse.json(
      { success: false, message: "Not authenticated" },
      { status: 401 }
    );
  }

  const { messageid } = await context.params;
  if (!mongoose.isValidObjectId(messageid)) {
    return NextResponse.json(
      { success: false, message: "Invalid message ID" },
      { status: 400 }
    );
  }

  try {
    await dbConnect();

    const updateResult = await UserModel.updateOne(
      { _id: session.user._id },
      { $pull: { messages: { _id: new mongoose.Types.ObjectId(messageid) } } }
    );

    if (updateResult.modifiedCount === 0) {
      return NextResponse.json(
        { success: false, message: "Message not found or already deleted" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { success: true, message: "Message deleted" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error deleting message:", error);
    return NextResponse.json(
      { success: false, message: "Error deleting message" },
      { status: 500 }
    );
  }
}
```

---

## API-09 `src/app/api/suggest-messages/route.ts`

### Bugs
1. **Line 4:** Creates `new Groq({ apiKey: process.env.GROQ_API_KEY })` at module load with no check for missing API key.
2. **Lines 23–29:** No `try/catch` inside `ReadableStream.start()` — mid-stream errors leave the stream hanging or uncaught instead of calling `controller.error(err)`.
3. **Line 34:** Missing `charset=utf-8` on `'Content-Type': 'text/plain; charset=utf-8'`.
4. **Line 10:** Unused `req: Request` parameter; no abort signal handling (`req.signal`).
5. **No rate limiting** on public AI endpoint.
6. Verify `export const runtime = 'edge'` works cleanly with `groq-sdk` v0.37 on Next.js 16 (drop it if build warns/fails).

### Fix
```ts
import Groq from "groq-sdk";
import { NextResponse } from "next/server";

export async function POST() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "AI suggestions are not configured" },
      { status: 503 }
    );
  }

  try {
    const groq = new Groq({ apiKey });
    const prompt =
      "Create a list of three open-ended and engaging questions formatted as a single string. Each question should be separated by '||'. These questions are for an anonymous social messaging platform, like Qooh.me, and should be suitable for a diverse audience. Avoid personal or sensitive topics, focusing instead on universal themes that encourage friendly interaction.";

    const response = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      messages: [{ role: "user", content: prompt }],
      max_tokens: 400,
      stream: true,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of response) {
            const text = chunk.choices[0]?.delta?.content || "";
            if (text) controller.enqueue(encoder.encode(text));
          }
          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    });
  } catch (error) {
    console.error("Error generating suggestions:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
```
