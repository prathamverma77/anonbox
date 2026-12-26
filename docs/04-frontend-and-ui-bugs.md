# 04 — Frontend & UI Bugs

> **Status: ✅ Resolved.** All items (`UI-01` through `UI-11`) are implemented and verified. In addition, the UI was updated to a compact, single-screen **neutral light gray & dark forest-green** flat palette (zero gradients), with global `cursor: pointer` on enabled buttons/switches, relevant input placeholders, a bold global footer linking to `https://pratham-portfolio-sooty.vercel.app/`, lazy `useState` autoplay initialization, `requestAnimationFrame` carousel listener init, raw username regex validation (catches trailing spaces), and `session?.user?._id`-scoped dashboard fetching.

Every page, layout, and component bug with exact fixes.

---

## UI-01 [HIGH] Duplicate `<ToastContainer />` Renders Every Toast Twice

- **Already mounted in:** `src/app/layout.tsx` (line 38)
- **Redundantly mounted in:**
  - `src/app/(auth)/sign-in/page.tsx` (line 59)
  - `src/app/(auth)/sign-up/page.tsx` (line 103)
  - `src/app/(auth)/verify/[username]/page.tsx` (line 56)
- **Redundant CSS imports** in those 3 files and `src/app/u/[username]/page.tsx` (line 26).
- **Fix:** Remove `<ToastContainer ... />` and `import 'react-toastify/dist/ReactToastify.css'` from every page — keep them **only** in `src/app/layout.tsx`.

---

## UI-02 [HIGH] `fetchSuggestions()` Ignores HTTP Error Status

- **File:** `src/app/u/[username]/page.tsx` (lines 60–91)
- **Current code:**
  ```ts
  const res = await fetch('/api/suggest-messages', { method: 'POST' });
  if (!res.body) throw new Error('No response body');
  ```
- **Why it's broken:** On HTTP `500`, `/api/suggest-messages` returns a JSON body (`{"error":"An unexpected error occurred"}`). Because `res.body` is still truthy, the page displays the raw JSON string as a **clickable suggested message button**!
- **Additional bugs in same file:**
  - `decoder.decode(value)` misses `{ stream: true }` (can corrupt multi-byte UTF-8 characters split across chunks).
  - Suggestion `<Button variant="outline" className="text-left">` inherits `whitespace-nowrap` from shadcn `Button`, so long AI questions **overflow horizontally out of the card**!
  - `form.setValue('content', msg)` omits `{ shouldValidate: true }` (if an AI question is < 10 chars, user only sees the error after clicking Send).
  - Doesn't call `decodeURIComponent(username)`.
  - Unused catch variable `err`.
  - Waits for entire stream to finish instead of updating suggestions progressively (minor UX).
- **Fix:**
  ```ts
  if (!res.ok || !res.body) {
    throw new Error("Failed to fetch AI suggestions");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let text = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  ```
  And update suggestion button classes:
  ```tsx
  <Button
    key={idx}
    variant="outline"
    className="text-left whitespace-normal h-auto justify-start py-2"
    onClick={() =>
      form.setValue("content", msg, { shouldValidate: true, shouldDirty: true })
    }
  >
    {msg}
  </Button>
  ```

---

## UI-03 [HIGH] Dashboard `<Switch>` Controlled/Uncontrolled & `register()` Bug

- **File:** `src/app/dashboard/page.tsx` (lines 34–39, 146–151)
- **Current code:**
  ```tsx
  const form = useForm({
    resolver: zodResolver(AcceptMessageSchema),
  });
  const { register, watch, setValue } = form;
  const acceptMessages = watch('acceptMessages');
  ...
  <Switch
    {...register('acceptMessages')}
    checked={acceptMessages}
    onCheckedChange={handleSwitchChange}
    disabled={isSwitchLoading}
  />
  ```
- **Why it's broken:**
  1. No `defaultValues: { acceptMessages: false }` — `acceptMessages` starts as `undefined`, triggering Radix/React controlled-vs-uncontrolled warnings.
  2. Spreading `{...register('acceptMessages')}` onto Radix `<Switch>` attaches native `<input>` props (`onChange`, `name`, `ref`) onto a `<button role="switch">`.
  3. No loading lock during `handleSwitchChange` — user can rapid-click and send conflicting POST requests.
  4. `navigator.clipboard.writeText(profileUrl)` is neither awaited nor wrapped in `try/catch` (still displays success toast if clipboard permission is denied or on HTTP).
  5. `profileUrl` doesn't `encodeURIComponent(username)`.
  6. `if (!session?.user) return null;` renders a blank screen while `status === 'loading'`.
  7. Refresh button lacks `disabled={isLoading}` and `aria-label="Refresh messages"`.
  8. Disabled `<input disabled />` prevents users from manually highlighting/copying if clipboard fails — use `readOnly`.
  9. `setValue('acceptMessages', response.data.isAcceptingMessages)` can pass `undefined` under strict TS.
- **Fix:**
  - Set `defaultValues: { acceptMessages: false }`.
  - Remove `{...register('acceptMessages')}` from `<Switch>`; pass `checked={Boolean(acceptMessages)}` and `onCheckedChange={handleSwitchChange}` (and disable switch while toggling).
  - Wrap `navigator.clipboard.writeText` in `async` + `try/catch`.
  - Show a loading indicator when `status === 'loading'`.
  - Use `encodeURIComponent(username ?? '')` in `profileUrl` and `readOnly` on the input.

---

## UI-04 [HIGH] `Navbar.tsx` Broken Logo Link, Missing Dashboard Link & TS Error

- **File:** `src/components/Navbar.tsx`
- **Bugs:**
  1. **Line 16:** `<a href="#">AnonBox</a>` does not navigate to `/`! Use `<Link href="/">AnonBox</Link>`.
  2. **Line 11:** `const user: User = session?.user;` fails strict TS (`undefined` not assignable to `User`).
  3. **No Dashboard link** when logged in, and **no Sign Up link** when logged out.
  4. **Layout bug:** `Welcome, {user.username}` and `<Button>Logout</Button>` are direct children of `justify-between`, pushing `Welcome` to the middle of the navbar instead of grouping it on the right.
  5. `signOut()` doesn't pass `{ callbackUrl: '/' }`.
- **Fix:**
  ```tsx
  'use client';

  import React from 'react';
  import Link from 'next/link';
  import { useSession, signOut } from 'next-auth/react';
  import { Button } from './ui/button';

  function Navbar() {
    const { data: session } = useSession();
    const user = session?.user;

    return (
      <nav className="p-4 md:p-6 shadow-md bg-gray-900 text-white">
        <div className="container mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <Link href="/" className="text-xl font-bold">
            AnonBox
          </Link>

          {user ? (
            <div className="flex flex-col md:flex-row items-center gap-3">
              <span className="text-sm text-gray-200">
                Welcome, {user.username || user.email}
              </span>
              <Link href="/dashboard">
                <Button variant="secondary" className="w-full md:w-auto">
                  Dashboard
                </Button>
              </Link>
              <Button
                onClick={() => signOut({ callbackUrl: '/' })}
                className="w-full md:w-auto bg-slate-100 text-black"
                variant="outline"
              >
                Logout
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/sign-up">
                <Button variant="secondary">Sign Up</Button>
              </Link>
              <Link href="/sign-in">
                <Button className="bg-slate-100 text-black" variant="outline">
                  Login
                </Button>
              </Link>
            </div>
          )}
        </div>
      </nav>
    );
  }

  export default Navbar;
  ```

---

## UI-05 [HIGH] `src/app/page.tsx` Wrong Branding, Broken Footer Layout & Dead Imports

- **File:** `src/app/page.tsx`
- **Bugs:**
  1. Still says **"True Feedback - Where your identity remains a secret."** (line 29) and **"© 2023 True Feedback. All rights reserved."** (line 63) instead of **AnonBox** and current year.
  2. Unused imports: `Image`, `Link`, `Button`, `CarouselNext`, `CarouselPrevious`.
  3. No CTA buttons to `/sign-up` or `/dashboard`.
  4. `Autoplay({ delay: 2000 })` is recreated on every render (should be stored in `useRef`).
  5. **Sticky footer broken:** `<main className="flex-grow ...">` requires a flex parent (`<div className="flex flex-col min-h-screen">`) inside `src/app/layout.tsx` (currently only present in the unused `Layout-global.tsx`!).
- **Fix:**
  - Wrap `<Navbar />` + `{children}` in `<div className="flex flex-col min-h-screen">` inside `src/app/layout.tsx`.
  - Update copy to **AnonBox** and `© {new Date().getFullYear()} AnonBox`.
  - Add primary CTAs (`/sign-up` and `/sign-in` or `/dashboard`).
  - Remove unused imports and memoize `Autoplay` with `useRef`.

---

## UI-06 [MEDIUM] `src/app/(auth)/sign-in/page.tsx`

### Bugs
- Imports typoed filename `@/schemas/singInSchema`.
- No `isSubmitting` loading/disabled state on the Sign In button (allows double-submit).
- Checks `if (result?.url)` instead of `if (result?.ok)`.
- No `try/catch` around `signIn(...)`.
- Duplicate `<ToastContainer />`.
- Uses `bg-gray-800` with `min-h-screen` (adds vertical scroll because Navbar is above it — use `min-h-[calc(100vh-80px)]` or `flex-1`).

### Fix
- Rename `singInSchema.ts` → `signInSchema.ts` and update import.
- Track `isSubmitting` state and disable the submit button with `<Loader2 />`.
- Check `if (result?.ok)` and wrap in `try/catch`.
- Remove duplicate `<ToastContainer />`.

---

## UI-07 [MEDIUM] `src/app/(auth)/sign-up/page.tsx`

### Bugs
1. **Regex mismatch (line 52):** Live check uses `{1,20}` (allows 1-char username), while `signUpSchema` requires `min(2)`.
2. **Stale message (line 50):** `if (!debouncedUsername) return;` doesn't clear `usernameMessage` when the input is emptied!
3. **No `AbortController`:** Fast typing can show stale responses from earlier API calls.
4. **Magic-string color check (line 145):** `usernameMessage === 'Username is unique'` breaks if API wording changes — store a boolean `isUsernameAvailable` state instead!
5. **Unencoded redirect (line 88):** `router.replace(\`/verify/${data.username}\`)` should use `encodeURIComponent(data.username)`.
6. Duplicate `<ToastContainer />`.
7. Submit button isn't disabled while checking username or when username is taken.

### Fix
- Clear `usernameMessage` and `isUsernameAvailable` when `!debouncedUsername`.
- Match regex `/^[a-zA-Z0-9_]{2,20}$/`.
- Use `AbortController` inside `useEffect` cleanup.
- Track `isUsernameAvailable: boolean | null` instead of comparing strings.
- Remove duplicate `<ToastContainer />`.

---

## UI-08 [MEDIUM] `src/app/(auth)/verify/[username]/page.tsx`

### Bugs
1. No `isSubmitting` state / disabled Verify button.
2. Doesn't decode `params.username` with `decodeURIComponent` or guard missing `params.username`.
3. Duplicate `<ToastContainer />`.
4. Input missing `inputMode="numeric"`, `maxLength={6}`, `autoComplete="one-time-code"`.
5. No "Resend code" or "Back to Sign Up" link if code expires.
6. Inconsistent background (`bg-gray-100` vs `bg-gray-800` on Sign In / Sign Up).

---

## UI-09 [MEDIUM] `src/components/MessageCard.tsx`

### Bugs
1. **Line 54:** `className="card-bordered"` is not a valid Tailwind or shadcn class (does nothing).
2. **Line 57:** `<CardTitle className="text-base">` lacks `break-words` — long unbroken strings (URLs, spam) overflow the card.
3. **No `isDeleting` state** on the AlertDialog `Continue` button (allows double-delete requests).
4. **Line 94:** Empty `<CardContent />` adds unused bottom spacing.
5. Delete icon button lacks `aria-label="Delete message"`.
6. Once `send-message` stops HTML-escaping `<` and `>` (see [SEC-09](./01-critical-and-security-bugs.md#sec-09)), characters like `<3` will render properly.

---

## UI-10 [LOW] `src/components/ui/carousel.tsx`

- **Line 104:** Cleanup calls `api?.off("select", onSelect)` but never calls `api?.off("reInit", onSelect)` (minor listener leak from shadcn template).
- Add `api?.off("reInit", onSelect)` in the cleanup function.

---

## UI-11 [LOW] Minor Styling & Accessibility Notes

- `src/app/layout.tsx` sets `title: "AnonBox"` — good, consider adding OpenGraph metadata and a consistent theme wrapper.
- Dark/light theme variables are defined in `src/app/globals.css`, yet pages hardcode `bg-gray-800`, `bg-gray-100`, and `bg-white` instead of Tailwind theme tokens (`bg-background`, `text-foreground`, `bg-card`).
- Add `aria-label` on icon-only buttons (`MessageCard` delete, `Dashboard` refresh).
