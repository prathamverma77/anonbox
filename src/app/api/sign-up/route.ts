// POST /api/sign-up: validates input, handles username/email collisions, stores hashed password + CSPRNG OTP, and emails the verification code (rolls back on email failure).
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import { signUpSchema } from "@/schemas/signUpSchema";
import { sendVerificationEmail } from "@/helpers/sendVerificationEmail";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { escapeRegex } from "@/lib/utils";

const SIGN_UP_RATE_LIMIT = { limit: 5, windowMs: 15 * 60 * 1000 };
const VERIFY_CODE_TTL_MS = 60 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rateLimit = checkRateLimit(`sign-up:${ip}`, SIGN_UP_RATE_LIMIT);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many sign-up attempts. Please try again later.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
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

    const now = new Date();
    const existingUserByUsername = await UserModel.findOne({
      username: new RegExp(`^${escapeRegex(username)}$`, "i"),
    });

    let expiredUsernameOwnerId: string | null = null;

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
          existingUserByUsername.verifyCodeExpiry <= now;

        if (!isExpired) {
          return NextResponse.json(
            {
              success: false,
              message: "Username is temporarily unavailable",
            },
            { status: 409 }
          );
        }

        expiredUsernameOwnerId = String(existingUserByUsername._id);
      }
    }

    const existingUserByEmail = await UserModel.findOne({ email });
    if (existingUserByEmail) {
      if (existingUserByEmail.isVerified) {
        return NextResponse.json(
          {
            success: false,
            message: "User already exists with this email",
          },
          { status: 409 }
        );
      }

      if (
        existingUserByEmail.verifyCodeLockUntil &&
        existingUserByEmail.verifyCodeLockUntil > now
      ) {
        const retryAfter = Math.max(
          1,
          Math.ceil(
            (existingUserByEmail.verifyCodeLockUntil.getTime() - now.getTime()) /
              1000
          )
        );
        return NextResponse.json(
          {
            success: false,
            message: "Too many failed verification attempts. Please try again later.",
          },
          {
            status: 429,
            headers: { "Retry-After": String(retryAfter) },
          }
        );
      }
    }

    if (expiredUsernameOwnerId) {
      await UserModel.deleteOne({ _id: expiredUsernameOwnerId });
    }

    const verifyCode = crypto.randomInt(100000, 1000000).toString();
    const verifyCodeExpiry = new Date(Date.now() + VERIFY_CODE_TTL_MS);
    const hashedPassword = await bcrypt.hash(password, 10);

    let user;
    let isNewUser = false;
    let previousUnverifiedState: {
      username: string;
      password: string;
      verifyCode?: string;
      verifyCodeExpiry?: Date;
      verifyAttempts: number;
      verifyCodeLockUntil?: Date;
    } | null = null;

    if (existingUserByEmail) {
      previousUnverifiedState = {
        username: existingUserByEmail.username,
        password: existingUserByEmail.password,
        verifyCode: existingUserByEmail.verifyCode,
        verifyCodeExpiry: existingUserByEmail.verifyCodeExpiry,
        verifyAttempts: existingUserByEmail.verifyAttempts,
        verifyCodeLockUntil: existingUserByEmail.verifyCodeLockUntil,
      };

      existingUserByEmail.username = username;
      existingUserByEmail.password = hashedPassword;
      existingUserByEmail.verifyCode = verifyCode;
      existingUserByEmail.verifyCodeExpiry = verifyCodeExpiry;
      existingUserByEmail.verifyAttempts = 0;
      existingUserByEmail.verifyCodeLockUntil = undefined;
      user = await existingUserByEmail.save();
    } else {
      isNewUser = true;
      user = await UserModel.create({
        username,
        email,
        password: hashedPassword,
        verifyCode,
        verifyCodeExpiry,
        verifyAttempts: 0,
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
      } else if (previousUnverifiedState) {
        user.username = previousUnverifiedState.username;
        user.password = previousUnverifiedState.password;
        user.verifyCode = previousUnverifiedState.verifyCode;
        user.verifyCodeExpiry = previousUnverifiedState.verifyCodeExpiry;
        user.verifyAttempts = previousUnverifiedState.verifyAttempts;
        user.verifyCodeLockUntil = previousUnverifiedState.verifyCodeLockUntil;
        await user.save();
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
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: number }).code === 11000
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Username or email is already registered",
        },
        { status: 409 }
      );
    }

    console.error("Error registering user:", error);
    return NextResponse.json(
      { success: false, message: "Error registering user" },
      { status: 500 }
    );
  }
}
