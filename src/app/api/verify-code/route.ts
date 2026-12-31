// POST /api/verify-code: verifies a user's 6-digit OTP using timing-safe comparison with expiry checks and a 5-attempt lockout.
import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import { verifySchema } from "@/schemas/verifySchema";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { escapeRegex } from "@/lib/utils";

const MAX_VERIFY_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const VERIFY_RATE_LIMIT = { limit: 10, windowMs: 15 * 60 * 1000 };

const verifyRequestSchema = verifySchema.extend({
  username: z.string().trim().min(1, "Username is required"),
});

function codesMatchTimingSafe(expected: string, received: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(received, "utf8");

  if (expectedBuf.length !== receivedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = checkRateLimit(`verify-code:${ip}`, VERIFY_RATE_LIMIT);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many verification attempts. Please try again later.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON body" },
        { status: 400 }
      );
    }

    const parsed = verifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues.map((i) => i.message).join(", "),
        },
        { status: 400 }
      );
    }

    let decodedUsername: string;
    try {
      decodedUsername = decodeURIComponent(parsed.data.username).trim();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid username format" },
        { status: 400 }
      );
    }

    const code = parsed.data.code.trim();

    await dbConnect();

    const user = await UserModel.findOne({
      username: new RegExp(`^${escapeRegex(decodedUsername)}$`, "i"),
    });
    if (!user) {
      return NextResponse.json(
        { success: false, message: "User not found" },
        { status: 404 }
      );
    }

    if (user.isVerified) {
      return NextResponse.json(
        { success: false, message: "Account already verified" },
        { status: 400 }
      );
    }

    const now = new Date();
    if (user.verifyCodeLockUntil && user.verifyCodeLockUntil > now) {
      const retryAfter = Math.max(
        1,
        Math.ceil((user.verifyCodeLockUntil.getTime() - now.getTime()) / 1000)
      );
      return NextResponse.json(
        {
          success: false,
          message: "Too many failed attempts. Please try again later.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfter) },
        }
      );
    }

    if (!user.verifyCode || !user.verifyCodeExpiry) {
      return NextResponse.json(
        {
          success: false,
          message: "Verification code missing or expired. Please sign up again.",
        },
        { status: 400 }
      );
    }

    if (user.verifyCodeExpiry <= now) {
      return NextResponse.json(
        {
          success: false,
          message: "Verification code expired. Please sign up again.",
        },
        { status: 400 }
      );
    }

    const dbCode = String(user.verifyCode).trim();
    const isCodeValid = codesMatchTimingSafe(dbCode, code);

    if (!isCodeValid) {
      const attempts = (user.verifyAttempts ?? 0) + 1;

      if (attempts >= MAX_VERIFY_ATTEMPTS) {
        user.verifyAttempts = 0;
        user.verifyCode = undefined;
        user.verifyCodeExpiry = undefined;
        user.verifyCodeLockUntil = new Date(Date.now() + LOCK_DURATION_MS);
        await user.save();

        return NextResponse.json(
          {
            success: false,
            message:
              "Too many incorrect attempts. Verification code invalidated; please sign up again later.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(Math.ceil(LOCK_DURATION_MS / 1000)) },
          }
        );
      }

      user.verifyAttempts = attempts;
      await user.save();

      return NextResponse.json(
        { success: false, message: "Incorrect verification code" },
        { status: 400 }
      );
    }

    user.isVerified = true;
    user.verifyCode = undefined;
    user.verifyCodeExpiry = undefined;
    user.verifyAttempts = 0;
    user.verifyCodeLockUntil = undefined;
    await user.save();

    return NextResponse.json(
      {
        success: true,
        message: "Account verified successfully",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error verifying user:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Error verifying user",
      },
      { status: 500 }
    );
  }
}
