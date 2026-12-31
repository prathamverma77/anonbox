// POST /api/send-message: rate-limited public endpoint that validates content and atomically pushes an anonymous message to a verified, accepting user.
import { NextResponse } from "next/server";
import { z } from "zod";
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import { messageSchema } from "@/schemas/messageSchema";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { escapeRegex } from "@/lib/utils";

const SEND_MESSAGE_RATE_LIMIT = { limit: 15, windowMs: 60 * 1000 };

const sendMessageSchema = messageSchema.extend({
  username: z.string().trim().min(1, "Username is required"),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rateLimit = checkRateLimit(`send-message:${ip}`, SEND_MESSAGE_RATE_LIMIT);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          message: "Too many messages sent. Please slow down and try again.",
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

    const parsed = sendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsed.error.issues.map((i) => i.message).join(", "),
        },
        { status: 400 }
      );
    }

    const { username, content } = parsed.data;

    await dbConnect();

    const user = await UserModel.findOne(
      {
        username: new RegExp(`^${escapeRegex(username)}$`, "i"),
        isVerified: true,
      },
      { _id: 1, isAcceptingMessages: 1 }
    );

    if (!user) {
      return NextResponse.json(
        { success: false, message: "User not found" },
        { status: 404 }
      );
    }

    if (!user.isAcceptingMessages) {
      return NextResponse.json(
        { success: false, message: "User is not accepting messages" },
        { status: 403 }
      );
    }

    await UserModel.updateOne(
      { _id: user._id },
      { $push: { messages: { content, createdAt: new Date() } } }
    );

    return NextResponse.json(
      { success: true, message: "Message sent successfully" },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error adding message:", error);
    return NextResponse.json(
      { success: false, message: "Internal server error" },
      { status: 500 }
    );
  }
}
