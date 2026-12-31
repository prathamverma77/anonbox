// NextAuth Credentials + JWT config: verifies email/username (case-insensitive) and password before checking email verification status.
import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/model/User";
import { signInSchema } from "@/schemas/signInSchema";
import { escapeRegex } from "@/lib/utils";

const nextAuthSecret = process.env.NEXTAUTH_SECRET;
if (process.env.NODE_ENV === "production" && !nextAuthSecret) {
  console.error("NEXTAUTH_SECRET environment variable is not defined");
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: "credentials",
      name: "Credentials",
      credentials: {
        identifier: { label: "Email or Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const parsed = signInSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const identifier = parsed.data.identifier.trim();
        const { password } = parsed.data;

        try {
          await dbConnect();
        } catch (error) {
          console.error("Authorize DB error:", error);
          throw new Error("Unable to sign in right now. Please try again.");
        }

        const user = await UserModel.findOne({
          $or: [
            { email: identifier.toLowerCase() },
            { username: new RegExp(`^${escapeRegex(identifier)}$`, "i") },
          ],
        });

        if (!user) {
          return null;
        }

        const isPasswordCorrect = await bcrypt.compare(password, user.password);
        if (!isPasswordCorrect) {
          return null;
        }

        if (!user.isVerified) {
          throw new Error("Please verify your account before signing in");
        }

        return {
          id: String(user._id),
          username: user.username,
          email: user.email,
          isVerified: user.isVerified,
          isAcceptingMessages: user.isAcceptingMessages,
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token._id = user.id;
        token.username = user.username;
        token.isVerified = user.isVerified;
        token.isAcceptingMessages = user.isAcceptingMessages;
      }

      if (
        trigger === "update" &&
        typeof session?.isAcceptingMessages === "boolean"
      ) {
        token.isAcceptingMessages = session.isAcceptingMessages;
      }

      return token;
    },

    async session({ session, token }) {
      if (session.user && token) {
        session.user._id = token._id as string;
        session.user.username = token.username as string;
        session.user.isVerified = token.isVerified as boolean;
        session.user.isAcceptingMessages =
          token.isAcceptingMessages as boolean;
      }
      return session;
    },
  },

  pages: {
    signIn: "/sign-in",
  },

  session: {
    strategy: "jwt",
  },

  secret: nextAuthSecret,
};
