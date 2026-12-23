# AnonBox - Anonymous Messaging Platform

Send and receive anonymous messages with ease!

## Live Demo
[https://anonbox-ruby.vercel.app/](https://anonbox-ruby.vercel.app/)

## Features
- Secure authentication with 6-digit email OTP verification and attempt lockout
- Public shareable profile links (`/u/<username>`) for anonymous messages
- AI-powered message prompt suggestions (streamed via Groq)
- User dashboard with accept/pause toggle, inbox refresh, and message deletion
- Route-level rate limiting, regex/HTML injection guards, and HTTP security headers
- Responsive UI built with Tailwind CSS v4 and Radix/shadcn components

## Tech Stack
- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend:** Next.js API Routes (Node.js & Edge runtimes), MongoDB, Mongoose 9, Zod 4
- **Auth:** NextAuth.js v4 (JWT sessions + `src/proxy.ts` route guard)
- **Email:** Nodemailer (Gmail SMTP)
- **AI:** Groq SDK (`llama-3.1-8b-instant`)
- **Deployment:** Vercel (manual production deploys via `vercel.json`)

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```

   Required variables:
   - `MONGODB_URI` — MongoDB connection string
   - `NEXTAUTH_SECRET` — secret used to sign NextAuth JWTs (`openssl rand -base64 32`)
   - `NEXTAUTH_URL` — app base URL (e.g., `http://localhost:3000`)
   - `EMAIL_USER` / `EMAIL_PASS` — Gmail address and 16-character App Password
   - `GROQ_API_KEY` — Groq API key for AI suggested prompts

3. **Run the dev server**
   ```bash
   npm run dev
   ```

4. **Verify before deploying**
   ```bash
   npm run typecheck
   npm run lint
   npm run build
   ```

## Deployment
Automatic production deployments on `main` are disabled via `vercel.json`. Deploy manually from the Vercel Dashboard or with:
```bash
npx vercel --prod
```

## Documentation
- [High-Level Design (HLD)](./docs/HLD.md)
- [Low-Level Design (LLD)](./docs/LLD.md)
- [Audit & Fix Reports](./docs/README.md)
