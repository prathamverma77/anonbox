'use client';

// Top navigation bar: shows brand link, auth actions when logged out, and greeting/Dashboard/Logout when signed in.
import React from 'react';
import Link from 'next/link';
import { useSession, signOut } from 'next-auth/react';
import { Button } from './ui/button';

function Navbar() {
  const { data: session } = useSession();
  const user = session?.user;

  return (
    <nav className="border-b border-border bg-card px-4 py-3 md:px-6">
      <div className="container mx-auto flex items-center justify-between gap-4">
        <Link
          href="/"
          className="text-xl font-extrabold tracking-tight text-primary"
        >
          AnonBox
        </Link>

        {user ? (
          <div className="flex items-center gap-2 md:gap-3">
            <span className="hidden sm:inline text-sm text-muted-foreground">
              Welcome,{' '}
              <span className="font-medium text-foreground">
                {user.username || user.email}
              </span>
            </span>
            <Link href="/dashboard">
              <Button size="sm" variant="secondary">
                Dashboard
              </Button>
            </Link>
            <Button
              size="sm"
              onClick={() => signOut({ callbackUrl: '/' })}
              variant="outline"
            >
              Logout
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link href="/sign-up">
              <Button size="sm">Sign Up</Button>
            </Link>
            <Link href="/sign-in">
              <Button size="sm" variant="outline">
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
