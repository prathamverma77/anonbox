// GET /api/check-username-unique: validates format and checks case-insensitively if a username is taken by a verified or unexpired unverified user.
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import { NextResponse } from "next/server";
import { z } from "zod";
import { usernameValidation } from "@/schemas/signUpSchema";
import { escapeRegex } from "@/lib/utils";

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
    const existingUser = await UserModel.findOne(
      { username: new RegExp(`^${escapeRegex(username)}$`, "i") },
      { isVerified: 1, verifyCodeExpiry: 1 }
    );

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
