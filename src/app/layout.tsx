// Root layout: wires up fonts, NextAuth SessionProvider, global Navbar, Footer, and a single ToastContainer.
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import AuthProvider from "@/context/AuthProvider";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import Navbar from "@/components/Navbar";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AnonBox",
  description: "Anonymous feedback platform",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <AuthProvider>
          <div className="flex flex-col min-h-screen">
            <Navbar />
            {children}
            <footer className="border-t border-border bg-card py-3 px-4 text-center text-sm md:text-base font-bold text-muted-foreground">
              <div className="container mx-auto flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2">
                <span>© {new Date().getFullYear()} AnonBox. All rights reserved.</span>
                <span className="hidden sm:inline text-border">•</span>
                <span>
                  Made by{" "}
                  <a
                    href="https://pratham-portfolio-sooty.vercel.app/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-primary hover:underline underline-offset-4"
                  >
                    Pratham Verma
                  </a>
                </span>
              </div>
            </footer>
          </div>
          <ToastContainer position="top-right" autoClose={3000} theme="light" />
        </AuthProvider>
      </body>
    </html>
  );
}
